# Architecture

How the code is laid out, how data moves through it, and the rules for new code. API facts are in [api-reference.md](api-reference.md). Scoring facts are in [scoring-rules.md](scoring-rules.md).

## Files

| Path | Purpose |
|---|---|
| `README.md` | Human entry point |
| `AGENTS.md` | Entry point for AI tools |
| `package.json` | Scripts and dev dependencies |
| `package-lock.json` | Exact dependency versions |
| `tsconfig.json` | Type-check options. Nothing is compiled to disk |
| `.gitignore` | Keeps secrets, dependencies and local output out of git |
| `docs/` | This documentation |
| `tests/` | Vitest tests, and `tests/fixtures/` |

## Modules

| Path | Purpose |
|---|---|
| `src/config.ts` | Reads and checks `KSENSE_API_KEY`. The only module that reads environment variables |
| `src/types.ts` | Data shapes shared between modules |
| `src/retry.ts` | Retries reads on 429, 5xx, network errors and timeouts |
| `src/response-normalizer.ts` | Accepts the documented reply layout only. Other layouts throw an error that describes the shape, not the values |
| `src/patients-api.ts` | Fetches every page of `GET /patients`, reads unusable or incomplete pages again, combines reads, checks the totals |
| `src/patient-validation.ts` | Parses blood pressure, temperature and age. Invalid values become `null` |
| `src/risk-scoring.ts` | Points for each part, and the total. Pure |
| `src/alert-lists.ts` | Builds the three lists. Pure |
| `src/submission.ts` | One `POST /submit-assessment`. Never retried |
| `src/attempts-log.ts` | Reads and writes `output/submission-attempts.jsonl` |
| `src/commands/analyze-patients.ts` | `npm run analyze`: fetch, score, print, write the payload |
| `src/commands/submit-assessment.ts` | `npm run submit`: check, confirm, send once, log |

Tests mirror the `src/` paths under `tests/`, with a `.test.ts` suffix. They use a mocked API. None of them calls the real API.

## Data flow

```text
analyze:
  config -> patients-api (retry, response-normalizer) -> patient-validation
         -> risk-scoring -> alert-lists
         -> printed table and lists, output/assessment-payload.json

  a person reviews the printed lists and the payload

submit:
  output/assessment-payload.json + config + output/submission-attempts.jsonl
         -> counts shown -> person types SUBMIT -> log attempt -> one POST
         -> log result -> feedback printed
```

Analyze and submit share only the payload file. Submit never fetches patients again, so the sent lists are the lists that were reviewed.

## Hard rules

1. Scoring, validation and alert-list modules import only types and other pure modules. They do no I/O.
2. Submission code never imports the retry module.
3. Submit is never run from another script. It needs a person to type `SUBMIT` in an interactive terminal.
4. Submit writes an attempt record before it sends, and the result after. It refuses a fourth attempt. A timeout or network error counts as a used attempt.
5. Reads never return partial data. A page that never becomes usable stops the run.
6. An unknown response format is read again and then rejected. Add support only for a format seen in real output, with a fixture.

## Why submission never retries

The assessment allows 3 submissions in total. A failed request may still have reached the server and been counted. A retry could then use a second attempt for the same answer. So the program makes one request, records the result, and leaves the next step to a person.

## Fixtures

`tests/fixtures/patients-page-1.json` to `patients-page-3.json` are real replies from the manual Postman reads. Each is trimmed to the patient ID, the three scored fields and the pagination. Nothing else was kept.

`tests/fixtures/expected-alert-lists.json` holds the three lists worked out for those pages by a separate throwaway script. It does not use this code, so it can be compared with the program's output.

## Tooling

- Node runs `.ts` files directly by removing the types. No build step and no flag are needed.
- `tsc` only checks types. Nothing is emitted.
- Dev dependencies: `typescript`, `vitest` and `@types/node`. There are no runtime dependencies. Exact ranges are in [package.json](../package.json).
- The `analyze` and `submit` scripts load `.env` with `--env-file-if-exists=.env`. A missing file is fine. Variables set in the shell override the file.
- Not used: a bundler, a linter, a formatter, CI and a coverage tool. They add little at this size.

## Naming

| Thing | Convention | Example |
|---|---|---|
| Source files | kebab-case, named for the job | `risk-scoring.ts` |
| Command files | kebab-case, verb first, in `src/commands/` | `submit-assessment.ts` |
| Test files | same path as the source, `.test.ts` suffix | `tests/config.test.ts` |
| Functions | camelCase, verb first | `scoreTemperature` |
| Types | PascalCase, no `I` prefix | `ValidatedPatient` |
| Module constants | UPPER_SNAKE_CASE | `API_BASE_URL` |
| Units | in the name when unclear | `temperatureF` |
| API JSON fields | snake_case only where a type copies API JSON | `high_risk_patients` |
| Test names | say what the code does | `rejects a missing API key` |
| npm scripts | one lowercase word | `test` |
| Docs | kebab-case, named for the topic | `scoring-rules.md` |

- Use named exports only.
- Relative imports include the `.ts` extension. Type-only imports use `import type`.
- Do not add `utils`, `helpers` or `common` files, or index (barrel) files.
