import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchAllPatients } from '../src/patients-api.ts';

const FAKE_KEY = 'fake-key-for-tests';
const CONFIG = { apiKey: FAKE_KEY, apiBaseUrl: 'https://example.invalid/api' };

interface FixturePage {
  data: { patient_id: string; [field: string]: unknown }[];
  pagination: { total: number; hasNext: boolean };
}

const FIXTURES = [1, 2, 3].map((page): FixturePage => {
  const url = new URL(`./fixtures/patients-page-${page}.json`, import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8')) as FixturePage;
});

const ALL_IDS = FIXTURES.flatMap((page) => page.data.map((record) => record.patient_id));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

type TestRecord = Record<string, unknown>;

function record(id: string, ...absent: string[]): TestRecord {
  const full: TestRecord = {
    patient_id: id,
    blood_pressure: '120/80',
    temperature: 98.6,
    age: 30,
  };
  return Object.fromEntries(Object.entries(full).filter(([field]) => !absent.includes(field)));
}

function pageOf(records: TestRecord[], total = records.length, hasNext = false): Response {
  return json({ data: records, pagination: { total, hasNext } });
}

function page(ids: string[], total: number, hasNext: boolean): Response {
  return pageOf(
    ids.map((id) => record(id)),
    total,
    hasNext,
  );
}

/** Answers each call with the next response; an unexpected extra call fails. */
function stubResponses(...responses: (Response | Error)[]) {
  const fetchMock = vi.fn((_url: string, _init?: RequestInit): Promise<Response> => {
    const next = responses.shift() ?? new Error('unexpected extra request');
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** Page 2 is served five times: one of its records really has no blood_pressure. */
function fixtureResponses() {
  return [0, 1, 1, 1, 1, 1, 2].map((index) => json(FIXTURES[index]));
}

/** Runs the fake clock until the promise settles. */
async function settle<T>(promise: Promise<T>): Promise<T> {
  let done = false;
  const tracked = promise.finally(() => {
    done = true;
  });
  tracked.catch(() => {});
  while (!done) await vi.advanceTimersToNextTimerAsync();
  return tracked;
}

function run() {
  return settle(fetchAllPatients(CONFIG));
}

async function errorFrom(promise: Promise<unknown>): Promise<Error> {
  return promise.then(
    () => {
      throw new Error('expected a failure');
    },
    (error: Error) => error,
  );
}

let warn: ReturnType<typeof vi.fn<(message: string) => void>>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  warn = vi.fn<(message: string) => void>();
  vi.spyOn(console, 'warn').mockImplementation(warn);
  stubResponses();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('fetchAllPatients', () => {
  it('combines all three pages into 47 patients in API order', async () => {
    stubResponses(...fixtureResponses());

    const patients = await run();

    expect(patients).toHaveLength(47);
    expect(patients.map((patient) => patient.patientId)).toEqual(ALL_IDS);
    expect(warn.mock.calls).toEqual([
      ['patient "DEMO036" has no blood_pressure field in any of 5 reads; treating it as missing.'],
    ]);
  });

  it('requests each page with limit 20 and the API key header', async () => {
    const fetchMock = stubResponses(...fixtureResponses());

    await run();

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'https://example.invalid/api/patients?page=1&limit=20',
      'https://example.invalid/api/patients?page=2&limit=20',
      'https://example.invalid/api/patients?page=2&limit=20',
      'https://example.invalid/api/patients?page=2&limit=20',
      'https://example.invalid/api/patients?page=2&limit=20',
      'https://example.invalid/api/patients?page=2&limit=20',
      'https://example.invalid/api/patients?page=3&limit=20',
    ]);
    for (const [, init] of fetchMock.mock.calls) {
      expect(init?.headers).toEqual({ 'x-api-key': FAKE_KEY });
      expect(init?.redirect).toBe('manual');
      expect(init?.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it('recovers from transient failures without losing patients', async () => {
    const [first, ...rest] = fixtureResponses();
    const third = rest.pop()!;
    const [a, b, c, d, e] = rest;
    stubResponses(
      json({}, 429),
      first!,
      json({}, 500),
      a!,
      new TypeError('fetch failed'),
      b!,
      json({}, 503),
      c!,
      d!,
      e!,
      third,
    );

    expect(await run()).toHaveLength(47);
  });

  it('does not retry a 401, and reports status and page without the key', async () => {
    const fetchMock = stubResponses(json({ error: FAKE_KEY }, 401));

    const error = await errorFrom(run());

    expect(error.message).toBe('Fetching patients page 1 failed with HTTP status 401.');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('throws with status and page when retries run out on a later page', async () => {
    stubResponses(json(FIXTURES[0]), ...Array.from({ length: 5 }, () => json({}, 503)));

    await expect(run()).rejects.toThrow('page 2 failed with HTTP status 503');
  });

  it('does not repeat a network error message that could contain the key', async () => {
    stubResponses(...Array.from({ length: 5 }, () => new TypeError(`bad header ${FAKE_KEY}`)));

    const error = await errorFrom(run());

    expect(error.message).toBe('Fetching patients page 1 failed: TypeError.');
    expect(error.cause).toBeUndefined();
  });

  const UNUSABLE_BODIES: [string, () => Response][] = [
    [
      'an arbitrary unrecognised shape',
      () => json({ arbitraryUnrecognisedShape: [FIXTURES[1]!.data, FAKE_KEY] }),
    ],
    ['invalid JSON', () => new Response(`{"patient_id":"DEMO021", ${FAKE_KEY}`)],
  ];

  it.each(UNUSABLE_BODIES)(
    'fetches the page again after %s, losing no patient and logging no values',
    async (_case, unusable) => {
      const responses = fixtureResponses();
      responses.splice(1, 1, unusable());
      const fetchMock = stubResponses(...responses);

      const patients = await run();

      expect(patients.map((patient) => patient.patientId)).toEqual(ALL_IDS);
      expect(fetchMock.mock.calls[2]![0]).toBe(fetchMock.mock.calls[1]![0]);
      expect(warn).toHaveBeenCalledTimes(2);
      const logged = String(warn.mock.calls[0]);
      expect(logged).toContain('page 2, read 1 of 5: Unrecognised response');
      expect(logged).not.toMatch(/DEMO\d|\d+\/\d+/);
      expect(String(warn.mock.calls)).not.toContain(FAKE_KEY);
    },
  );

  it.each(UNUSABLE_BODIES)('throws when %s persists', async (_case, unusable) => {
    const fetchMock = stubResponses(json(FIXTURES[0]), ...Array.from({ length: 5 }, unusable));

    const error = await errorFrom(run());

    expect(error.message).toContain('page 2 was unusable 5 times');
    expect(error.message).not.toContain(FAKE_KEY);
    expect(error.message).not.toMatch(/DEMO\d/);
    expect(fetchMock).toHaveBeenCalledTimes(6);
    expect(warn).toHaveBeenCalledTimes(5);
  });

  it('stops reading once an absent field comes back', async () => {
    const fetchMock = stubResponses(
      pageOf([record('TEST001', 'age')]),
      pageOf([record('TEST001')]),
    );

    expect(await run()).toMatchObject([{ patientId: 'TEST001', age: 30 }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(warn).not.toHaveBeenCalled();
  });

  it('combines reads that each drop a different field', async () => {
    const fetchMock = stubResponses(
      pageOf([record('TEST001', 'age', 'temperature'), record('TEST002')]),
      pageOf([record('TEST001', 'age'), record('TEST002', 'blood_pressure')]),
      pageOf([record('TEST001', 'blood_pressure'), record('TEST002', 'age')]),
    );

    expect(await run()).toEqual(
      ['TEST001', 'TEST002'].map((patientId) => ({
        patientId,
        bloodPressure: '120/80',
        temperature: 98.6,
        age: 30,
      })),
    );
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('accepts a field absent from all five reads, with one line saying so', async () => {
    const reads = Array.from({ length: 5 }, () => pageOf([record('TEST001', 'temperature')]));
    const fetchMock = stubResponses(...reads);

    const [patient] = await run();

    expect(patient).toMatchObject({ temperature: undefined, age: 30 });
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(warn.mock.calls).toEqual([
      ['patient "TEST001" has no temperature field in any of 5 reads; treating it as missing.'],
    ]);
  });

  const FAILED_READS: [string, () => Response | Error, number][] = [
    ['unreadable bodies', () => new Response('not json'), 1],
    ['failing statuses', () => json({}, 404), 1],
    ['network errors', () => new TypeError('fetch failed'), 5],
  ];

  it.each(FAILED_READS)(
    'throws when %s leave too few usable reads to confirm an absence',
    async (_case, failure, requestsPerRead) => {
      const usable = [1, 2].map(() => pageOf([record('TEST001', 'age')]));
      stubResponses(...usable, ...Array.from({ length: 3 * requestsPerRead }, failure));

      await expect(run()).rejects.toThrow(
        'too few usable reads (2) to confirm: patient "TEST001" has no age field.',
      );
    },
  );

  it('accepts an absence that three usable reads agree on', async () => {
    stubResponses(
      ...[1, 2, 3].map(() => pageOf([record('TEST001', 'age')])),
      ...[1, 2].map(() => new Response('not json')),
    );

    expect(await run()).toMatchObject([{ age: undefined }]);
    expect(String(warn.mock.calls.at(-1))).toContain('in any of 3 reads');
  });

  it('does not use a read whose patient IDs differ', async () => {
    stubResponses(
      pageOf([record('TEST001', 'age')]),
      pageOf([record('TEST002')]),
      pageOf([record('TEST001')]),
    );

    expect(await run()).toMatchObject([{ patientId: 'TEST001', age: 30 }]);
    expect(warn.mock.calls).toEqual([
      ['Patients page 1, read 2 of 5: Patient IDs differ from the earlier read of this page.'],
    ]);
  });

  it('matches by ID and never overwrites a value that is present', async () => {
    const first = [{ ...record('TEST001'), temperature: null }, record('TEST002', 'age')];
    const second = [
      { ...record('TEST002'), age: 70, blood_pressure: '190/110' },
      { ...record('TEST001'), temperature: 103 },
    ];
    stubResponses(pageOf(first), pageOf(second));

    expect(await run()).toMatchObject([
      { patientId: 'TEST001', temperature: null },
      { patientId: 'TEST002', age: 70, bloodPressure: '120/80' },
    ]);
  });

  it('does not read again for values that are present but bad', async () => {
    const bad = { ...record('TEST001'), blood_pressure: '150/', temperature: 'N/A', age: null };
    const fetchMock = stubResponses(pageOf([bad]));

    await run();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it('escapes control characters in a logged patient ID', async () => {
    const read = () => pageOf([record('A\u001b[2J\u009b', 'age')]);
    stubResponses(...Array.from({ length: 5 }, read));

    await run();

    expect(warn.mock.calls[0]![0]).toContain('patient "A\\u001b[2J\\u009b"');
  });

  it('throws when there are no patients, even if the stated total is 0', async () => {
    stubResponses(pageOf([]));

    await expect(run()).rejects.toThrow('returned no patients');
  });

  it('reports a redirect as an HTTP status error without following or retrying', async () => {
    const fetchMock = stubResponses(
      new Response(null, { status: 302, headers: { location: 'https://elsewhere.invalid' } }),
    );

    await expect(run()).rejects.toThrow('page 1 failed with HTTP status 302');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('throws when the unique count does not match the stated total', async () => {
    stubResponses(page(['TEST001'], 2, false));

    await expect(run()).rejects.toThrow('Received 1 patients but the API stated 2');
  });

  it('throws on a repeated ID, even when the unique count matches the total', async () => {
    stubResponses(page(['TEST001'], 2, true), page(['TEST001', 'TEST002'], 2, false));

    await expect(run()).rejects.toThrow('repeated patient ID');
  });

  it('throws when the stated total changes between pages', async () => {
    stubResponses(page(['TEST001'], 2, true), page(['TEST002'], 3, false));

    await expect(run()).rejects.toThrow('total changed');
  });

  it('stops when hasNext never turns false', async () => {
    const fetchMock = stubResponses(
      ...Array.from({ length: 25 }, (_, index) => page([`TEST${index}`], 25, true)),
    );

    await expect(run()).rejects.toThrow('after 20 pages');
    expect(fetchMock).toHaveBeenCalledTimes(20);
  });
});
