# API reference

Facts about the DemoMed Healthcare API, as documented. The API is fictional and its patients are simulated. No code calls the API yet. Scoring rules are in [scoring-rules.md](scoring-rules.md).

## Base URL and authentication

- Base URL: `https://assessment.ksensetech.com/api`
- Every request needs the header `x-api-key`.
- The key is read from the `KSENSE_API_KEY` environment variable. See [setup in the README](../README.md#setup).

## GET /patients (planned use)

Status: documented. Not called by any code yet.

Query parameters:

| Name | Default | Maximum | Meaning |
|---|---|---|---|
| `page` | 1 | none stated | Page number |
| `limit` | 5 | 20 | Patients per page |

About 50 patients exist in total.

Documented response:

- `data[]`: one object per patient, with `patient_id` (for example `DEMO001`), `name`, `age`, `gender`, `blood_pressure` (for example `120/80`), `temperature`, `visit_date`, `diagnosis` and `medications`.
- `pagination`: `page`, `limit`, `total`, `totalPages`, `hasNext` and `hasPrevious`.
- `metadata`: `timestamp`, `version` and `requestId`.

## POST /submit-assessment (planned use)

Status: documented. Not built. No code sends this request yet.

- Body: JSON with three required fields, each an array of strings: `high_risk_patients`, `fever_patients` and `data_quality_issues`.
- Attempts: only 3 are allowed. Each attempt returns a score and feedback.
- Submission must be a separate, deliberate action. It must never be retried automatically.

## Documented faults

| Fault | Documented behaviour |
|---|---|
| 429 | Returned when requests are sent too fast |
| 500 or 503 | Returned about 8% of the time |
| Odd data | Responses sometimes come in a different format, or with missing fields |

## Observed behaviour

No raw responses have been examined yet. The alternative response formats are not known. They will be recorded here after the raw data is examined. Until then, do not guess at them.

## Open questions (undecided)

- What happens with a record that has no patient ID?
- What happens with duplicate patient IDs?
- What happens with a 200 response that has an unusable body: fail, or fetch again?
