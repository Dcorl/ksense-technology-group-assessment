# Ksense Technology Group assessment: patient risk scoring

Take-home assessment. The code will read patient records from the DemoMed Healthcare API, score each patient, and build three alert lists. The API is fictional and all patients are simulated.

## Status

Only step 1 is built: tooling, the API key loader and these docs. Everything else is planned and not built.

| Area | Status |
|---|---|
| Tooling (TypeScript, Vitest, npm scripts) | Built |
| API key loader (`src/config.ts`) | Built |
| Fetching patients from the API | Planned |
| Risk scoring | Planned |
| Alert lists | Planned |
| Submission | Planned |

Details per file are in [docs/architecture.md](docs/architecture.md).

## Requirements

- Node.js 24.10 or newer in the 24 line, or 26 or newer. The `engines` field in [package.json](package.json) sets this.
- npm. It comes with Node.js.

## Setup

1. Clone the repository and open its folder.
2. Install the exact dependencies from the lock file:

   ```text
   npm ci
   ```

3. Check that it works. This does not need an API key:

   ```text
   npm run check
   ```

4. Only needed for the planned API commands: create a file named `.env` in the project root. Put this line in it, and replace `your-key-here` with your own assessment key:

   ```text
   KSENSE_API_KEY=your-key-here
   ```

   The `.env` file is git-ignored. Never commit it, and never paste the key into code, docs or chat.

How `.env` will be loaded is described in [docs/architecture.md](docs/architecture.md#tooling).

## Commands

| Command | What it does |
|---|---|
| `npm ci` | Installs the exact dependency versions from `package-lock.json` |
| `npm run typecheck` | Checks types with TypeScript. Writes no files |
| `npm test` | Runs the Vitest tests once |
| `npm run check` | Runs the type check, then the tests |

The fetch, scoring and submit commands are planned. They are not built and cannot be run yet.

## Documents

- [docs/architecture.md](docs/architecture.md): modules, built and planned status, data flow, naming rules
- [docs/api-reference.md](docs/api-reference.md): API endpoints, authentication, documented faults
- [docs/scoring-rules.md](docs/scoring-rules.md): point tables, invalid values, alert lists, open questions
- [AGENTS.md](AGENTS.md): short entry point for AI tools

## How I verified this

Checks run on Windows 11 with Node.js 24.11.0 and npm 11.6.1:

- Clean install with `npm ci`.
- `npm run check`: types clean, 9 tests passed.
- `npm audit`: 0 vulnerabilities.
- A deliberate type error made the type check fail. The error was then reverted.
- Node loaded `src/config.ts` directly, with no build step.

Edge cases tried on the API key loader: missing, empty and whitespace-only keys, an embedded space or newline, and a non-ASCII character. The error for a malformed key does not reveal the key.

Not verified yet:

- All planned work. There is no fetching, scoring, alert list or submission code.
- Running on Linux or macOS.
- Any live API response. No raw responses have been examined yet.

To test next: every scoring boundary, blood pressure readings with split stages, invalid values, pagination, and retries after 429 and 5xx errors.

## AI usage

Claude Code agents were used for:

- repository structure and file naming
- tooling and dependency setup
- the config module and its test
- the documentation in this repository

To be added before final submission: one example of AI output that was wrong or was changed, and how it was caught.
