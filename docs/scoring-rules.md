# Scoring rules

Status: planned. The scoring code is not built. Total score is blood pressure plus temperature plus age. API details are in [api-reference.md](api-reference.md).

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

An invalid or missing value scores 0. It is also flagged in the data quality list. The values below are the documented examples, not a complete list.

| Field | Documented examples |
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
| Data quality | blood pressure, temperature or age is missing or malformed |

## Open questions (undecided)

- Temperatures that fall between bands, such as 99.55 or 100.95.
- Numeric strings, such as age `"45"` or temperature `"99.6"`: valid or malformed?
- Which alternative API response formats occur. See [API reference](api-reference.md#observed-behaviour).
