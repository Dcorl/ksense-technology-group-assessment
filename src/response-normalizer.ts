// Checks that an API reply has the expected layout and keeps only needed fields

import type { PatientsPage, RawPatient } from './types.ts';

const MAX_KEYS_DESCRIBED = 10;

/** RawPatient property to the API's field name. */
export const VITAL_FIELDS = {
  bloodPressure: 'blood_pressure',
  temperature: 'temperature',
  age: 'age',
} as const;

/** The message describes the shape of a response only, so it is safe to log. */
export class UnrecognisedResponseError extends Error {
  override name = 'UnrecognisedResponseError';
}

/**
 * Accepts only the documented envelope. Add another one only from an observed response.
 * Vital values are passed through unchecked, including missing ones.
 */
export function normalizePatientsPage(body: unknown): PatientsPage {
  if (!isObject(body)) throw unrecognised('body is not an object', body);

  const { data, pagination } = body;
  if (!Array.isArray(data)) throw unrecognised('data is not an array', body);
  if (!isObject(pagination)) throw unrecognised('pagination is not an object', body);

  const { hasNext, total } = pagination;
  if (typeof hasNext !== 'boolean') {
    throw unrecognised('pagination.hasNext is not a boolean', pagination);
  }
  if (typeof total !== 'number' || !Number.isInteger(total) || total < 0) {
    throw unrecognised('pagination.total is not a non-negative integer', pagination);
  }

  const patients = data.map((record: unknown, index): RawPatient => {
    if (!isObject(record)) throw unrecognised(`data[${index}] is not an object`, record);

    const patientId = record['patient_id'];
    if (typeof patientId !== 'string' || patientId.trim() === '') {
      throw unrecognised(`data[${index}] has no patient_id`, record);
    }

    return {
      patientId,
      bloodPressure: record['blood_pressure'],
      temperature: record['temperature'],
      age: record['age'],
    };
  });

  // A vital absent from every record is more likely a renamed field than that many bad patients.
  if (patients.length > 1) {
    for (const [property, field] of Object.entries(VITAL_FIELDS)) {
      const key = property as keyof typeof VITAL_FIELDS;
      if (patients.every((patient) => patient[key] === undefined)) {
        throw unrecognised(`no record has ${field}`, data[0]);
      }
    }
  }

  return { patients, hasNext, total };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function unrecognised(reason: string, body: unknown): UnrecognisedResponseError {
  return new UnrecognisedResponseError(
    `Unrecognised response: ${reason} (received ${describeShape(body)}).`,
  );
}

function describeShape(body: unknown): string {
  if (!isObject(body)) return describeType(body);

  // A key that is not a plain word could itself be data (such as a patient ID), so hide it.
  const keys = Object.entries(body)
    .slice(0, MAX_KEYS_DESCRIBED)
    .map(([key, value]) => {
      const name = /^[A-Za-z_]{1,30}$/.test(key) ? key : '<hidden>';
      return `${name}: ${describeType(value)}`;
    });
  return `{${keys.join(', ')}}`;
}

function describeType(value: unknown): string {
  if (value === null) return 'null';
  return Array.isArray(value) ? 'array' : typeof value;
}
