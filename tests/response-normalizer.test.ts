import { describe, expect, it } from 'vitest';
import { normalizePatientsPage, UnrecognisedResponseError } from '../src/response-normalizer.ts';

function envelope(data: unknown, pagination: unknown = { hasNext: false, total: 1 }) {
  return { data, pagination };
}

function messageFor(body: unknown): string {
  try {
    normalizePatientsPage(body);
  } catch (error) {
    expect(error).toBeInstanceOf(UnrecognisedResponseError);
    return (error as Error).message;
  }
  throw new Error('expected the body to be rejected');
}

describe('normalizePatientsPage', () => {
  it('maps the documented envelope and passes vital values through unchecked', () => {
    const record = {
      patient_id: 'TEST001',
      name: 'ignored',
      blood_pressure: 'N/A',
      temperature: 'TEMP_ERROR',
      age: null,
    };

    expect(normalizePatientsPage(envelope([record]))).toEqual({
      patients: [
        { patientId: 'TEST001', bloodPressure: 'N/A', temperature: 'TEMP_ERROR', age: null },
      ],
      hasNext: false,
      total: 1,
    });
  });

  it('keeps a record with a missing vital', () => {
    const page = normalizePatientsPage(envelope([{ patient_id: 'TEST001', age: 30 }]));

    expect(page.patients).toEqual([
      { patientId: 'TEST001', bloodPressure: undefined, temperature: undefined, age: 30 },
    ]);
  });

  it.each(['blood_pressure', 'temperature', 'age'])(
    'rejects a page on which no record has %s',
    (field) => {
      const records = ['TEST001', 'TEST002'].map((id) => {
        const record: Record<string, unknown> = {
          patient_id: id,
          blood_pressure: '120/80',
          temperature: 98.6,
          age: 30,
        };
        delete record[field];
        return record;
      });

      expect(messageFor(envelope(records))).toContain(`no record has ${field}`);
    },
  );

  it('keeps a page where a vital is absent from only some records', () => {
    const page = normalizePatientsPage(
      envelope([
        { patient_id: 'TEST001', age: 30 },
        { patient_id: 'TEST002', blood_pressure: null, temperature: 99 },
      ]),
    );

    expect(page.patients).toHaveLength(2);
  });

  it('keeps a page where every value of a vital is null', () => {
    const records = ['TEST001', 'TEST002'].map((id) => ({
      patient_id: id,
      blood_pressure: null,
      temperature: null,
      age: null,
    }));

    expect(normalizePatientsPage(envelope(records)).patients).toHaveLength(2);
  });

  it('describes the pagination object when a pagination field is wrong', () => {
    const message = messageFor(envelope([], { hasNext: 'secret-value', total: 1 }));

    expect(message).toContain('{hasNext: string, total: number}');
    expect(message).not.toContain('secret-value');
  });

  it('describes the record when a record is wrong', () => {
    const message = messageFor(envelope([{ patientId: 'TEST001', age: 91 }]));

    expect(message).toContain('{patientId: string, age: number}');
    expect(message).not.toMatch(/TEST001|91/);
  });

  it.each([
    ['no patient_id', { age: 30 }],
    ['an empty patient_id', { patient_id: '  ' }],
    ['a numeric patient_id', { patient_id: 7 }],
    ['a value that is not an object', 'TEST001'],
  ])('rejects a record with %s', (_case, record) => {
    expect(() => normalizePatientsPage(envelope([record]))).toThrow(UnrecognisedResponseError);
  });

  it.each([
    ['null', null],
    ['a bare array', []],
    ['an arbitrary unrecognised shape', { arbitraryUnrecognisedShape: true }],
    ['data that is not an array', envelope({})],
    ['no pagination', { data: [] }],
    ['a non-boolean hasNext', envelope([], { hasNext: 'false', total: 0 })],
    ['a missing total', envelope([], { hasNext: false })],
    ['a negative total', envelope([], { hasNext: false, total: -1 })],
    ['a fractional total', envelope([], { hasNext: false, total: 1.5 })],
  ])('rejects %s', (_case, body) => {
    expect(() => normalizePatientsPage(body)).toThrow(UnrecognisedResponseError);
  });

  it('describes the shape without any values', () => {
    const message = messageFor({ arbitraryKey: 'secret-value', TEST001: { age: 91 } });

    expect(message).toContain('arbitraryKey: string');
    expect(message).toContain('<hidden>: object');
    expect(message).not.toMatch(/secret-value|TEST001|91/);
  });
});
