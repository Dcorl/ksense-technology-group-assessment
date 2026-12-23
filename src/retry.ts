// Handles API failures based on their type: temporary ones are retried, others are not.

const MAX_ATTEMPTS = 5;
const BASE_DELAY_MS = 1_000;
const MAX_BACKOFF_MS = 5_000;
const MAX_RETRY_AFTER_MS = 30_000;
const REQUEST_TIMEOUT_MS = 10_000;

/**
 * Retries 429, 5xx, network errors and timeouts. When attempts run out, returns the last response
 * or throws the last error. The request must pass the signal to fetch so it can be timed out.
 */
export async function fetchWithRetry(
  request: (signal: AbortSignal) => Promise<Response>,
): Promise<Response> {
  for (let attempt = 1; attempt < MAX_ATTEMPTS; attempt++) {
    let response: Response | undefined;
    try {
      response = await fetchWithTimeout(request);
      if (!isRetryable(response.status)) return response;
    } catch {
      // Network error or timeout: fall through to the delay and try again.
    }
    await wait(retryDelayMs(attempt, response));
  }

  return fetchWithTimeout(request);
}

export function wait(delayMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

async function fetchWithTimeout(
  request: (signal: AbortSignal) => Promise<Response>,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new DOMException('Request timed out', 'TimeoutError')),
    REQUEST_TIMEOUT_MS,
  );

  try {
    const response = await request(controller.signal);
    // Read a copy of the body here so that a stalled or dropped download is timed out and retried
    // too. The original response stays readable, whatever its status.
    await response.clone().arrayBuffer();
    return response;
  } finally {
    clearTimeout(timer);
  }
}

function isRetryable(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

function retryDelayMs(attempt: number, response: Response | undefined): number {
  const requested = parseRetryAfterMs(response?.headers.get('retry-after'));
  // At least the base delay: "0" or a past date would otherwise spend every attempt at once.
  if (requested !== null) {
    return Math.min(Math.max(requested, BASE_DELAY_MS), MAX_RETRY_AFTER_MS);
  }

  return Math.min(BASE_DELAY_MS * 2 ** (attempt - 1), MAX_BACKOFF_MS);
}

/** Accepts both forms of the header: a number of seconds, or an HTTP date. */
function parseRetryAfterMs(header: string | null | undefined): number | null {
  const value = header?.trim();
  if (!value) return null;
  if (/^\d+$/.test(value)) return Number(value) * 1_000;

  // Date.parse alone is too lenient: it reads strings such as "-5" as dates.
  const date = value.endsWith(' GMT') ? Date.parse(value) : Number.NaN;
  return Number.isNaN(date) ? null : date - Date.now();
}
