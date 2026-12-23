/** One record after its envelope is normalised. Clinical values are still untrusted. */
export interface RawPatient {
  patientId: string;
  bloodPressure: unknown;
  temperature: unknown;
  age: unknown;
}

export interface PatientsPage {
  patients: RawPatient[];
  hasNext: boolean;
  /** Number of patients across all pages, as stated by the API. */
  total: number;
}

export interface BloodPressure {
  systolic: number;
  diastolic: number;
}

/** null means missing or malformed: it scores 0 and is flagged as a data quality issue. */
export interface ValidatedPatient {
  patientId: string;
  bloodPressure: BloodPressure | null;
  temperatureF: number | null;
  age: number | null;
}

export interface RiskScore {
  bloodPressure: number;
  temperature: number;
  age: number;
  total: number;
}

/** Mirrors the POST /submit-assessment body. */
export interface AssessmentPayload {
  high_risk_patients: string[];
  fever_patients: string[];
  data_quality_issues: string[];
}
