import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { submitAssessment } from '../src/submission.ts';

const CONFIG = { apiKey: 'fake-key-for-tests', apiBaseUrl: 'https://api.invalid/api' };
const PAYLOAD = {
  high_risk_patients: ['TEST001'],
  fever_patients: ['TEST002'],
  data_quality_issues: [],
};

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('submitAssessment', () => {
  it('posts the payload once with the key header, no redirects and a timeout', async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true }));

    await expect(submitAssessment(CONFIG, PAYLOAD)).resolves.toEqual({
      status: 200,
      body: { success: true },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.invalid/api/submit-assessment');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({
      'content-type': 'application/json',
      'x-api-key': 'fake-key-for-tests',
    });
    expect(JSON.parse(init?.body as string)).toEqual(PAYLOAD);
    expect(init?.redirect).toBe('manual');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([302, 429, 500, 503])('returns a %i after exactly one request', async (status) => {
    fetchMock.mockResolvedValue(new Response('server text', { status }));

    await expect(submitAssessment(CONFIG, PAYLOAD)).resolves.toEqual({
      status,
      body: 'server text',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('throws a network error after exactly one request', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    await expect(submitAssessment(CONFIG, PAYLOAD)).rejects.toThrow('fetch failed');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps the status when the body cannot be read', async () => {
    const response = new Response(null, { status: 201 });
    vi.spyOn(response, 'text').mockRejectedValue(new TypeError('terminated'));
    fetchMock.mockResolvedValue(response);

    await expect(submitAssessment(CONFIG, PAYLOAD)).resolves.toMatchObject({ status: 201 });
  });
});
