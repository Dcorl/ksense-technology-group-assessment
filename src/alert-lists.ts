// Sorts patients into the three lists: high risk, fever and data quality issues.

import { FEVER_THRESHOLD_F, scorePatient } from './risk-scoring.ts';
import type { AssessmentPayload, ValidatedPatient } from './types.ts';

const HIGH_RISK_MIN_TOTAL = 4;

function hasFever({ temperatureF }: ValidatedPatient): boolean {
  return temperatureF !== null && temperatureF >= FEVER_THRESHOLD_F;
}

function hasDataQualityIssue({ bloodPressure, temperatureF, age }: ValidatedPatient): boolean {
  return bloodPressure === null || temperatureF === null || age === null;
}

/** Lists keep the input order, and one patient may appear in several. */
export function buildAlertLists(patients: ValidatedPatient[]): AssessmentPayload {
  const idsWhere = (matches: (patient: ValidatedPatient) => boolean): string[] =>
    patients.filter(matches).map((patient) => patient.patientId);

  return {
    high_risk_patients: idsWhere((patient) => scorePatient(patient).total >= HIGH_RISK_MIN_TOTAL),
    fever_patients: idsWhere(hasFever),
    data_quality_issues: idsWhere(hasDataQualityIssue),
  };
}
