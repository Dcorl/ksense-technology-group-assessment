// Fetches every page of patients from the API and checks that none are missing or repeated.

import type { Config } from './config.ts';
import {
  normalizePatientsPage,
  UnrecognisedResponseError,
  VITAL_FIELDS,
} from './response-normalizer.ts';
import { fetchWithRetry, wait } from './retry.ts';
import type { PatientsPage, RawPatient } from './types.ts';

const PAGE_SIZE = 20;
/** About 50 patients are expected; this only stops an endless hasNext. */
const MAX_PAGES = 20;
/** The API occasionally answers 200 with a faulty body, so a page may be read more than once. */
const MAX_PAGE_READS = 5;
const PAGE_REREAD_DELAY_MS = 1_000;
/** Two was not enough: in simulation, two reads sometimes dropped the same field by chance. */
const MIN_READS_TO_CONFIRM_ABSENCE = 3;

/** Returns every patient in API order, or throws. A partial set is never returned. */
export async function fetchAllPatients(config: Config): Promise<RawPatient[]> {
  const patients: RawPatient[] = [];
  let statedTotal: number | undefined;

  for (let pageNumber = 1; pageNumber <= MAX_PAGES; pageNumber++) {
    const page = await readPage(config, pageNumber);

    statedTotal ??= page.total;
    if (page.total !== statedTotal) {
      throw new Error(
        `The stated total changed from ${statedTotal} to ${page.total} on page ${pageNumber}.`,
      );
    }

    patients.push(...page.patients);
    if (!page.hasNext) {
      assertComplete(patients, statedTotal);
      return patients;
    }
  }

  throw new Error(`The API still reported another page after ${MAX_PAGES} pages.`);
}

/**
 * A read can be unusable or drop a vital field as a one-off, so usable reads of a page are combined
 * until nothing is absent. A field is accepted as absent only if enough reads all lacked it.
 */
async function readPage(config: Config, pageNumber: number): Promise<PatientsPage> {
  let combined: PatientsPage | undefined;
  let usableReads = 0;
  let lastProblem = '';

  for (let read = 1; read <= MAX_PAGE_READS; read++) {
    if (read > 1) await wait(PAGE_REREAD_DELAY_MS);

    try {
      const page = await fetchPage(config, pageNumber);
      combined = combined ? fillAbsentFields(combined, page) : page;
      usableReads++;
      if (describeAbsences(combined.patients).length === 0) return combined;
    } catch (error) {
      // A failed request ends the run, unless an earlier read of this page was usable.
      if (!(error instanceof UnrecognisedResponseError) && !combined) throw error;

      lastProblem = error instanceof Error ? error.message : 'unknown error';
      console.warn(
        `Patients page ${pageNumber}, read ${read} of ${MAX_PAGE_READS}: ${lastProblem}`,
      );
    }
  }

  if (!combined) {
    throw new Error(
      `Patients page ${pageNumber} was unusable ${MAX_PAGE_READS} times. ${lastProblem}`,
    );
  }

  const absences = describeAbsences(combined.patients);
  if (usableReads < MIN_READS_TO_CONFIRM_ABSENCE) {
    throw new Error(
      `Patients page ${pageNumber} had too few usable reads (${usableReads}) to confirm: ` +
        `${absences.join('; ')}.`,
    );
  }
  for (const absence of absences) {
    console.warn(`${absence} in any of ${usableReads} reads; treating it as missing.`);
  }
  return combined;
}

/** Fills only absent fields, matching by patient ID. Present values, even bad ones, are kept. */
function fillAbsentFields(known: PatientsPage, next: PatientsPage): PatientsPage {
  if (sortedIds(known) !== sortedIds(next)) {
    throw new UnrecognisedResponseError('Patient IDs differ from the earlier read of this page.');
  }

  const nextById = new Map(next.patients.map((patient) => [patient.patientId, patient]));
  const patients = known.patients.map((patient) => {
    const filled = { ...patient };
    for (const property of Object.keys(VITAL_FIELDS) as (keyof typeof VITAL_FIELDS)[]) {
      if (filled[property] === undefined) {
        filled[property] = nextById.get(patient.patientId)?.[property];
      }
    }
    return filled;
  });
  return { ...known, patients };
}

function sortedIds(page: PatientsPage): string {
  return JSON.stringify(page.patients.map((patient) => patient.patientId).sort());
}

async function fetchPage(config: Config, pageNumber: number): Promise<PatientsPage> {
  const response = await requestPage(config, pageNumber);
  if (!response.ok) {
    throw new Error(
      `Fetching patients page ${pageNumber} failed with HTTP status ${response.status}.`,
    );
  }

  return normalizePatientsPage(await parseJson(response));
}

function describeAbsences(patients: RawPatient[]): string[] {
  return patients.flatMap((patient) =>
    Object.entries(VITAL_FIELDS)
      .filter(([property]) => patient[property as keyof typeof VITAL_FIELDS] === undefined)
      .map(([, field]) => `patient ${quoteForTerminal(patient.patientId)} has no ${field} field`),
  );
}

/** IDs come from the server. JSON.stringify leaves DEL and the C1 controls, so escape those too. */
function quoteForTerminal(value: string): string {
  return JSON.stringify(value).replace(
    /[\x7f-\x9f]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

async function requestPage(config: Config, pageNumber: number): Promise<Response> {
  const url = `${config.apiBaseUrl}/patients?page=${pageNumber}&limit=${PAGE_SIZE}`;

  try {
    return await fetchWithRetry((signal) =>
      // A followed redirect would carry the key header to wherever it points.
      fetch(url, { headers: { 'x-api-key': config.apiKey }, redirect: 'manual', signal }),
    );
  } catch (error) {
    // The original message is left out: a fetch error can quote request headers.
    const kind = error instanceof Error ? error.name : 'unknown error';
    throw new Error(`Fetching patients page ${pageNumber} failed: ${kind}.`);
  }
}

async function parseJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    // The parser's message quotes the body, which may contain patient values.
    throw new UnrecognisedResponseError('Unrecognised response: body is not valid JSON.');
  }
}

function assertComplete(patients: RawPatient[], statedTotal: number): void {
  if (patients.length === 0) throw new Error('The API returned no patients.');

  const uniqueCount = new Set(patients.map((patient) => patient.patientId)).size;

  if (uniqueCount !== patients.length) {
    throw new Error(`${patients.length - uniqueCount} repeated patient ID(s) across the pages.`);
  }
  if (uniqueCount !== statedTotal) {
    throw new Error(`Received ${uniqueCount} patients but the API stated ${statedTotal}.`);
  }
}
