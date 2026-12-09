# home-catalogue

Offline PWA tracking what the household has, is running low on, or is out of, with per-shop Calendar export

Instructions for agents working in this repo. The files below are the conventions this repo is written to; read the one that covers what you are about to do.

## Coding standards

The rules every project shares, among them comments that outlive the review (`TODO[#n]`, never ticket narration): see `docs/agents/coding-standards.md`. This project's own, among them branded primitives over bare ones: see `docs/project-standards.md`.

## Issue tracker

Where this repo's issues live and how to drive them. See `docs/agents/issue-tracker.md`.

## Ticket scope

One seam per ticket: acceptance criteria describe behaviors of one seam, never a list of them. See `docs/agents/ticket-scope.md`.

## Triage labels

The five canonical triage roles, used verbatim as label strings. See `docs/agents/triage-labels.md`.

## Domain docs

Single-context: `CONTEXT.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Apply review

Commenting `/apply-review` on a draft pull request opens a ticket asking an agent to work every open review thread on it. See `.github/workflows/apply-review.yml`.

## Rebase

Commenting `/rebase` on a draft pull request opens a ticket asking an agent to rebase it, and labels the pull request `needs-rebase`. See `.github/workflows/rebase.yml`.

## Checks before finishing

A fresh clone has no `node_modules`: run `npm ci` before any check. Then run the `run:` steps of CI in order, on the Node in `package.json` `engines` (`>=22.18`) for all of them, plus Java on the PATH as CI's `setup-java` names it (Java 21) for `test:rules`, which starts the Firestore emulator. At the time of writing those steps are `npm run build`, `npm test`, `npm run test:rules`, `npm run typecheck`; if they differ, `ci.yml` wins. See `.github/workflows/ci.yml`.

## UX mode

`npm run ux -- --scenario <name>` starts the local Household from `data-platform/local` with the scenario seeded (default `owner-with-items`; an unknown name fails with the known list), then serves the app in the `ux` Vite mode and prints the URL once ready. The app takes port **5183** (`UX_PORT` in `scripts/uxArgs.ts`) when it is free, otherwise a free port of the run's own (set `UX_APP_PORT` to choose one); read the URL from the `ux ready:` line, which is `http://127.0.0.1:5183/home-catalogue/` when uncontended. The emulators use Auth `9099` and Firestore `8090` when those are free, otherwise free ports of the run's own, so it can run beside another app's session (set `DATA_PLATFORM_AUTH_PORT`, `DATA_PLATFORM_FIRESTORE_PORT` and `DATA_PLATFORM_HUB_PORT` to choose them; the run prints the ones it took). Java must be on the PATH. Turboable: a run beside another checkout's session takes its own ports.
