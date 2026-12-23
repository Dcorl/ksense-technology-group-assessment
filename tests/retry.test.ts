import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchWithRetry } from '../src/retry.ts';

const URL_UNDER_TEST = 'https://example.invalid/resource';
const NOW = new Date('2026-01-01T00:00:00Z');

type Outcome = Response | Error | 'hang';

let callTimes: number[];

/** Each call takes the next outcome; the last one repeats. */
function stubFetch(...outcomes: Outcome[]) {
  const fetchMock = vi.fn((_url: string, init?: RequestInit): Promise<Response> => {
    callTimes.push(Date.now() - NOW.getTime());
    const outcome = outcomes[Math.min(callTimes.length, outcomes.length) - 1]!;

    if (outcome === 'hang') {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      });
    }
    return outcome instanceof Error
      ? Promise.reject(outcome)
      : Promise.resolve(outcome.clone());
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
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

function run(): Promise<Response> {
  return settle(fetchWithRetry((signal) => fetch(URL_UNDER_TEST, { signal })));
}

function reply(status: number, headers: Record<string, string> = {}): Response {
  return new Response('{"ok":true}', { status, headers });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(NOW);
  callTimes = [];
  stubFetch(new Error('fetch was not stubbed by this test'));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('fetchWithRetry', () => {
  it.each([
    ['429 without Retry-After', reply(429)],
    ['500', reply(500)],
    ['503', reply(503)],
    ['a network error', new TypeError('fetch failed')],
  ])('retries %s and returns the success', async (_case, failure) => {
    const fetchMock = stubFetch(failure, reply(200));

    const response = await run();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(callTimes).toEqual([0, 1_000]);
  });

  it('times out a hanging request and retries it', async () => {
    stubFetch('hang', reply(200));

    expect((await run()).status).toBe(200);
    expect(callTimes).toEqual([0, 11_000]);
  });

  it('times out a body that never finishes and retries', async () => {
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      if (fetchMock.mock.calls.length > 1) return Promise.resolve(reply(200));
      const body = new ReadableStream({
        start(controller) {
          init?.signal?.addEventListener('abort', () => controller.error(init.signal?.reason));
        },
      });
      return Promise.resolve(new Response(body));
    });
    vi.stubGlobal('fetch', fetchMock);

    expect((await run()).status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['seconds', '7', 7_000],
    ['an HTTP date', new Date(NOW.getTime() + 12_000).toUTCString(), 12_000],
    ['a past date, raised to the base', new Date(NOW.getTime() - 60_000).toUTCString(), 1_000],
    ['zero, raised to the base delay', '0', 1_000],
    ['an excessive value, capped', '3600', 30_000],
    ['an unreadable value, ignored', '-5', 1_000],
  ])('waits according to Retry-After given as %s', async (_case, retryAfter, delayMs) => {
    stubFetch(reply(429, { 'retry-after': retryAfter }), reply(200));

    expect((await run()).status).toBe(200);
    expect(callTimes).toEqual([0, delayMs]);
  });

  it('still spaces out attempts when Retry-After is always 0', async () => {
    stubFetch(reply(429, { 'retry-after': '0' }));

    expect((await run()).status).toBe(429);
    expect(callTimes).toEqual([0, 1_000, 2_000, 3_000, 4_000]);
  });

  it.each([301, 302, 304, 307])('returns a %i at once, with its headers', async (status) => {
    const fetchMock = stubFetch(new Response(null, { status, headers: { location: '/moved' } }));

    const response = await run();

    expect(response.status).toBe(status);
    expect(response.headers.get('location')).toBe('/moved');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns the last response after five tries, with growing delays', async () => {
    const fetchMock = stubFetch(reply(503));

    expect((await run()).status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(callTimes).toEqual([0, 1_000, 3_000, 7_000, 12_000]);
  });

  it('throws the last network error when attempts run out', async () => {
    const last = new TypeError('last failure');
    const fetchMock = stubFetch(
      new TypeError('1'),
      new TypeError('2'),
      new TypeError('3'),
      new TypeError('4'),
      last,
    );

    await expect(run()).rejects.toBe(last);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('throws a timeout error when every attempt hangs', async () => {
    stubFetch('hang');

    await expect(run()).rejects.toMatchObject({ name: 'TimeoutError' });
    expect(callTimes).toHaveLength(5);
  });

  it.each([400, 401, 403, 404])('returns %i at once without retrying', async (status) => {
    const fetchMock = stubFetch(reply(status), reply(200));

    expect((await run()).status).toBe(status);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('leaves no timer running after a response', async () => {
    stubFetch(reply(200));

    await run();

    expect(vi.getTimerCount()).toBe(0);
  });
});
