import { randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import {
  appendRecord,
  describeError,
  isObject,
  readAttempts,
  wasAlreadySent,
} from '../attempts-log.ts';
import { loadConfig } from '../config.ts';
import type { Config } from '../config.ts';
import { submitAssessment } from '../submission.ts';
import type { SubmissionResponse } from '../submission.ts';
import type { AssessmentPayload } from '../types.ts';

const MAX_ATTEMPTS = 3;
const LIST_NAMES = ['high_risk_patients', 'fever_patients', 'data_quality_issues'] as const;

export interface SubmitOptions {
  payloadPath: string;
  logPath: string;
  isInteractive: boolean;
  confirm: (question: string) => Promise<string>;
}

/** Returns the process exit code. */
export async function runSubmit(options: SubmitOptions): Promise<number> {
  try {
    return await submitReviewedPayload(options);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

/** Every throw before submitAssessment means that nothing was sent. */
async function submitReviewedPayload(options: SubmitOptions): Promise<number> {
  const { payloadPath, logPath, isInteractive, confirm } = options;

  if (!isInteractive) {
    throw new Error('Nothing sent: submit needs a person at an interactive terminal.');
  }

  const payload = await readPayload(payloadPath);
  const { mtime } = await stat(payloadPath);
  const sent = await readAttempts(logPath);
  const used = sent.length;
  if (used >= MAX_ATTEMPTS) {
    throw new Error(`Nothing sent: all ${MAX_ATTEMPTS} attempts are already logged in ${logPath}.`);
  }
  const config = loadConfig();

  console.log(`Payload: ${payloadPath} (last modified ${mtime.toLocaleString()})`);
  for (const name of LIST_NAMES) {
    console.log(`  ${name}: ${payload[name].length}`);
  }
  console.log(
    `Attempts logged in this folder: ${used} of ${MAX_ATTEMPTS} ` +
      '(submissions made elsewhere, such as Postman, are not counted)',
  );
  if (wasAlreadySent(payload, sent)) {
    console.log(
      'WARNING: these exact lists were already sent in a logged attempt. ' +
        'Sending them again would waste an attempt.',
    );
  }

  const answer = await confirm(`Type SUBMIT to send attempt ${used + 1} of ${MAX_ATTEMPTS}: `);
  if (answer !== 'SUBMIT') {
    throw new Error('Nothing sent: the confirmation did not match.');
  }

  // Another terminal may have submitted while this one was waiting at the prompt.
  if ((await readAttempts(logPath)).length !== used) {
    throw new Error('Nothing sent: the attempts log changed while waiting. Run the command again.');
  }

  return sendAndRecord(config, payload, logPath);
}

async function sendAndRecord(
  config: Config,
  payload: AssessmentPayload,
  logPath: string,
): Promise<number> {
  const id = randomUUID();
  try {
    await appendRecord(logPath, { event: 'attempt', id, payload });
  } catch (error) {
    throw new Error(`Nothing sent: the attempt could not be recorded (${describeError(error)}).`);
  }

  let response: SubmissionResponse;
  try {
    response = await submitAssessment(config, payload);
  } catch (error) {
    const reason = describeError(error);
    console.error(`The request failed without a response (${reason}).`);
    console.error(
      'The server may have received it, so this attempt may have been used. Do NOT simply run ' +
        'submit again: first find out whether the submission arrived.',
    );
    await recordResult(logPath, { event: 'result', id, error: reason });
    return 1;
  }

  // Stringified even when it is plain text, so control characters are escaped.
  const feedback = redact(JSON.stringify(response.body, null, 2), config.apiKey);
  const succeeded = response.status >= 200 && response.status < 300;

  console.log(`Response status: ${response.status}`);
  console.log(escapeTerminalControls(feedback));
  if (!succeeded) {
    console.error(
      'The submission was not confirmed and this attempt may have been used. Do NOT simply run ' +
        'submit again: read the response above first.',
    );
  }

  const body: unknown = JSON.parse(feedback);
  await recordResult(logPath, { event: 'result', id, status: response.status, body });
  return succeeded ? 0 : 1;
}

async function readPayload(path: string): Promise<AssessmentPayload> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    throw new Error(
      `Nothing sent: cannot read a JSON payload from ${path} (${describeError(error)}). ` +
        'Run npm run analyze first.',
    );
  }

  if (!isPayload(parsed)) {
    throw new Error(
      `Nothing sent: ${path} must hold exactly ${LIST_NAMES.join(', ')}, each a list of ` +
        'non-empty strings without duplicates.',
    );
  }
  return parsed;
}

function isPayload(value: unknown): value is AssessmentPayload {
  return (
    isObject(value) &&
    Object.keys(value).length === LIST_NAMES.length &&
    LIST_NAMES.every((name) => isIdList(value[name]))
  );
}

function isIdList(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every((id) => typeof id === 'string' && id.trim() !== '') &&
    new Set(value).size === value.length
  );
}

/** The request has already been made, so a failed write is reported rather than thrown. */
async function recordResult(logPath: string, record: Record<string, unknown>): Promise<void> {
  try {
    await appendRecord(logPath, record);
  } catch (error) {
    console.error(
      `Warning: the result could not be written to ${logPath} (${describeError(error)}). ` +
        'The attempt itself is recorded.',
    );
  }
}

/** Removes the key, in the escaped form it takes inside JSON, in case the server echoes it. */
function redact(json: string, apiKey: string): string {
  return json.replaceAll(JSON.stringify(apiKey).slice(1, -1), '[redacted]');
}

/** JSON.stringify leaves DEL and the C1 controls as they are. */
function escapeTerminalControls(json: string): string {
  return json.replace(
    /[\x7f-\x9f]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

async function askInTerminal(question: string): Promise<string> {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await terminal.question(question);
  } finally {
    terminal.close();
  }
}

// false when a test imports this file, so nothing runs. Avoids comparing Windows paths with URLs.
if (import.meta.main) {
  process.exitCode = await runSubmit({
    payloadPath: fileURLToPath(new URL('../../output/assessment-payload.json', import.meta.url)),
    logPath: fileURLToPath(new URL('../../output/submission-attempts.jsonl', import.meta.url)),
    isInteractive: process.stdin.isTTY === true,
    confirm: askInTerminal,
  });
}
