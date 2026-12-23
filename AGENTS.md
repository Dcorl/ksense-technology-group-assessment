# AGENTS.md

Take-home assessment repo for patient risk scoring with simulated data. Status: all code is built. The results were submitted once and scored 100 out of 100, so no further submission is needed.

## Commands

- `npm ci`: install exact dependencies. Run first.
- `npm run check`: type check, then tests. Run after every change. Needs no API key.
- `npm test`: tests only. Uses a mocked API.
- `npm run typecheck`: type check only.
- `npm run analyze`: calls the real API and writes `output/assessment-payload.json`. Needs `KSENSE_API_KEY`. Run only when the user asks.
- `npm run submit`: never run unless the user explicitly asks. It sends a real submission, uses one of 3 attempts, and needs a person to type `SUBMIT` in a terminal.

Needs Node 24.10 or newer in the 24 line, or 26 or newer. See `engines` in `package.json`.

## Where to look

- [README.md](README.md): human overview, setup, commands, verification, AI usage
- [docs/architecture.md](docs/architecture.md): modules, data flow, hard rules, fixtures
- [docs/api-reference.md](docs/api-reference.md): API endpoints, reading rules, documented faults, observed behaviour
- [docs/scoring-rules.md](docs/scoring-rules.md): point tables, invalid values, alert lists, decisions

## Rules

- Never run `npm run submit` unless the user explicitly asks. Never retry a submission.
- Never print, log or commit the API key. Never open `.env`.
- Never delete `output/submission-attempts.jsonl` or other data.
- Keep scoring pure: no I/O, network, environment or clock.
- Do not invent API response formats. Use only observed data.
- Do not add stubs, TODO files or empty modules.
- Do not add dependencies that are not needed. No global installs, and no `npx` of packages not in the project.
- Never run `npm audit fix --force`.
