# AGENTS.md: how to work on Caprebate

Read this before you change anything. It is written for Codex and for any other coding agent; Claude Code works to the
same rules. Lakhbir Dhillon owns the project and decides anything this file does not settle.

## What this repository is

Caprebate finds capital allowances on commercial property (healthcare first) and runs the claim from first enquiry to
the approved surveyor pack and the invoice. The working application is `Caprebate/09-app/`:

| Folder | What it is |
|---|---|
| `Caprebate/09-app/backend/` | The back end, the CRM and both applications in one Node process (`@caprebate/backend`). Start with its `README.md`. |
| `Caprebate/09-app/engine/` | The estimate engine and the only source of the claim calculator. Read `engine/README.md` before touching `engine/src/calculator/`. |
| `Caprebate/09-app/docs/` | The Developer Spec, `ARCHITECTURE.md`, the admin and user guide, `LIVE-RUNBOOK.md`, `GO-LIVE-CHECKLIST.md`. |
| `Caprebate/00-START-HERE/hub/` | The plan and the records: `ACTION-PLAN.md`, `PHASE-HISTORY.md`, `CLAIM.md` (the lock), `TRACKER.csv`. |
| `Caprebate/00-` to `08-` | Business documents. Never rename or restructure these folders: their names are written as literal paths in many places. |

The repository sits in Lakhbir's OneDrive. Files you write sync to his other machines.

## How work is done: phases

All engineering work runs as numbered phases (for example "Phase 164c"). Lakhbir gives you a phase as one block of
text, taken from the run sheet. Do that phase and nothing else.

1. **Claim the lock first.** Read `Caprebate/00-START-HERE/hub/CLAIM.md`. If a phase is already written there, **stop
   and ask Lakhbir**: another agent (Claude or Codex) is running one, or one died without clearing it. Otherwise write
   your phase, the machine and the time, then commit and push. Clear it back to `(none)` when the phase ends.
2. **One branch per phase, cut from `main`.** Name it `codex/<short-name>`. Never stack one phase's branch on another's:
   a PR whose base is not `main` never reaches the test website.
3. **Never push to `main` and never touch the `live` branch.** Every change reaches `main` through a pull request that
   Lakhbir merges. The live website is released only by the "Release to the live website" workflow, run by a person.
4. **At the end of a phase**, as the phase's own text says: write its record in `hub/PHASE-HISTORY.md`, update
   `hub/TRACKER.csv` only with `node 03-app/caprebate-tracker.cjs`, remove the phase's block from `hub/ACTION-PLAN.md`,
   and clear the claim. The run sheet and the monday.com board (board 18422317809) are updated as well; if you cannot
   reach monday.com, say so in your final report and Lakhbir will have them updated. Never write client data, keys or
   passwords to the board.
5. Anything you leave unfinished or find in passing becomes a written follow-up (a new phase or a question for
   Lakhbir), never a silent gap.

## Checks: run them, never quote old numbers

From `Caprebate/09-app/backend/` (Node 24 or later):

```bash
npm ci
npm run check
```

`npm run check` runs the dependency audit, the SQL, path, boundary, copies and no-backups lints, the type check and the
full test suite. It must pass before you open a PR. If a test already fails on `main`, show that it fails the same way
without your change, and say so in the PR.

From `Caprebate/`, after any change to the engine or the calculator:

```bash
node 03-app/caprebate-regression.cjs
node 03-app/caprebate-regression.cjs --package
node 09-app/engine/tools/verify-page.cjs
```

The two regression totals must match each other. Every figure you write anywhere (test counts, totals) comes from a run
you did in this phase, never from an earlier document.

## Running a claim (the local demo)

```bash
cd Caprebate/09-app/backend
npm run start:demo
```

This opens a seeded, in-memory copy at `http://localhost:8105`, with invented businesses, people and staff logins (all
ending `@example.invalid`). Use it to run a claim from enquiry to pack and to look at every screen you change.
`tools/demo-sign-in.ts` signs a script in, including the second sign-in step, on the demo's invented logins only.

- **Never sign in to the test or live website with Lakhbir's account**, and never try to get round the second sign-in
  step. Claims on the test website are run by Lakhbir.
- Steps that call outside services (Claude, Companies House, EPC and others) need keys from a local secrets file that
  is never committed (the names are in `backend/secrets.example.env`). Never print, copy, commit or send a key anywhere.
- The two gates in the engine (free register lookups, paid lookups) are shut on purpose. Never open them to make a screen
  work.

## Rules for the code

- **Modules talk through their front door.** Another area reaches a module only through its `index.ts`; only a module's
  `data.ts` runs SQL on the tables it owns; areas depend one way only (`architecture/modules.json`). `npm run
  lint:boundaries` enforces this.
- **Migrations are never edited once applied.** Add a new numbered one.
- **Tax rules are versioned data.** To change a rule in `src/<area>/logic/rules.ts`: change it, raise its `version`, give
  the date it takes effect and the reason, run `node tools/rules-record.ts`, and commit the lock with it.
- **The calculator is changed in `engine/src/calculator/` only**, then `npm run page` in `engine/` writes it into the
  page. Never edit the calculator inside `Caprebate site.html`.
- **No `.bak` copies under `Caprebate/09-app/`.** Commits are the backup. (Documents outside `09-app` keep their
  `.bak-phaseNN` habit.)
- Every change comes with tests, in the `test/` folder that matches its `src/` folder.
- Rates in a survey pack are drafted from BCIS where BCIS has them. Anything else is labelled ESTIMATE with its evidence,
  and the surveyor accepts or overrides it. Never present an invented figure as BCIS.

## Rules for anything a person reads

These apply to every screen, email, letter, PDF and report a client, introducer or staff member sees:

- **No em dashes** ("—"). Use a comma, a colon or a full stop.
- **No internal codes or ids** (phase numbers, rule ids, test names, database ids). Write it in plain English.
- Plain UK English and UK spelling.
- **No real client data** in tests, fixtures, the demo, commits or PR text. Everything invented ends `@example.invalid`.

## Commits and pull requests

- Commit message: first line `Phase <number>: <what changed, in plain words>`. Then a short body: what changed and why,
  file by file where it helps, and the checks you ran with their real results.
- The PR targets `main` and says what was checked and what was not (for example "not looked at on a phone screen").
- Do not merge your own PR. Lakhbir merges; a merge to `main` deploys the test website.

## Working alongside Claude Code

Claude Code also works in this repository. The claim lock in `hub/CLAIM.md` is how you avoid each other: one phase at a
time, each on its own branch. If you find a branch, a claim or uncommitted files that are not yours, leave them alone and
tell Lakhbir.
