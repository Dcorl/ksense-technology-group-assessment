import type { BloodPressure, RiskScore, ValidatedPatient } from './types.ts';

export const FEVER_THRESHOLD_F = 99.6;
const HIGH_FEVER_THRESHOLD_F = 101;

/** Checked from the highest stage down, so split readings take the higher stage. */
export function scoreBloodPressure(value: BloodPressure | null): number {
  // If the blood pressure is null (missing or invalid), the score is 0.
  if (value === null) {
    return 0;
  }

  const { systolic, diastolic } = value;
  if (systolic >= 140 || diastolic >= 90) {
    return 3;
  }
  if (systolic >= 130 || diastolic >= 80) {
    return 2;
  }
  return systolic >= 120 ? 1 : 0;
}

/**
 * If the temperature is null or below the fever threshold, the score is 0.
 * A reading between two published bands takes the lower one.
 */
export function scoreTemperature(value: number | null): number {
  if (value === null || value < FEVER_THRESHOLD_F) {
    return 0;
  }
  // Below a high fever (101) scores 1, otherwise 2.
  return value < HIGH_FEVER_THRESHOLD_F ? 1 : 2;
}

/** If the age is under 40 or null, the score is 0. */
export function scoreAge(value: number | null): number {
  if (value === null || value < 40) {
    return 0;
  }
  // From 40 to 65 scores 1, and over 65 scores 2.
  return value <= 65 ? 1 : 2;
}

export function scorePatient(patient: ValidatedPatient): RiskScore {
  const bloodPressure = scoreBloodPressure(patient.bloodPressure);
  const temperature = scoreTemperature(patient.temperatureF);
  const age = scoreAge(patient.age);
  return { bloodPressure, temperature, age, total: bloodPressure + temperature + age };
}
