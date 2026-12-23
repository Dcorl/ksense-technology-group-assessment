# Architecture

How the code is laid out, what is built, and the rules for new code. API facts are in [api-reference.md](api-reference.md). Scoring facts are in [scoring-rules.md](scoring-rules.md).

## Built

| Path | Purpose |
|---|---|
| `README.md` | Human entry point |
| `AGENTS.md` | Entry point for AI tools |
| `package.json` | Scripts and dev dependencies |
| `package-lock.json` | Exact dependency versions |
| `tsconfig.json` | Type-check options. Nothing is compiled to disk |
| `.gitignore` | Keeps secrets, dependencies and local output out of git |
| `docs/` | This documentation |
| `src/config.ts` | Reads and checks `KSENSE_API_KEY` |
| `tests/config.test.ts` | Tests for `src/config.ts` |

## Planned

Planned files do not exist yet. Do not add stubs for them.

| Path | Purpose |
|---|---|
| `src/types.ts` | Data shapes shared between modules |
| `src/retry.ts` | Retries for reads (429, 5xx, network errors) |
| `src/patients-api.ts` | Fetches every page of `GET /patients` |
| `src/response-normalizer.ts` | Maps each observed response format to one shape |
| `src/patient-validation.ts` | Reads blood pressure, temperature and age. Bad values become null |
| `src/risk-scoring.ts` | Pure point rules |
| `src/alert-lists.ts` | Pure rules for the three output lists |
| `src/submission.ts` | One `POST /submit-assessment`, never retried |
| `src/commands/analyze-patients.ts` | Command: fetch, score, write the payload for review |
| `src/commands/submit-assessment.ts` | Command: confirm, then send the reviewed payload |

Planned tests will mirror the `src/` paths under `tests/`. Fixtures will be copied from real API output only.

## Module: config

`loadConfig(env?)` returns `{ apiKey, apiBaseUrl }`. It is the only module that reads environment variables. It trims the key. It throws if the key is missing, blank, or has a whitespace, control or non-ASCII character. Its error messages never include the key. The base URL is fixed in the code.

## Data flow (planned)

```text
fetch and score:
  config -> patients-api (with retry and response-normalizer) -> patient-validation
         -> risk-scoring -> alert-lists -> output/assessment-payload.json

  a person reviews the payload

submit:
  config + output/assessment-payload.json -> confirmation -> one POST
```

Fetching and submitting share only the payload file. Submitting does not fetch data again. This means the sent data is the reviewed data.

## Hard rules (planned code)

1. Scoring, validation and alert-list modules import only types and other pure modules.
2. Submission code never imports the retry module.
3. Submit is never run from another script. It needs a person to type a confirmation in an interactive terminal.
4. Submit writes an attempt record before it sends, and the result after. It refuses a fourth attempt. A timeout or network error counts as a used attempt.
5. Unknown response formats fail loudly. Add support only for a format seen in real output, with a fixture.

## Tooling

- Node runs `.ts` files directly by removing types. No build step and no flag are needed.
- TypeScript (`tsc`) only checks types. Nothing is emitted.
- Dev dependencies: `typescript`, `vitest` and `@types/node`. There are no runtime dependencies. Exact ranges are in [package.json](../package.json).
- Vite is not listed. Vitest needs it as a peer, and npm installs it. The lock file must resolve it to 8.4.5 or a newer 8.x.
- Not used: a bundler, a linter, a formatter, CI and a coverage tool. They add little at this size.
- Planned scripts load `.env` with `--env-file-if-exists=.env`. Variables set in the shell override the file.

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
