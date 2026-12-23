import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { AssessmentPayload } from './types.ts';

/**
 * Returns the payload of every logged attempt, so the length is the number of attempts used.
 * Only a missing log means none. Anything doubtful throws, which blocks sending.
 */
export async function readAttempts(logPath: string): Promise<unknown[]> {
  let text: string;
  try {
    text = await readFile(logPath, 'utf8');
  } catch (error) {
    if (isObject(error) && error['code'] === 'ENOENT') {
      return [];
    }
    throw new Error(`Nothing sent: cannot read ${logPath} (${describeError(error)}).`);
  }

  const damaged = new Error(
    `Nothing sent: ${logPath} is damaged, so the number of attempts used is unknown. ` +
      'Inspect it by hand.',
  );
  // Every record ends with a newline, so anything else is an empty or cut-off file.
  if (!text.endsWith('\n')) {
    throw damaged;
  }

  const attemptIds = new Set<string>();
  const payloads: unknown[] = [];
  for (const line of text.slice(0, -1).split('\n')) {
    let record: unknown;
    try {
      record = JSON.parse(line);
    } catch {
      throw damaged;
    }
    if (!isObject(record) || typeof record['id'] !== 'string') {
      throw damaged;
    }

    if (record['event'] === 'attempt') {
      attemptIds.add(record['id']);
      payloads.push(record['payload']);
    } else if (record['event'] !== 'result' || !attemptIds.has(record['id'])) {
      throw damaged;
    }
  }
  return payloads;
}

export async function appendRecord(
  logPath: string,
  record: Record<string, unknown>,
): Promise<void> {
  await mkdir(dirname(logPath), { recursive: true });
  const line = JSON.stringify({ time: new Date().toISOString(), ...record });
  // flush: the attempt must be on disk before the request leaves.
  await appendFile(logPath, `${line}\n`, { flush: true });
}

/** True when a logged payload holds the same IDs in each list, in any order. */
export function wasAlreadySent(payload: AssessmentPayload, sent: unknown[]): boolean {
  const wanted = fingerprint(payload);
  return sent.some((earlier) => fingerprint(earlier) === wanted);
}

function fingerprint(payload: unknown): string | null {
  if (!isObject(payload)) {
    return null;
  }
  const lists = ['high_risk_patients', 'fever_patients', 'data_quality_issues'].map((name) => {
    const ids = payload[name];
    return Array.isArray(ids) ? [...ids].sort() : null;
  });
  return JSON.stringify(lists);
}

/** Names and codes only: a fetch error message could include a header value. */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) {
    return 'unknown error';
  }
  const source = isObject(error.cause) ? error.cause : error;
  const code = (source as { code?: unknown }).code;
  return typeof code === 'string' ? `${error.name} ${code}` : error.name;
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
