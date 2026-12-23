const API_BASE_URL = 'https://assessment.ksensetech.com/api';

export interface Config {
  readonly apiKey: string;
  readonly apiBaseUrl: string;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const apiKey = env['KSENSE_API_KEY']?.trim();

  if (!apiKey) {
    throw new Error('KSENSE_API_KEY is not set. Add KSENSE_API_KEY=<your key> to a .env file in the project root.');
  }

  // Rejected here because fetch's own header error can include the value.
  if (!/^[\x21-\x7E]+$/.test(apiKey)) {
    throw new Error(
      'KSENSE_API_KEY contains a whitespace, control or non-ASCII character. Check the value in .env.',
    );
  }

  return { apiKey, apiBaseUrl: API_BASE_URL };
}
