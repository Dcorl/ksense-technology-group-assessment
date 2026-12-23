# AGENTS.md

Take-home assessment repo for patient risk scoring with simulated data. Status: step 1 only (tooling and the API key loader). Fetching, scoring and submission are planned, not built.

## Commands

- `npm ci`: install exact dependencies. Run first.
- `npm run check`: type check, then tests. Run after every change.
- `npm test`: tests only.
- `npm run typecheck`: type check only.

Needs Node 24.10 or newer in the 24 line, or 26 or newer. See `engines` in `package.json`.

## Where to look

- [README.md](README.md): human overview, setup, verification, AI usage
- [docs/architecture.md](docs/architecture.md): modules, built or planned status, naming, hard rules
- [docs/api-reference.md](docs/api-reference.md): API endpoints, authentication, documented faults
- [docs/scoring-rules.md](docs/scoring-rules.md): point tables, invalid values, alert lists, open questions

## Rules

- Never submit unless the user explicitly asks.
- Never add retries to submission.
- Never print, log or commit the API key. Never open `.env`.
- Keep scoring pure: no I/O, network, environment or clock.
- Do not invent API response formats. Use only observed data.
- Do not add stubs, TODO files or empty planned modules.
- Do not add dependencies that are not needed. No global installs, and no `npx` of packages not in the project.
- Never run `npm audit fix --force`.
