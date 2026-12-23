import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.ts';

const FAKE_KEY = 'fake-key-for-tests';

describe('loadConfig', () => {
  it('returns the key and base URL', () => {
    expect(loadConfig({ KSENSE_API_KEY: FAKE_KEY })).toEqual({
      apiKey: FAKE_KEY,
      apiBaseUrl: 'https://assessment.ksensetech.com/api',
    });
  });

  it('trims surrounding whitespace', () => {
    expect(loadConfig({ KSENSE_API_KEY: `  ${FAKE_KEY}\r\n` }).apiKey).toBe(FAKE_KEY);
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['whitespace-only', ' \t\n'],
  ])('rejects a %s API key, naming the variable', (_case, value) => {
    expect(() => loadConfig({ KSENSE_API_KEY: value })).toThrow(/KSENSE_API_KEY is not set/);
  });

  it.each([
    ['an embedded space', 'fake key'],
    ['an embedded newline', 'fake\nkey'],
    ['a non-ASCII character', 'fake-kéy'],
  ])('rejects a key with %s', (_case, value) => {
    expect(() => loadConfig({ KSENSE_API_KEY: value })).toThrow(/KSENSE_API_KEY contains/);
  });

  it('does not include a malformed key in the error', () => {
    expect(() => loadConfig({ KSENSE_API_KEY: 'fake secret' })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('fake secret') }),
    );
  });
});
