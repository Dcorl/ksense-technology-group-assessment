# Scoring rules

Total score is blood pressure plus temperature plus age. The rules below come from the assessment brief. Where the brief is silent, the decisions at the end apply. API facts are in [api-reference.md](api-reference.md). The code is in [src/risk-scoring.ts](../src/risk-scoring.ts), [src/patient-validation.ts](../src/patient-validation.ts) and [src/alert-lists.ts](../src/alert-lists.ts).

| Part | Points |
|---|---|
| Blood pressure | 0 to 3 |
| Temperature | 0 to 2 |
| Age | 0 to 2 |

## Blood pressure

Format is `systolic/diastolic`, for example `120/80`. If the systolic and diastolic values fall in different stages, use the higher stage.

| Stage | Rule | Points |
|---|---|---|
| Normal | systolic < 120 AND diastolic < 80 | 0 |
| Elevated | systolic 120-129 AND diastolic < 80 | 1 |
| Stage 1 | systolic 130-139 OR diastolic 80-89 | 2 |
| Stage 2 | systolic >= 140 OR diastolic >= 90 | 3 |

## Temperature (F)

| Value | Points |
|---|---|
| <= 99.5 | 0 |
| 99.6 to 100.9 | 1 |
| >= 101.0 | 2 |

## Age

| Value | Points |
|---|---|
| < 40 | 0 |
| 40 to 65, inclusive | 1 |
| > 65 | 2 |

## Invalid or missing values

An invalid or missing value scores 0 for its part. The patient is also flagged in the data quality list. The brief lists these examples:

| Field | Examples from the brief |
|---|---|
| Blood pressure | `150/`, `/90`, `INVALID`, `N/A`, null, undefined, empty |
| Temperature | `TEMP_ERROR`, `invalid`, null, undefined, empty |
| Age | null, undefined, empty, `fifty-three`, `unknown` |

## Alert lists

A patient can be in more than one list.

| List | Rule |
|---|---|
| High risk | total >= 4 |
| Fever | temperature >= 99.6 |
| Data quality | blood pressure, temperature or age is missing or invalid |

## Decisions the brief does not cover

The brief does not cover the cases below. These decisions were made for the build.

- **Numeric strings are valid.** Age `"45"` and temperature `"99.6"` score as numbers. The brief only calls non-numeric text invalid. Spaces around a value are ignored. The rest must be a plain decimal, so `45abc`, `1e2`, `0x2D` and empty text are invalid.
- **Other types are invalid.** Infinite or not-a-number values, booleans, objects and arrays are invalid. None of them is a reading.
- **Negative values are invalid** for all three fields. **A temperature of 0 is invalid**, and so is a blood pressure part of 0. **Age 0 is valid.** The brief gives no other limits, so none are added.
- **Blood pressure must be two whole numbers with one slash.** Spaces around the parts are allowed. If either part is bad, the whole reading is invalid. A half-valid reading such as `150/` cannot be split safely.
- **A temperature between two bands takes the lower band.** For example, 99.55 scores 0 and is not a fever. 100.95 scores 1. The fever rule is 99.6 or more, so the lower band keeps the two rules consistent.
- **Lists keep the order of the API.** This makes each list easy to check against the raw data.
