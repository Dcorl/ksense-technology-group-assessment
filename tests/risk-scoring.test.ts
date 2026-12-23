import { describe, expect, it } from 'vitest';
import {
  scoreAge,
  scoreBloodPressure,
  scorePatient,
  scoreTemperature,
} from '../src/risk-scoring.ts';

describe('scoreBloodPressure', () => {
  it.each([
    // systolic boundaries, diastolic normal
    [119, 70, 0],
    [120, 70, 1],
    [129, 70, 1],
    [130, 70, 2],
    [139, 70, 2],
    [140, 70, 3],
    // diastolic boundaries, systolic normal
    [110, 79, 0],
    [110, 80, 2],
    [110, 89, 2],
    [110, 90, 3],
  ])('scores %i/%i as %i', (systolic, diastolic, expected) => {
    expect(scoreBloodPressure({ systolic, diastolic })).toBe(expected);
  });

  it.each([
    ['normal systolic, stage 1 diastolic', 119, 80, 2],
    ['low systolic, stage 2 diastolic', 90, 100, 3],
    ['elevated systolic, stage 1 diastolic', 125, 85, 2],
    ['elevated systolic, stage 2 diastolic', 125, 95, 3],
    ['stage 1 systolic, stage 2 diastolic', 135, 95, 3],
    ['elevated systolic, normal diastolic', 125, 60, 1],
    ['stage 1 systolic, normal diastolic', 135, 60, 2],
    ['stage 2 systolic, normal diastolic', 150, 60, 3],
    ['stage 2 systolic, stage 1 diastolic', 150, 85, 3],
  ])('uses the higher stage: %s (%i/%i)', (_case, systolic, diastolic, expected) => {
    expect(scoreBloodPressure({ systolic, diastolic })).toBe(expected);
  });

  it('scores a missing reading as 0', () => {
    expect(scoreBloodPressure(null)).toBe(0);
  });
});

describe('scoreTemperature', () => {
  it.each([
    [99.5, 0],
    [99.55, 0],
    [99.6, 1],
    [100.9, 1],
    [100.95, 1],
    [101.0, 2],
    [null, 0],
  ])('scores %s F as %i', (temperatureF, expected) => {
    expect(scoreTemperature(temperatureF)).toBe(expected);
  });
});

describe('scoreAge', () => {
  it.each([
    [39, 0],
    [40, 1],
    [65, 1],
    [66, 2],
    [null, 0],
  ])('scores age %s as %i', (age, expected) => {
    expect(scoreAge(age)).toBe(expected);
  });
});

describe('scorePatient', () => {
  it('reports each part and their sum', () => {
    const patient = {
      patientId: 'TEST001',
      bloodPressure: { systolic: 150, diastolic: 95 },
      temperatureF: 100,
      age: 70,
    };

    expect(scorePatient(patient)).toEqual({ bloodPressure: 3, temperature: 1, age: 2, total: 6 });
  });

  it('totals 0 when every vital is missing', () => {
    const patient = { patientId: 'TEST001', bloodPressure: null, temperatureF: null, age: null };

    expect(scorePatient(patient)).toEqual({ bloodPressure: 0, temperature: 0, age: 0, total: 0 });
  });
});
