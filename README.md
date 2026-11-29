# Home Catalogue

An offline-capable PWA tracking what the Household has, is running low on, or is out of, and
exporting shopping trips to Google Calendar. Each Item has a State (`enough`, `running low`, `out`)
and a Necessity; the Shopping list shows what to buy, grouped by Shop, and Export creates one
Google Calendar event per Shop. Terms are defined in [`CONTEXT.md`](CONTEXT.md). Data lives on the
[data platform](https://github.com/nadav-alon/data-platform).

Decisions are recorded in [`docs/adr/`](docs/adr/).

## Run

Needs Node 22.18 or later.

```
npm ci
npm run dev
```

To try the app against a local Household with seeded data, run `npm run ux -- --scenario <name>`
(default `owner-with-items`); it needs Java on the PATH and serves
`http://127.0.0.1:5183/home-catalogue/`.

## Test

```
npm test              # unit and component tests
npm run test:rules    # Firestore rules tests, in the emulator (needs Java)
npm run typecheck
```

## Deploy

CI (`.github/workflows/ci.yml`) builds, tests and typechecks every pull request. On `main`, once
every check has passed, it publishes `dist` to GitHub Pages at `/home-catalogue/`. To build locally,
run `npm run build`.
