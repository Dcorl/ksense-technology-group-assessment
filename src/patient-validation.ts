import type { BloodPressure, RawPatient, ValidatedPatient } from './types.ts';

// Digits with an optional fraction: Number() alone would also accept "", "1e2" and "0x2D".
const PLAIN_DECIMAL = /^\d+(\.\d+)?$/;
const BLOOD_PRESSURE = /^\s*(\d+)\s*\/\s*(\d+)\s*$/;

/** Accepts a finite, non-negative number, or a string holding nothing but one. */
function parseNumber(value: unknown): number | null {
  let parsed: number;
  if (typeof value === 'number') {
    parsed = value;
  } else if (typeof value === 'string' && PLAIN_DECIMAL.test(value.trim())) {
    parsed = Number(value.trim());
  } else {
    return null;
  }
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function parseTemperature(value: unknown): number | null {
  const temperatureF = parseNumber(value);
  return temperatureF === 0 ? null : temperatureF;
}

/** If either half is bad, the whole reading is rejected. */
function parseBloodPressure(value: unknown): BloodPressure | null {
  if (typeof value !== 'string') {
    return null;
  }
  const match = BLOOD_PRESSURE.exec(value);
  if (!match) {
    return null;
  }
  const systolic = parseNumber(match[1]);
  const diastolic = parseNumber(match[2]);
  return systolic && diastolic ? { systolic, diastolic } : null;
}

export function validatePatient(raw: RawPatient): ValidatedPatient {
  return {
    patientId: raw.patientId,
    bloodPressure: parseBloodPressure(raw.bloodPressure),
    temperatureF: parseTemperature(raw.temperature),
    age: parseNumber(raw.age),
  };
}
