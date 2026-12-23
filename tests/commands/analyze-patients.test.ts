import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analyzePatients } from '../../src/commands/analyze-patients.ts';
import expectedLists from '../fixtures/expected-alert-lists.json' with { type: 'json' };
import page1 from '../fixtures/patients-page-1.json' with { type: 'json' };
import page2 from '../fixtures/patients-page-2.json' with { type: 'json' };
import page3 from '../fixtures/patients-page-3.json' with { type: 'json' };

const ENV = { KSENSE_API_KEY: 'fake-key-for-tests' };

describe('analyzePatients', () => {
  let directory: string;
  let payloadPath: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'analyze-patients-'));
    payloadPath = join(directory, 'output', 'payload.json');
    // Skips the waits between page reads; file access still runs normally.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.setTimerTickMode('nextTimerAsync');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'table').mockImplementation(() => {});
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await rm(directory, { recursive: true, force: true });
  });

  it('turns the three observed pages into the expected payload file', async () => {
    const pages = [page1, page2, page3];
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      const page = Number(new URL(url).searchParams.get('page'));
      return Response.json(pages[page - 1]);
    }));

    await analyzePatients(payloadPath, ENV);

    expect(JSON.parse(await readFile(payloadPath, 'utf8'))).toEqual(expectedLists);
  });

  it('removes an old payload when the run fails', async () => {
    const oldPayload = join(directory, 'old-payload.json');
    await writeFile(oldPayload, '{}');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('denied', { status: 401 })));

    await expect(analyzePatients(oldPayload, ENV)).rejects.toThrow(/401/);

    await expect(readFile(oldPayload)).rejects.toThrow(/ENOENT/);
  });
});
