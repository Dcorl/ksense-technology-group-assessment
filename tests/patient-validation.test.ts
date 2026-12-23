import { describe, expect, it } from 'vitest';
import { buildAlertLists } from '../src/alert-lists.ts';
import { validatePatient } from '../src/patient-validation.ts';
import { scorePatient } from '../src/risk-scoring.ts';
import type { RawPatient } from '../src/types.ts';

// Every vital here scores 0 and is clean, so each case isolates the field it replaces.
const HEALTHY: RawPatient = {
  patientId: 'TEST001',
  bloodPressure: '110/70',
  temperature: 98.6,
  age: 30,
};

function validate(overrides: Partial<RawPatient>) {
  return validatePatient({ ...HEALTHY, ...overrides });
}

// Values no field accepts, whatever its type.
const WRONG_FOR_ANY_FIELD: [string, unknown][] = [
  ['null', null],
  ['undefined', undefined],
  ['empty', ''],
  ['whitespace-only', '  \t'],
  ['boolean', true],
  ['object', {}],
  ['array', []],
];

const WRONG_NUMBERS: [string, unknown][] = [
  ['partly numeric', '45abc'],
  ['exponent notation', '1e2'],
  ['hexadecimal', '0x2D'],
  ['NaN', NaN],
  ['"NaN"', 'NaN'],
  ['Infinity', Infinity],
  ['-Infinity', -Infinity],
  ['"Infinity"', 'Infinity'],
  ['negative', -1],
  ['negative string', '-5'],
  ['single-item array', [45]],
];

const INVALID_BLOOD_PRESSURES: [string, unknown][] = [
  ...WRONG_FOR_ANY_FIELD,
  ['"150/"', '150/'],
  ['"/90"', '/90'],
  ['"/95"', '/95'],
  ['"INVALID"', 'INVALID'],
  ['"INVALID_BP_FORMAT"', 'INVALID_BP_FORMAT'],
  ['"N/A"', 'N/A'],
  ['slash only', '/'],
  ['single number', '150'],
  ['number type', 150],
  ['array of parts', [150, 95]],
  ['object of parts', { systolic: 150, diastolic: 95 }],
  ['wrong separator', '150-95'],
  ['three parts', '150/95/80'],
  ['two slashes', '150//95'],
  ['bad systolic', 'abc/95'],
  ['bad diastolic', '150/abc'],
  ['trailing text', '150/95 mmHg'],
  ['space inside a number', '15 0/95'],
  ['decimal part', '150.5/95'],
  ['exponent part', '1e2/95'],
  ['negative systolic', '-150/95'],
  ['negative diastolic', '150/-95'],
  ['zero systolic', '0/95'],
  ['zero diastolic', '150/0'],
];

const INVALID_TEMPERATURES: [string, unknown][] = [
  ...WRONG_FOR_ANY_FIELD,
  ...WRONG_NUMBERS,
  ['"TEMP_ERROR"', 'TEMP_ERROR'],
  ['"invalid"', 'invalid'],
  ['zero', 0],
  ['zero string', '0'],
];

const INVALID_AGES: [string, unknown][] = [
  ...WRONG_FOR_ANY_FIELD,
  ...WRONG_NUMBERS,
  ['"fifty-three"', 'fifty-three'],
  ['"unknown"', 'unknown'],
];

function expectScoredZeroAndFlagged(field: 'bloodPressure' | 'temperature' | 'age', value: unknown) {
  const patient = validate({ [field]: value });

  expect(patient[field === 'temperature' ? 'temperatureF' : field]).toBeNull();
  expect(scorePatient(patient)[field]).toBe(0);
  expect(buildAlertLists([patient]).data_quality_issues).toEqual(['TEST001']);
}

describe('validatePatient', () => {
  it('converts a well-formed record', () => {
    expect(validatePatient(HEALTHY)).toEqual({
      patientId: 'TEST001',
      bloodPressure: { systolic: 110, diastolic: 70 },
      temperatureF: 98.6,
      age: 30,
    });
  });

  it.each(INVALID_BLOOD_PRESSURES)(
    'scores 0 and flags blood pressure: %s',
    (_case, value) => expectScoredZeroAndFlagged('bloodPressure', value),
  );

  it.each(INVALID_TEMPERATURES)(
    'scores 0 and flags temperature: %s',
    (_case, value) => expectScoredZeroAndFlagged('temperature', value),
  );

  it.each(INVALID_AGES)(
    'scores 0 and flags age: %s',
    (_case, value) => expectScoredZeroAndFlagged('age', value),
  );

  it.each([' 150/95 ', '150 / 95', '150/ 95'])(
    'allows whitespace around blood pressure parts: "%s"',
    (value) => {
      expect(validate({ bloodPressure: value }).bloodPressure).toEqual({
        systolic: 150,
        diastolic: 95,
      });
    },
  );

  it.each([
    ['integer temperature', 'temperature', 99, 99],
    ['numeric string temperature', 'temperature', '101.2', 101.2],
    ['padded numeric string temperature', 'temperature', ' 99.6 ', 99.6],
    ['numeric string age', 'age', '45', 45],
    ['padded numeric string age', 'age', ' 45 ', 45],
    ['age zero', 'age', 0, 0],
    ['age zero string', 'age', '0', 0],
  ] as const)('accepts %s', (_case, field, value, expected) => {
    const patient = validate({ [field]: value });

    expect(patient[field === 'temperature' ? 'temperatureF' : field]).toBe(expected);
    expect(buildAlertLists([patient]).data_quality_issues).toEqual([]);
  });

  it('keeps the valid fields when another field is bad', () => {
    expect(validate({ bloodPressure: 'N/A', temperature: 101.8, age: 28 })).toEqual({
      patientId: 'TEST001',
      bloodPressure: null,
      temperatureF: 101.8,
      age: 28,
    });
  });
});
