# API reference

Facts about the DemoMed Healthcare API. The API is fictional and its patients are simulated. Scoring rules are in [scoring-rules.md](scoring-rules.md). The client code is in [src/patients-api.ts](../src/patients-api.ts) and [src/submission.ts](../src/submission.ts).

## Base URL and authentication

- Base URL: `https://assessment.ksensetech.com/api`
- Every request sends the header `x-api-key`.
- The key is read from the `KSENSE_API_KEY` environment variable. See [setup in the README](../README.md#setup).

## GET /patients

Query parameters:

| Name | Default | Maximum | Meaning |
|---|---|---|---|
| `page` | 1 | none stated | Page number |
| `limit` | 5 | 20 | Patients per page. The program asks for 20 |

About 50 patients exist in total.

Documented response:

- `data[]`: one object per patient, with `patient_id` (for example `DEMO001`), `name`, `age`, `gender`, `blood_pressure` (for example `120/80`), `temperature`, `visit_date`, `diagnosis` and `medications`.
- `pagination`: `page`, `limit`, `total`, `totalPages`, `hasNext` and `hasPrevious`.
- `metadata`: `timestamp`, `version` and `requestId`.

Pages are requested one at a time, following `hasNext`.

## Reading a page

A reply is read again when:

- the body is not JSON, or does not have the documented layout;
- a record lacks `blood_pressure`, `temperature` or `age`.

Each page is read up to 5 times, stopping as soon as nothing is absent. Reads are combined by patient ID: an absent field is filled from a later read that has it. A value that is present is never replaced, even a bad one such as `null`. A read with a different set of patient IDs is not used.

A field counts as missing only if it is absent in every usable read, and at least 3 usable reads confirm it. The patient is then flagged in the data quality list. With fewer than 3, the run stops with an error, because the absence is not confirmed.

If a page never becomes usable, the run stops with an error. Partial data is never written. No page is skipped.

Other faults are handled by retries, described under [Documented faults](#documented-faults).

## POST /submit-assessment

- Body: JSON with three required fields, each an array of strings: `high_risk_patients`, `fever_patients` and `data_quality_issues`.
- Attempts: only 3 are allowed in total, for the whole assessment.
- Each attempt returns a score and feedback.
- The request is sent once. It is never retried. See [architecture.md](architecture.md#hard-rules).

## Documented faults

| Fault | Documented behaviour | What the program does |
|---|---|---|
| 429 | Returned when requests are sent too fast | Retried, up to 5 attempts in total, with a growing delay. `Retry-After` is used when given |
| 500 to 599 | Returned about 8% of the time | Retried in the same way |
| Network error or timeout | Not documented | Retried for reads. Counts as a used attempt for submission |
| Odd data | Responses sometimes come in a different format, or with missing fields | See [Reading a page](#reading-a-page) |

Any other error status, such as 401, is not retried. The run stops with the status code.

## Observed behaviour

Manual reads in Postman, on 2026-12-23, with `limit` 20:

- 3 pages, 47 patients in total, as stated by the API.
- IDs run from DEMO001 to DEMO048. DEMO011 is not in the list.
- All 3 replies used the documented layout.
- The alternative format has not been seen. An unrecognised format is read again and then rejected, as described in [Reading a page](#reading-a-page).
- Bad values seen:
  - blood pressure: `INVALID_BP_FORMAT`, `N/A`, `150/`, `/95`, and the field absent;
  - temperature: `TEMP_ERROR`;
  - age: `null` and `fifty-three`.
- Temperatures are JSON numbers, some of them whole (for example `99`). No numeric strings and no temperatures between bands were seen.

## Decisions

These answer the questions that were open before the data was read.

- **A record with no usable `patient_id`** (missing, not text, or blank) makes the reply unrecognised. The page is read again. If it never becomes usable, the run stops. A patient is never skipped, because there is no safe way to report it.
- **Duplicate patient IDs** across the pages stop the run. The API's stated total must also match the number of unique IDs. A mismatch means a page was lost or repeated.
- **A 200 response with an unusable body** is read again, as described in [Reading a page](#reading-a-page). The reason is that these faults were described as occasional.
