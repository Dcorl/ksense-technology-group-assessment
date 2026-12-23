import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildAlertLists } from '../src/alert-lists.ts';
import { validatePatient } from '../src/patient-validation.ts';
import type { RawPatient, ValidatedPatient } from '../src/types.ts';

// Defaults score 0, so each test sets only what it is about.
function patient(patientId: string, overrides: Partial<ValidatedPatient> = {}): ValidatedPatient {
  return {
    patientId,
    bloodPressure: { systolic: 110, diastolic: 70 },
    temperatureF: 98.6,
    age: 30,
    ...overrides,
  };
}

const STAGE_1 = { systolic: 135, diastolic: 70 };
const STAGE_2 = { systolic: 150, diastolic: 95 };

function readFixture(name: string) {
  return JSON.parse(readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8'));
}

interface FixtureRecord {
  patient_id: string;
  blood_pressure?: unknown;
  temperature?: unknown;
  age?: unknown;
}

describe('buildAlertLists', () => {
  it.each([
    ['total 3 from BP 2 + age 1', { bloodPressure: STAGE_1, age: 50 }, []],
    ['total 3 from BP 3 alone', { bloodPressure: STAGE_2 }, []],
    ['total 4 from BP 2 + age 2', { bloodPressure: STAGE_1, age: 70 }, ['TEST001']],
    ['total 4 from BP 3 + temperature 1', { bloodPressure: STAGE_2, temperatureF: 99.6 }, [
      'TEST001',
    ]],
  ])('applies the high-risk threshold: %s', (_case, vitals, expected) => {
    expect(buildAlertLists([patient('TEST001', vitals)]).high_risk_patients).toEqual(expected);
  });

  it.each([
    [99.5, []],
    [99.55, []],
    [99.6, ['TEST001']],
    [101.0, ['TEST001']],
  ])('applies the fever threshold at %s F', (temperatureF, expected) => {
    const lists = buildAlertLists([patient('TEST001', { temperatureF })]);

    expect(lists.fever_patients).toEqual(expected);
  });

  it('puts one patient in every list that applies', () => {
    const sick = patient('TEST001', { bloodPressure: STAGE_2, temperatureF: 102, age: null });

    expect(buildAlertLists([sick])).toEqual({
      high_risk_patients: ['TEST001'],
      fever_patients: ['TEST001'],
      data_quality_issues: ['TEST001'],
    });
  });

  it('counts fever when blood pressure is invalid', () => {
    const lists = buildAlertLists([
      patient('TEST001', { bloodPressure: null, temperatureF: 101.8 }),
    ]);

    expect(lists).toEqual({
      high_risk_patients: [],
      fever_patients: ['TEST001'],
      data_quality_issues: ['TEST001'],
    });
  });

  it('lists a patient once when several fields are bad', () => {
    const blank = patient('TEST001', { bloodPressure: null, temperatureF: null, age: null });

    expect(buildAlertLists([blank]).data_quality_issues).toEqual(['TEST001']);
  });

  it('keeps the input order in every list', () => {
    const vitals = { bloodPressure: STAGE_2, temperatureF: 102, age: null };
    const ids = ['TEST003', 'TEST001', 'TEST002'];

    expect(buildAlertLists(ids.map((id) => patient(id, vitals)))).toEqual({
      high_risk_patients: ids,
      fever_patients: ids,
      data_quality_issues: ids,
    });
  });

  it('returns three empty lists for no patients', () => {
    expect(buildAlertLists([])).toEqual({
      high_risk_patients: [],
      fever_patients: [],
      data_quality_issues: [],
    });
  });

  it('matches the independently worked lists for the observed data', () => {
    const records: FixtureRecord[] = [1, 2, 3].flatMap(
      (page) => readFixture(`patients-page-${page}.json`).data,
    );
    const raw: RawPatient[] = records.map((record) => ({
      patientId: record.patient_id,
      bloodPressure: record.blood_pressure,
      temperature: record.temperature,
      age: record.age,
    }));

    expect(raw).toHaveLength(47);
    expect(buildAlertLists(raw.map(validatePatient))).toEqual(
      readFixture('expected-alert-lists.json'),
    );
  });
});
