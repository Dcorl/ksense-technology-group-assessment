import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { appendRecord, readAttempts, wasAlreadySent } from '../src/attempts-log.ts';

const PAYLOAD = {
  high_risk_patients: ['TEST001', 'TEST002'],
  fever_patients: ['TEST002'],
  data_quality_issues: [],
};
const ATTEMPT = '{"event":"attempt","id":"a"}\n';

let directory: string;
let logPath: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'attempts-log-test-'));
  logPath = join(directory, 'output', 'submission-attempts.jsonl');
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

async function writeLog(text: string): Promise<void> {
  await mkdir(join(directory, 'output'), { recursive: true });
  await writeFile(logPath, text);
}

describe('readAttempts', () => {
  it('reports no attempts when there is no log', async () => {
    await expect(readAttempts(logPath)).resolves.toEqual([]);
  });

  it('returns one payload per attempt and does not count results', async () => {
    await appendRecord(logPath, { event: 'attempt', id: 'a', payload: PAYLOAD });
    await appendRecord(logPath, { event: 'result', id: 'a', status: 200 });
    await appendRecord(logPath, { event: 'attempt', id: 'b', payload: PAYLOAD });

    await expect(readAttempts(logPath)).resolves.toEqual([PAYLOAD, PAYLOAD]);
  });

  it.each([
    ['empty', ''],
    ['not JSON', 'garbage\n'],
    ['cut off', `${ATTEMPT}{"event":"att`],
    ['missing its final newline', ATTEMPT.trimEnd()],
    ['holding a blank line', `${ATTEMPT}\n`],
    ['holding an unknown record', '{}\n'],
    ['holding a result without its attempt', '{"event":"result","id":"x"}\n'],
  ])('rejects a log that is %s and leaves it unchanged', async (_case, text) => {
    await writeLog(text);

    await expect(readAttempts(logPath)).rejects.toThrow(/is damaged/);
    expect(await readFile(logPath, 'utf8')).toBe(text);
  });

  it('rejects a log that cannot be read', async () => {
    await mkdir(logPath, { recursive: true });

    await expect(readAttempts(logPath)).rejects.toThrow(/cannot read/);
  });
});

describe('appendRecord', () => {
  it('rejects when the record cannot be written', async () => {
    await mkdir(logPath, { recursive: true });

    await expect(appendRecord(logPath, { event: 'attempt', id: 'a' })).rejects.toThrow();
  });
});

describe('wasAlreadySent', () => {
  it('ignores the order within each list', () => {
    const reordered = { ...PAYLOAD, high_risk_patients: ['TEST002', 'TEST001'] };

    expect(wasAlreadySent(PAYLOAD, [reordered])).toBe(true);
  });

  it.each([
    ['nothing', undefined],
    ['a different list', { ...PAYLOAD, fever_patients: ['TEST001'] }],
    ['a shorter list', { ...PAYLOAD, high_risk_patients: ['TEST001'] }],
    ['IDs in another list', { ...PAYLOAD, fever_patients: [], data_quality_issues: ['TEST002'] }],
  ])('does not match %s', (_case, earlier) => {
    expect(wasAlreadySent(PAYLOAD, [earlier])).toBe(false);
  });
});
