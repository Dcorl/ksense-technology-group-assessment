import { mkdirSync, readFileSync, renameSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runSubmit } from '../../src/commands/submit-assessment.ts';
import type { SubmitOptions } from '../../src/commands/submit-assessment.ts';

const FAKE_KEY = 'fake-"key"\\for-tests';
const PAYLOAD = {
  high_risk_patients: ['TEST001', 'TEST002'],
  fever_patients: ['TEST002'],
  data_quality_issues: [],
};

// randomUUID is called after the last log read and before the attempt is written.
const beforeRecording = vi.hoisted(() => vi.fn<() => void>());
vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  return {
    ...actual,
    randomUUID: () => {
      beforeRecording();
      return actual.randomUUID();
    },
  };
});

const fetchMock = vi.fn<typeof fetch>();
const confirm = vi.fn<SubmitOptions['confirm']>();
let directory: string;
let payloadPath: string;
let logPath: string;
let printed: string[];

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'submit-test-'));
  payloadPath = join(directory, 'assessment-payload.json');
  logPath = join(directory, 'output', 'submission-attempts.jsonl');
  await writeFile(payloadPath, JSON.stringify(PAYLOAD));

  fetchMock.mockReset().mockImplementation(async () => Response.json({ score: 88 }));
  beforeRecording.mockReset();
  confirm.mockReset().mockResolvedValue('SUBMIT');
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('KSENSE_API_KEY', FAKE_KEY);

  printed = [];
  const capture = (...parts: unknown[]) => void printed.push(parts.join(' '));
  vi.spyOn(console, 'log').mockImplementation(capture);
  vi.spyOn(console, 'error').mockImplementation(capture);
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await rm(directory, { recursive: true, force: true });
});

function run(overrides: Partial<SubmitOptions> = {}): Promise<number> {
  return runSubmit({ payloadPath, logPath, isInteractive: true, confirm, ...overrides });
}

async function writeLog(text: string): Promise<void> {
  await mkdir(join(directory, 'output'), { recursive: true });
  await writeFile(logPath, text);
}

async function readRecords(): Promise<Record<string, unknown>[]> {
  const text = await readFile(logPath, 'utf8');
  return text.trimEnd().split('\n').map((line) => JSON.parse(line));
}

function attempts(count: number): string {
  return Array.from({ length: count }, (_, i) => `{"event":"attempt","id":"${i}"}\n`).join('');
}

describe('runSubmit', () => {
  it('sends the reviewed payload once and logs the attempt and result', async () => {
    await expect(run()).resolves.toBe(0);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0]![1]?.body as string)).toEqual(PAYLOAD);
    expect(await readRecords()).toMatchObject([
      { event: 'attempt', payload: PAYLOAD },
      { event: 'result', status: 200, body: { score: 88 } },
    ]);
    const output = printed.join('\n');
    expect(output).toContain('high_risk_patients: 2');
    expect(output).toContain(
      'Attempts logged in this folder: 0 of 3 ' +
        '(submissions made elsewhere, such as Postman, are not counted)',
    );
    expect(output).not.toContain('WARNING');
    expect(output).toContain('"score": 88');
  });

  it('has the attempt on disk before fetch is called', async () => {
    let logAtFetch = '';
    fetchMock.mockImplementation(async () => {
      logAtFetch = readFileSync(logPath, 'utf8');
      return Response.json({});
    });

    await run();

    expect(JSON.parse(logAtFetch)).toMatchObject({ event: 'attempt' });
  });

  it.each([
    ['a 500', () => Promise.resolve(new Response('oops', { status: 500 }))],
    ['a network error', () => Promise.reject(new TypeError('fetch failed'))],
    ['a timeout', () => Promise.reject(new DOMException('timed out', 'TimeoutError'))],
  ])('sends once on %s and warns against repeating it', async (_case, respond) => {
    fetchMock.mockImplementation(respond);

    await expect(run()).resolves.toBe(1);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(printed.join('\n')).toMatch(/may have been used\. Do NOT simply run submit again/);
    expect((await readRecords()).map((record) => record['event'])).toEqual(['attempt', 'result']);
  });

  it.each(['', 'submit', 'SUBMIT ', 'yes'])('sends nothing on the answer %j', async (answer) => {
    confirm.mockResolvedValue(answer);

    await expect(run()).resolves.toBe(1);

    expect(fetchMock).not.toHaveBeenCalled();
    await expect(readFile(logPath)).rejects.toThrow();
  });

  it('sends nothing when the prompt is aborted', async () => {
    confirm.mockRejectedValue(new Error('Aborted'));

    await expect(run()).resolves.toBe(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends nothing and does not prompt when the terminal is not interactive', async () => {
    await expect(run({ isInteractive: false })).resolves.toBe(1);

    expect(confirm).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends nothing when the payload is missing', async () => {
    await expect(run({ payloadPath: join(directory, 'absent.json') })).resolves.toBe(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['not JSON', '{'],
    ['null', 'null'],
    ['an array', '[]'],
    ['missing a list', JSON.stringify({ high_risk_patients: [], fever_patients: [] })],
    ['carrying an extra key', JSON.stringify({ ...PAYLOAD, extra: [] })],
    ['holding a non-list', JSON.stringify({ ...PAYLOAD, fever_patients: 'TEST001' })],
    ['holding a number', JSON.stringify({ ...PAYLOAD, fever_patients: [1] })],
    ['holding a blank ID', JSON.stringify({ ...PAYLOAD, fever_patients: [' '] })],
    ['holding a duplicate', JSON.stringify({ ...PAYLOAD, fever_patients: ['A', 'A'] })],
  ])('sends nothing when the payload is %s', async (_case, text) => {
    await writeFile(payloadPath, text);

    await expect(run()).resolves.toBe(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends nothing when the attempts log is damaged', async () => {
    await writeLog('garbage\n');

    await expect(run()).resolves.toBe(1);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(printed.join('\n')).toContain('is damaged');
  });

  it('refuses a fourth attempt', async () => {
    await writeLog(attempts(3));

    await expect(run()).resolves.toBe(1);

    expect(confirm).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('allows the third attempt and then no more', async () => {
    await writeLog(attempts(2));

    await expect(run()).resolves.toBe(0);
    await expect(run()).resolves.toBe(1);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('sends nothing if the log changes while waiting at the prompt', async () => {
    confirm.mockImplementation(async () => {
      await writeLog(attempts(1));
      return 'SUBMIT';
    });

    await expect(run()).resolves.toBe(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends nothing when the attempt cannot be written', async () => {
    beforeRecording.mockImplementation(() => void mkdirSync(logPath, { recursive: true }));

    await expect(run()).resolves.toBe(1);

    expect(beforeRecording).toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(printed.join('\n')).toContain('the attempt could not be recorded');
  });

  it('still prints the feedback when the result cannot be written', async () => {
    fetchMock.mockImplementation(async () => {
      renameSync(logPath, `${logPath}.moved`);
      mkdirSync(logPath);
      return Response.json({ score: 88 });
    });

    await expect(run()).resolves.toBe(0);

    expect(printed.join('\n')).toContain('"score": 88');
    expect(printed.join('\n')).toContain('the result could not be written');
  });

  it('warns before the prompt that the same lists were already sent, but allows it', async () => {
    const reordered = { ...PAYLOAD, high_risk_patients: ['TEST002', 'TEST001'] };
    await writeLog(`${JSON.stringify({ event: 'attempt', id: 'a', payload: reordered })}\n`);
    let printedAtPrompt = '';
    confirm.mockImplementation(async () => {
      printedAtPrompt = printed.join('\n');
      return 'SUBMIT';
    });

    await expect(run()).resolves.toBe(0);

    expect(printedAtPrompt).toContain('WARNING: these exact lists were already sent');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('shows when the payload file was last modified', async () => {
    const modified = new Date('2020-03-04T05:06:07Z');
    await utimes(payloadPath, modified, modified);

    await run();

    expect(printed.join('\n')).toContain(
      `${payloadPath} (last modified ${modified.toLocaleString()})`,
    );
  });

  it('escapes control characters in a plain-text response', async () => {
    fetchMock.mockResolvedValue(new Response('a\u001b[2Jb\u009bc\u007fd'));

    await run();

    expect(printed.join('\n')).toContain('"a\\u001b[2Jb\\u009bc\\u007fd"');
  });

  it('redacts the key used as a property name', async () => {
    fetchMock.mockResolvedValue(Response.json({ nested: [{ [FAKE_KEY]: 1 }] }));

    await run();

    expect(printed.join('\n')).toContain('"[redacted]": 1');
    expect(JSON.stringify(await readRecords())).not.toContain('for-tests');
  });

  it('sends nothing without an API key', async () => {
    vi.stubEnv('KSENSE_API_KEY', '');

    await expect(run()).resolves.toBe(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['a JSON response', () => Promise.resolve(Response.json({ echo: FAKE_KEY }))],
    ['a text response', async () => new Response(`bad key ${FAKE_KEY}`, { status: 401 })],
    ['an error message', () => Promise.reject(new TypeError(`invalid header ${FAKE_KEY}`))],
  ])('keeps the key out of the output and log for %s', async (_case, respond) => {
    fetchMock.mockImplementation(respond);

    await run();

    const everything = [...printed, JSON.stringify(await readRecords())].join('\n');
    expect(everything).not.toContain('for-tests');
  });
});
