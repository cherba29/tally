# tally

[![CI/CD](https://github.com/cherba29/tally/actions/workflows/ci.yml/badge.svg)](https://github.com/cherba29/tally/actions/workflows/ci.yml)

Personal financial ledger based on simple text (yaml) files.

There are many other similar tools (see https://plaintextaccounting.org/).
While other tools primary focus is reporting and tracking,
this tool is more about month-to-month accounting and tracking obligations like making sure
all the bills are paid, with projections for cashflow for next few months.

It consists of backend micro-service with web-ui interface.

## Setup

### Initial

```bash
sudo apt install npm
sudo npm install -g pnpm
```

```bash
cd tally
(cd client && pnpm install)
```

> By default, `./tally.sh` loads the bundled [`sample-data`](sample-data/README.md) ledger so you can try Tally immediately. Pass your own data directory via `--data /path/to/data` (or positional argument / `TALLY_FILES` env var).

Test the client and generate a code coverage report:

```bash
cd client && pnpm test
```

Running `pnpm test` executes the frontend test suite in headless Chromium via `@web/test-runner` with built-in V8 code coverage enabled (configured in [`client/web-test-runner.config.mjs`](client/web-test-runner.config.mjs)):

- Prints a coverage summary (statements, branches, functions, lines) directly to the terminal and enforces minimum thresholds (60% statements/functions/lines, 30% branches).
- Writes the interactive HTML report to `client/coverage/lcov-report/index.html` and raw LCOV data to `client/coverage/lcov.info`.

Open the HTML report in your browser:

```bash
xdg-open client/coverage/lcov-report/index.html   # Linux
# or: open client/coverage/lcov-report/index.html # macOS
```

## Run

All build, server, and CLI workflows are unified under [`tally.sh`](tally.sh) (run `./tally.sh` with no arguments for full usage).

### Development mode (auto-reload UI & backend)

Starts Ktor with autoreload (`:8080`), continuous Kotlin compilation, and the Vite dev server (`:5173`, proxying `/graphql`, `/subscriptions`, `/graphiql`, and `/sdl` to Ktor) with automatic browser reload whenever the UI changes:

```bash
./tally.sh server --dev
# or with your own YAML data directory:
./tally.sh server --dev /path/to/data
./tally.sh server --dev --data /path/to/data
# or run only the Kotlin/Ktor backend via Gradle:
./tally.sh server --backend-only --data /path/to/data
```

Open http://localhost:5173 (defaults to `./sample-data`; also supports `TALLY_FILES=/path/to/data ./tally.sh server --dev`).

### Production mode (single fat JAR with embedded UI)

Build the frontend with Vite and package frontend + backend into a single executable JAR (`server/kt/build/libs/tally-all.jar`):

```bash
./tally.sh build
```

Run the packaged server (builds automatically if the JAR doesn't exist; pass `--build` to force a rebuild):

```bash
./tally.sh server
# or with your own YAML data directory:
./tally.sh server /path/to/data
./tally.sh server --build --data /path/to/data
# or directly:
TALLY_FILES=./sample-data java -jar server/kt/build/libs/tally-all.jar
```

Access the app at http://localhost:8080, GraphiQL at http://localhost:8080/graphiql, and SDL at http://localhost:8080/sdl.

## Sample Data

See [`sample-data/README.md`](sample-data/README.md) for a walkthrough of the bundled 5-month double-entry example ledger (checking, credit card, payroll, and expenses) and screenshots of the UI.

### Golden Screenshot Tests

The screenshots in [`sample-data/screenshot.png`](sample-data/screenshot.png) and [`sample-data/screenshot-statement.png`](sample-data/screenshot-statement.png) are verified by a golden screenshot test (also run in CI) that launches Tally against `sample-data` with a frozen clock in headless Chromium and compares the rendered PNGs pixel-by-pixel against the committed files.

Run the golden screenshot test locally:

```bash
./tally.sh screenshots
# or from client/ (requires tally-all.jar to be built):
cd client && pnpm test:screenshots
```

If a visual change is intentional and the golden test fails, inspect the diff images written to `client/test-results/golden-screenshots/` and update the committed screenshots with:

```bash
./tally.sh screenshots --update
# pass --build as well if you also changed backend Kotlin code:
./tally.sh screenshots --build --update
# or from client/:
cd client && pnpm update:screenshots
```

## CLI

The CLI commands (`generate`, `report`, `transactions`, `unaccounted`, `summary`, `transfers-summary`, `csv-to-transfers`) are packaged into `tally-all.jar` and can be invoked directly without Gradle startup overhead via `./tally.sh cli` (defaults to `./sample-data` if `TALLY_FILES` / `TALLY_PATH` is unset; builds the JAR automatically if missing, or pass `--build` to force a rebuild):

```bash
./tally.sh cli --help
./tally.sh cli summary alex/internal --start-month Jul2026 --end-month Nov2026
TALLY_FILES=/path/to/data ./tally.sh cli unaccounted

# Or directly from the packaged fat JAR:
TALLY_FILES=./sample-data java -jar server/kt/build/libs/tally-all.jar cli summary alex/internal --start-month Jul2026 --end-month Nov2026
```

During Kotlin development you can also invoke the CLI via Gradle:

```bash
cd server/kt
TALLY_FILES=../../sample-data ./gradlew runTally --args="summary alex/internal --start-month Jul2026 --end-month Nov2026"
```

## CI/CD

GitHub Actions runs automatically via [`.github/workflows/ci.yml`](.github/workflows/ci.yml) on pushes and pull requests to `master`:

- **Client**: installs workspace dependencies with `pnpm --frozen-lockfile`, runs the Vite production build, and executes all `web-test-runner` tests in headless Chromium.
- **Server**: runs the full Kotlin/Ktor test suite (`./gradlew test`), packages the standalone fat JAR (`tally-all.jar` with embedded UI), verifies the `sample-data` golden screenshots (`./tally.sh screenshots --no-build`), and uploads the JAR and JaCoCo coverage report as workflow artifacts.
- **Release (CD)**: [`.github/workflows/release.yml`](.github/workflows/release.yml) publishes GitHub Releases with `tally-all.jar`, its SHA-256 checksum, and release notes extracted from [`CHANGELOG.md`](CHANGELOG.md). Trigger it either by running the **Release** workflow manually in the GitHub Actions UI (defaults to the version in `client/package.json` and creates the `v<version>` tag automatically) or by pushing a version tag (e.g., `git tag v0.4.0 && git push origin v0.4.0`).

## Update dependencies

List outdated client packages:
```bash
cd client && pnpm outdated
```

```bash
cd client && pnpm update --latest
```
