// Sends the three lists to the assessment API.

import type { Config } from './config.ts';
import type { AssessmentPayload } from './types.ts';

const TIMEOUT_MS = 30_000;

export interface SubmissionResponse {
  status: number;
  body: unknown;
}

/**
 * Sends the assessment with exactly one request. Only 3 submissions are allowed in total, so this
 * must never retry: after a failure the server may already have counted the attempt.
 */
export async function submitAssessment(
  config: Config,
  payload: AssessmentPayload,
): Promise<SubmissionResponse> {
  const response = await fetch(`${config.apiBaseUrl}/submit-assessment`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': config.apiKey },
    body: JSON.stringify(payload),
    // A followed redirect would be a second request.
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  return { status: response.status, body: await readBody(response) };
}

/** The status has already arrived, so a body that cannot be read must not hide it. */
async function readBody(response: Response): Promise<unknown> {
  let text: string;
  try {
    text = await response.text();
  } catch {
    return '(the response body could not be read)';
  }

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
