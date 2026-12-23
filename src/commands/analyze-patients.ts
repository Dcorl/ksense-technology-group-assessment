import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { buildAlertLists } from '../alert-lists.ts';
import { loadConfig } from '../config.ts';
import { validatePatient } from '../patient-validation.ts';
import { fetchAllPatients } from '../patients-api.ts';
import { scorePatient } from '../risk-scoring.ts';
import type { AssessmentPayload, RawPatient } from '../types.ts';

const PAYLOAD_PATH = join(import.meta.dirname, '../../output/assessment-payload.json');

/** Fetches and scores every patient, then writes the lists for a person to review. */
export async function analyzePatients(
  payloadPath: string = PAYLOAD_PATH,
  env: Record<string, string | undefined> = process.env,
): Promise<AssessmentPayload> {
  // Removed first so that a failed run cannot leave an old result that looks new.
  await rm(payloadPath, { force: true });

  const rawPatients = await fetchAllPatients(loadConfig(env));
  const payload = buildAlertLists(rawPatients.map(validatePatient));

  printScores(rawPatients, payload);
  printLists(payload);

  await mkdir(dirname(payloadPath), { recursive: true });
  await writeFile(payloadPath, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`\nSaved to ${payloadPath}. Nothing has been submitted.`);

  return payload;
}

/** Shows each value as received beside its points, so the scoring can be checked by hand. */
function printScores(rawPatients: RawPatient[], payload: AssessmentPayload): void {
  console.table(
    rawPatients.map((patient) => {
      const points = scorePatient(validatePatient(patient));
      return {
        patient: patient.patientId,
        bp: displayValue(patient.bloodPressure),
        bpPoints: points.bloodPressure,
        temp: displayValue(patient.temperature),
        tempPoints: points.temperature,
        age: displayValue(patient.age),
        agePoints: points.age,
        total: points.total,
        highRisk: payload.high_risk_patients.includes(patient.patientId) ? 'yes' : '',
        fever: payload.fever_patients.includes(patient.patientId) ? 'yes' : '',
        badData: payload.data_quality_issues.includes(patient.patientId) ? 'yes' : '',
      };
    }),
  );
}

function displayValue(value: unknown): unknown {
  return value === undefined ? '(absent)' : value;
}

function printLists(payload: AssessmentPayload): void {
  for (const [name, ids] of Object.entries({ ...payload })) {
    // IDs come from the server: JSON.stringify keeps control characters out of the terminal.
    console.log(`\n${name} (${ids.length}): ${ids.map((id) => JSON.stringify(id)).join(', ')}`);
  }
}

if (import.meta.main) {
  try {
    await analyzePatients();
  } catch (error) {
    console.error(`Analysis failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
