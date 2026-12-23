# Ksense Technology Group assessment: patient risk scoring

**Author:** Destiny Corley

Take-home assessment. The program reads patient records from the DemoMed Healthcare API, scores each patient, builds three alert lists and can submit them. The API is fictional and all patients are simulated. The code is TypeScript, run on Node.js, with Vitest for tests.

**Result:** 100 out of 100 on the first submission. See [How I verified this](#how-i-verified-this).

## Requirements

- Node.js 24.10 or newer in the 24 line, or 26 or newer. The `engines` field in [package.json](package.json) sets this.
- npm. It comes with Node.js.

## Setup

1. Clone the repository and open its folder.
2. Install the exact dependencies from the lock file:

   ```text
   npm ci
   ```

3. Check the code. This needs no API key:

   ```text
   npm run check
   ```

4. Needed for `npm run analyze` and `npm run submit`, not for the tests. Create a file named `.env` in the project root. Put this line in it, and replace `your-key-here` with your own assessment key:

   ```text
   KSENSE_API_KEY=your-key-here
   ```

   The `.env` file is git-ignored. Never commit it, and never paste the key into code, docs or chat. A key set in the shell also works, and it overrides the file.

How the file is loaded is described in [docs/architecture.md](docs/architecture.md#tooling).

## Commands

| Command | What it does |
|---|---|
| `npm ci` | Installs the exact dependency versions from `package-lock.json` |
| `npm run typecheck` | Checks types with TypeScript. Writes no files |
| `npm test` | Runs the Vitest tests once. Uses a mocked API |
| `npm run check` | Runs the type check, then the tests |
| `npm run analyze` | Reads all patients from the real API, scores them and writes the lists for review. Submits nothing |
| `npm run submit` | Sends the reviewed lists to the API, once, after you type `SUBMIT` |

## Analyze

Run:

```text
npm run analyze
```

It reads every page of patients, scores each patient and builds the three lists. It needs the key from `.env`.

It prints:

- A warning for each unusable reply, and for each field accepted as missing. A normal run prints one for DEMO036, which has no blood pressure. Its page is read 5 times to confirm that, which adds a few seconds.
- A table with one row per patient: each value as received, its points, the total, and whether the patient is in each list.
- Each list with its count and its patient IDs.
- The path of the saved file, and the words "Nothing has been submitted."

It writes `output/assessment-payload.json`, which holds the three lists. The old file is deleted at the start of each run, so a failed run cannot leave an old file that looks new.

If the run fails, it prints `Analysis failed:` with a short reason and exits with code 1. A page that never becomes usable stops the run. The reading rules are in [docs/api-reference.md](docs/api-reference.md#reading-a-page). The scoring rules are in [docs/scoring-rules.md](docs/scoring-rules.md).

## Submit

Run:

```text
npm run submit
```

This sends the reviewed payload to the API. Run it only in an interactive terminal, and only after you have reviewed the lists from `npm run analyze`. Before it sends anything, it:

- reads `output/assessment-payload.json` and shows the count in each list;
- shows how many of the 3 attempts this folder has used;
- warns if the exact same lists were already sent;
- waits for you to type `SUBMIT`.

It also refuses to run without a terminal, and it refuses a fourth attempt. It sends one request and never retries. It records the attempt in `output/submission-attempts.jsonl` before sending, and the result after. A timeout or network error still counts as an attempt. If the request fails or is not confirmed, it says so. Check the result before you run it again.

Important:

- Only 3 submissions exist in total, for the whole assessment.
- The log counts only submissions made from this folder. It does not see submissions made elsewhere, such as in Postman. Count those yourself.
- Do not delete `output/submission-attempts.jsonl`. If it is damaged, submit refuses to run until you have checked it by hand.

## Documents

- [docs/architecture.md](docs/architecture.md): modules, data flow, hard rules, fixtures
- [docs/api-reference.md](docs/api-reference.md): API endpoints, reading rules, documented faults, observed behaviour
- [docs/scoring-rules.md](docs/scoring-rules.md): point tables, invalid values, alert lists, decisions not in the brief
- [AGENTS.md](AGENTS.md): short entry point for AI tools

## How I verified this

### What I checked by hand

- **The raw data.** I fetched pages 1, 2 and 3 in Postman before the scoring code was written. DEMO011 is missing, so there are 47 patients although the IDs go up to DEMO048. I also saw the kinds of bad data the assignment warned about, and DEMO036 has no `blood_pressure` key.
- **Scores.** I worked out five patients by hand, and all five match the program:

  | Patient | BP | Temperature | Age | Total |
  |---|---|---|---|---|
  | DEMO007 | 3 | 0 (`TEMP_ERROR`) | 1 | 4 |
  | DEMO021 | 2 | 2 | 0 | 4 |
  | DEMO035 | 3 | 0 | 0 (`null`) | 3 |
  | DEMO038 | 0 | 2 | 1 | 3 |
  | DEMO045 | 3 | 0 | 2 | 5 |

- **The code.** I read these files, checked them against the assignment, and added comments to six of them as I went:

  | File | What I checked | My comments |
  |---|---|---|
  | `src/risk-scoring.ts` | Blood pressure, temperature and age points | Yes |
  | `src/alert-lists.ts` | The rules for the three lists | Yes |
  | `src/patient-validation.ts` | Missing and bad values become `null` | No |
  | `src/retry.ts` | Which errors are retried, and how | Yes |
  | `src/response-normalizer.ts` | The reply has the expected layout | Yes |
  | `src/patients-api.ts` | Every page is fetched and no patient is missing | Yes |
  | `src/submission.ts` | The lists are sent in the required format | Yes |
  | `src/commands/submit-assessment.ts` | Nothing is sent without confirmation | No |

- **The real run.** `npm run analyze` fetched all 47 patients from the real API: 20 high risk, 9 fever and 8 data quality issues. It read DEMO036's page five times, and the key was missing every time.
- **The submit prompt.** I ran `npm run submit` and typed `no`. It sent nothing and used no attempt.
- **The real submission.** The first attempt scored 100 out of 100: 20 of 20 high risk, 9 of 9 fever and 8 of 8 data quality issues.

### Edge cases I tried on purpose

| What I tried | Result |
|---|---|
| Page 4, after the last page | An empty `data` list, with `total` 47 and `hasNext` false |
| A `limit` above the maximum of 20 | 400, "limit must be between 1-20" |
| No API key | 401, "Missing API key" |
| A 503 error, which came up on pages 1 and 4 | Sending the request again worked |
| Split blood pressures, 125/95 and 150/70 | Both scored 3, the higher stage |
| Bad values: `150/`, `TEMP_ERROR` and `fifty-three` | All three rejected |

### Automated checks

- The tests cover every scoring boundary, split BP readings, all invalid values in the assignment, pagination, 429/5xx/network retries, and the submit safeguards, all with a mocked API.
- A separate throwaway script scored the Postman data, giving the expected lists in `tests/fixtures/expected-alert-lists.json`. The real run matches them exactly.
- Eight deliberate bugs, such as changing `>= 140` to `> 140` or removing the 429 retry, were each caught by the tests.
- `npm run analyze` was also run against a fake API that fails often and drops fields at random. This showed that the first fix for the bug described under [AI usage](#ai-usage) was not enough.

### What I would test next with more time

- The different data format the assignment mentions, since I never saw it come up.
- Many more runs against the real API, to make sure the program handles errors and gives the same lists every time.
- Linux and macOS. Everything so far ran on Windows.

## AI usage

I used Claude Code (Anthropic) to plan the project and to write and review the code, tests and docs. I looked at the data myself in Postman, made the main decisions, and went through the code with Claude so I understood it. Claude also helped me word my code comments.

**What the AI got wrong:** the first version counted a field missing from a single reply as bad patient data, although the API sometimes leaves fields out. That could have put a patient on the wrong list without an error.

**How it was noticed:** I didn't find this one myself. A separate AI review caught it. The first fix was still wrong: a run against a fake API gave wrong lists in 1 of 6 runs. The program now reads the page again and combines the replies. It accepts a field as missing only when every usable reply lacks it and at least 3 replies agree.
