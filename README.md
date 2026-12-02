# AI Tasks

A local task engine with a JSON CLI, an HTTP API, and a Russian mobile web interface.
Projects define their own priority model and ordinary/recurring workflows. The interfaces
share revision guards, idempotency, audit history, recurrence rules, and manual recovery.
There are no accounts or login screen: access to the local service is access to its data.

## Install and start

Use Linux, a local filesystem, Node.js **24.22.3** or newer on 24.x or **26** and later (Node 25
is refused: the locked build and test tools do not support it), npm **11.19.1** or newer, and the
`flock` utility. These versions are enforced; `better-sqlite3` is a native dependency.
If using nvm, run `nvm install` and `nvm use` in the directory containing `package.json`. If its
npm is older, install the version CI uses: `npm install --global npm@11.19.1`.

From that package directory:

```bash
npm ci
npm run check:runtime
export AI_TASKS_DB_PATH="$PWD/data/ai-tasks.sqlite"
export AI_TASKS_BACKUP_DIR="$PWD/data/backups"
npm run db:migrate
npm run build
npm start
```

Open **http://127.0.0.1:3000**. To use a phone on the trusted home network, start with
`AI_TASKS_HOST=<this computer's LAN IPv4> npm start` and open the printed URL; see
[local network access](docs/operations.md#local-network-access). Migration is explicit; queries and server startup do not
initialize or migrate a new database. Keep the same environment variables for the server
and CLI. `npm run dev` starts the API watcher and Vite at **http://127.0.0.1:5173**, with
`/api` proxied to the API on port 3000. Test offline shell behavior against a production
build; the development server does not provide the production service worker.

The API supervisor starts recurring workers for active projects. Workers process due work
at startup, continue bounded catch-up batches, and check again every 30 seconds. Reads do
not tick recurrence or silently change task state.

## First task from the CLI

This path goes from a fresh checkout to a created and listed task. Run `npm ci` and
`npm run build` first. Prepare the environment once per shell:

```bash
export AI_TASKS_DB_PATH="$(mktemp -d)/ai-tasks.sqlite"
export AI_TASKS_BACKUP_DIR="$(dirname "$AI_TASKS_DB_PATH")/backups"
```

When `AI_TASKS_DB_PATH` is not set, the CLI and server use `data/ai-tasks.sqlite` in the
current working directory. A command against a database that does not exist yet fails with
`INTERNAL_ERROR` and a `run_migration` hint; it never creates the file.

Then five commands, in the same shell (`EPOCH` is a shell variable). `npm run db:migrate`
rebuilds the server bundle before migrating, so stop a running server first:

```bash
npm run db:migrate
EPOCH=$(node dist/cli.js meta --all-projects --json | node -pe 'JSON.parse(require("fs").readFileSync(0)).meta.database_epoch')
echo "{\"operation_id\":\"$(node -p 'crypto.randomUUID()')\",\"database_epoch\":\"$EPOCH\",\"slug\":\"demo\",\"name\":\"Demo\",\"emoji\":\"🧭\"}" | node dist/cli.js project create --project demo --input - --json
echo "{\"operation_id\":\"$(node -p 'crypto.randomUUID()')\",\"database_epoch\":\"$EPOCH\",\"expected_config_revision\":1,\"kind\":\"ordinary\",\"title\":\"First task\"}" | node dist/cli.js task create --project demo --input - --json
node dist/cli.js task list --project demo --json
```

A new project starts at configuration revision 1; later changes read it with `config get`.
Every example uses `--json`. Without it, a success prints only `data` in a readable form and
omits `meta` (database epoch, revisions of the response); refusals are JSON on stderr in
both modes. A refusal's `error.details` names what to fix: allowed values, every missing
revision value and where to read it, nearest command or option names, and blockers in the
order to resolve them. The [agent guide](docs/agent-guide.md) has recipes for common jobs.

## CLI and contracts

Use the compiled entry directly; a global installation is unnecessary:

```bash
node dist/cli.js help --json
node dist/cli.js help task create --json
node dist/cli.js meta --all-projects --json
node dist/cli.js project list --all-projects --json
node dist/cli.js task list --project demo --json
node dist/cli.js agenda --all-projects --json
node dist/cli.js priorities --all-projects --json
node dist/cli.js stats --project demo --json
```

Commands shown with `--project demo` require an existing project named `demo`.
See the [quickstart](specs/001-ai-task-manager/quickstart.md) for creation examples.

Every application read needs an explicit scope: `--project SLUG` or `--all-projects`, as
supported by its command. Writes require `--project`; backup list/validate/status require
`--all-projects`. The two scope flags are mutually exclusive. A CLI mutation input is a
**flat JSON object** containing operation/epoch/revision tokens and command fields.
HTTP mutations use `{operation_id,database_epoch,expected_...?,payload:{...}}` and bind
project scope from the route. Do not pass the HTTP `payload` wrapper to the CLI.

Two everyday writes have one-call shortcuts that need no tokens (spec 009):
`occurrence done <task> --day YYYY-MM-DD` and `task move <task> --to STATUS`. `<task>` is
an ID or the task's icon. They write exactly what the strict commands write.

Use `--input file.json` or `--input -` with piped UTF-8 JSON, at most 1 MiB. Duplicate
flag/body fields are rejected even when equal. Every new mutation uses a fresh UUID;
an uncertain result is retried only with its original actor, scope, target, operation ID,
and body. Refresh revisions before a changed proposal. JSON mode writes one success
envelope to stdout, or one error envelope to stderr with a nonzero exit. JSON help/version
are informational exceptions without database metadata.

- [Shared payloads, guards, and errors](specs/001-ai-task-manager/contracts/common.md)
- [CLI commands](specs/001-ai-task-manager/contracts/cli.md)
- [HTTP methods, scopes, and routes](specs/001-ai-task-manager/contracts/http.md)
- [Web interaction contract](specs/001-ai-task-manager/contracts/web-ui.md)
- [Operations and recovery](docs/operations.md)
- [Compatibility and future upgrades](docs/compatibility.md)

## Operational limits

Keep the database, WAL/SHM, stable lock files, and managed recovery directory on local
storage. SQLite uses WAL with `synchronous=NORMAL`: this is not a promise of zero committed
transaction loss after sudden power or OS failure. Use managed manual backups; copying only
an open `.sqlite` file is not a consistent backup.

The default listener is loopback-only. Local network mode is explicit and lets every device
on that network read and change all data. Exact Host/Origin, Fetch Metadata, JSON, and mutation
header checks reduce cross-origin browser attacks; **they are not authentication**. Local
programs can make requests directly. Do not expose the service to untrusted users or turn
it into a public endpoint by changing an origin setting.

After a successful online load, the built UI can reopen cached pages offline. Browser
storage is best-effort and has no application-imposed expiry; eviction, quota, or clearing
site data can remove it. Unfetched pages are explicitly unavailable. Every write is disabled
offline or during reconciliation/maintenance; there is no offline command queue. Drafts
and uncertain operation proposals are separate from cached server snapshots. Reconnect or
restore preserves original draft text/base and requires explicit review before a changed save.

## Checks

Changes reach `main` only through pull requests that pass CI and are merged by a human
maintainer. After cloning, install the committed pre-push hook once:

```bash
npm run hooks:install
```

Install ShellCheck before pushing (Debian/Ubuntu: `sudo apt install shellcheck`). The
installer refuses to overwrite an existing hook configuration or active default hooks;
migrate those hooks before installing. The hook refuses direct pushes to `main` and runs
the runtime check, typecheck, lint, formatting and ShellCheck. Tests, build and bundle accounting run in CI; run them locally as below.

```bash
npm run typecheck
npm run lint
npm run format:check
npm run test:functional
npm run test:contention
npm run test:e2e
npm run build
npm run check:bundle-size
npm run bench
```

Run build-dependent suites sequentially: builds replace `dist/`, and live compiled helpers
must finish before it is rebuilt. Browser JavaScript, including the service worker and lazy
chunks, must total **less than 180,000 gzip bytes** (a user-approved temporary ceiling for
release 0.2.1; the constitutional baseline stays 150,000). See [release validation](docs/validation.md)
for recorded results and any remaining gates.

GitHub Actions definitions cover pull requests and `main` pushes with isolated functional,
contention and Chromium/WebKit jobs. Benchmarks have a separate manual workflow. See
[CI setup and evidence](docs/ci.md) for runner profiles, test budgets and artifact retention.
