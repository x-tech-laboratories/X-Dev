# How X-Dev is put together

## On X-App's base app

X-Dev describes itself once in `src/app.ts`, a `define_app` from X-App, and X-App's base app runs it everywhere: the
web server (`src/server/main.ts`), the desktop daemon (`src/daemon/main.ts`), the window (`src/main/index.ts`), the
preload and the page (`src/web/main.tsx` on `src/web/pages.tsx`). Each entry point is one call into X-App. `src/app.ts`
names the ports (7760 for the server, 23934 (TCP and UDP) for a desktop's libp2p sync, 3921 for its local MCP), the database file `dev.db`,
the `xf_` token prefix, the `x-dev://` links, the desktop's notice switches, the features (items, runs, webhooks and
their history) and three **host tables**: calls the hosts answer themselves rather than on the database.

| Table            | Hosts               | What it holds                                                        |
| ---------------- | ------------------- | -------------------------------------------------------------------- |
| `stages`         | server and desktop  | the stage files (`src/server/stage_files.ts`)                         |
| `runner`         | desktop             | the runner, which runs each stage's agent (`src/server/runner.ts`)    |
| `github_webhook` | server and desktop  | GitHub's webhook: its address, secret and registration                |

Each is served at `/api/<table>/<call>`, described in OpenAPI and offered as MCP tools beside the data calls, and from
the network or MCP only to the signed-in owner and its tokens. `src/server/services.ts` is X-Dev's work beside its calls, which the base app
starts on either host: it answers the host tables, keeps the run notices, and on the desktop runs the runner, its run
tools and the GitHub sync. From elsewhere and from MCP the runner goes through `src/server/remote_runner.ts`, which
refuses naming the programs X-Dev starts and loosening how the agents' actions are approved. `dev_routes` takes
GitHub's deliveries at `/api/github/webhook` without a session.

## One page, three hosts

The page in `src/web` is the same React tree everywhere, X-App's base page around X-Dev's pages. Views call
`calls().<method>(...)` from `src/web/api.ts` and load with `use_data`, which reloads quietly whenever `data_watch` is
bumped: after this page writes, and when another page or device changed something. `page().stages`, `page().runner`
and `page().github_webhook` are the host tables the host the page works on lets its viewer reach, left out otherwise.

| Host    | Where the data is                                   | How a call travels                                   | Sync                        |
| ------- | --------------------------------------------------- | ---------------------------------------------------- | --------------------------- |
| web     | the server's, or a desktop daemon's that lets other devices connect | `POST api/<table>/<method>` with the session's cookie | none; the browser is online |
| desktop | `dev.db` in Electron's profile folder, or another computer's daemon | IPC to the main process, then the daemon's socket, or https with this device's token | the base app's peer sync in the daemon |
| android | the daemon it connects to                           | `fetch` from the page with the phone's token (the base app's portal phone) | none; the daemon syncs |

## The desktop daemon

The desktop app is a window and a daemon, as the Application Standard sets out and the base app runs them. The daemon
opens the database, runs sync, backups and the local MCP endpoint, and serves the data calls and the host tables over
`$XDG_RUNTIME_DIR/x-dev/daemon.sock`. The tray, background running, start at login and which notices this computer
shows are kept in `desktop.json` beside the database. A profile other than the installed app's, such as
`X_DEV_USER_DATA` in dev, gets a socket, log and stages folder of its own and never writes the login entry.

## Other devices

A desktop daemon reaches other web UIs only once **Let other web UIs reach this daemon** is on: the base app's remote
access, kept in `remote.json` with the owner's password hash in `remote-admins` (mode 600), serving the same calls and
host tables on the network behind the sign-in, its tokens in `accounts.db`. An install has one owner and no other
users or roles: a web UI signs in with the owner's password alone (`set_remote_password`), and other programs use
tokens made on Your account or declared to the server. Who may connect changes only over the socket. CORS is open,
as the phone calls from a page of its own with a token. The run tools' own server stays on 127.0.0.1 with a token per
run, and is never reached through any of this.

The window works on this computer's daemon or another chosen under Settings → Connections; another one chosen reloads
the window, and `daemon_is_here` then hides what needs this computer's screen, such as the folder dialog. The phone keeps
no data: it works on a daemon chosen the same way. Notices about runs are worked out where the runs are, in
`src/server/run_notices.ts`, and handed to the base app's `notify`: the daemon shows them on its computer, and every
window and phone working on it from elsewhere shows them by its own switches.

A daemon's runner acts only on runs it started, which keep a folder under its `runs/`: a run that arrived by sync from
another computer is not failed at start, answered, or discarded there.

## Features

A feature is a folder in `src/shared/<feature>/` with a `define_feature({ id, migrations, tables, methods, api })` in
its `store.ts`, its views in `src/web/<feature>/`, and a line in `src/app.ts` and `src/web/pages.tsx`.

- `migrations` run once each, in order, with the feature as owner, tracked in `schema_versions`. Every feature on
  Drizzle keeps its tables in `schema.ts`, and `npm run db:generate` writes each change as a migration.
- `tables` lists the tables that sync, parents first; rows need ids every device can make alone, such as `new_id()`.
- `methods` take the database first, then the page's arguments. A method that only reads is named `list_`, `get_`,
  `search_`, `lookup_` or `export_`.
- `api` describes every method for other programs, in `src/shared/<feature>/api.ts`.

The sidebar lists Items, Runs, Repositories and History; `#/board` from before the board joined the items page opens
`#/items/board`. The items page's board and list share one view whose state survives a switch (`view_key`).

## Items

An item is one feature or bug fix in one GitHub repository (`src/shared/items/`): its title, kind, repository, issue
number, the stage it is at, and its status sheet, the short summary of where its work stands that every stage reads and
keeps current. The sheet is one JSON column with fixed sections (`status_sections` in `model.ts`), changed a section at a
time by `update_item_status`, which refuses a sheet over `status_limit` so it stays a summary. `docs/design.md` sets out
the stages, runs and gates still to come.

## Stages

Stages are files, not rows: `src/server/stage_files.ts` reads and writes the `stage-<id>.md` files in one folder with
the `yaml` package, so keys and comments it does not know survive, and watches the folder to announce changes made in
other programs. `src/shared/stages/model.ts` holds the fields and the rules the page shares, and
`src/server/default_stages.ts` the default stages. The daemon serves the calls under `/api/stages`, the main process
passes them on as the `x_dev_stages` bridge, and the web server and a daemon that lets other web UIs reach it serve
them only to the signed-in owner and its tokens.

## Runs

A run is a row in `runs` (`src/shared/runs/`): the stage, its state, the model, the agent's session id, the commit and
status sheet it started from, its input, its transcript, its report and the stage that report names next, its
questions and answers, and its cost. `src/server/runner.ts` starts one at a time: it makes the item's worktree, writes
the stage as a JSON agent definition beside the runner's settings, and hands the session to `src/server/live_run.ts`,
which runs `claude -p` with stream-json both ways (X-App's `agent/claude_stream`),
writes the stage input and the user's messages in, sends an interrupt or a switch of permission mode, holds each tool
call the session asks about (`can_use_tool`) in the transcript until the user answers it, folds the stream into the run's transcript
(`src/shared/runs/transcript.ts`) and plain output, saving both as it goes, and closes the input once a turn ends with
nothing more to say. On the last result the runner either waits for answers, moves the item to the stage its report
names, or fails the run saying why. A retry is a new run linked to the one it retries, its input carrying how that one
ended (`src/shared/runs/attempts.ts`). The page draws a run with `src/web/live/LiveRun.tsx` around
X-App's `TranscriptView`, which knows nothing of X-Dev's runs. `src/server/run_tools.ts`
is the run's tools as an HTTP server on 127.0.0.1 that the agent calls with curl, each run reaching only its item through a token. Proposals are items at the
`proposed` stage with the item and run they came from; a proposal whose title is close to an open item's is added to
that item instead.

## Gates

`src/shared/gates/model.ts` holds X-Dev's own checks as functions of what changed and passes on the X-App change checks
(`@x-tech-laboratories/x-app/change_checks`) for the shared ones, so none needs a repository. `src/server/gates.ts`
reads the change with X-App `read_change` between a base and the worktree, uncommitted and untracked files included,
adds X-Dev's gates to an X-App check registry, runs the repository's own tests, type check and lint for the gates that
need them, and gives a result per gate. The runner runs a stage's gates once its
report arrives and stores the results and the user's overrides on the run; `src/cli/check.ts` is `x-dev-check`, X-App's
`run_check_command` with that registry.

## GitHub

`src/server/github.ts` is every call to `gh`. `src/server/github_sync.ts` keeps an item's issue in step: the runner
calls it once a run ends or is discarded, X-App's `CyclePoller` runs it over the open items, and **Sync to GitHub** runs
it for one. It works out what should be on GitHub with `src/shared/items/github.ts` and compares it with what it last
put there, kept on the item as JSON in the `github` column, so a look with nothing changed asks nothing of GitHub. The
pull request and its checks are the `pull_request` column. A run held only by its `ci` gate is checked again whenever
the checks change, and moves on once they pass.

`src/server/github_webhooks.ts` takes GitHub's deliveries at `POST /api/github/webhook`, an open path of `build_app`
registered through X-App `register_webhook_route` so the signature is checked over the raw body. `targets_of` in
`src/shared/webhooks/model.ts` keeps only the repository and the pull requests, branches and issues a delivery names;
`src/shared/webhooks/store.ts` keeps each repository's latest in the synced `github_deliveries` table. On the daemon,
`create_webhook_sync` finds the items they name (`items_named`) and runs `sync_item` for each through a `Debouncer`,
and `catch_up`, called after each sync from the server, does the same for deliveries the server took. The GitHub
sync's `quiet_repository` slows polling for a repository heard from lately. The secret and the public address are
files beside the database or in the profile; the owner's calls are `webhooks_api`, under `/api/github_webhook/` and as
MCP tools, and the desktop page reaches them through the `x_dev_github_webhook` bridge.

## Items page and board

`src/web/items/index.tsx` holds the items page: one read of the items and one of the stages, the toolbar and filters,
the Inbox, and `use_pref("x-dev-items-layout")` for the view kept on the device; it hands the filtered items to the
list (an X-App `DataTable`, `groups` per repository when grouped) or to the board.
`src/web/board/index.tsx` draws the board from those items and stages and three reads of its own: `list_stage_runs` (the latest run of each
stage on each item, with a line from its report through `report_summary`, its cost, gates and questions), the
runner's `get_runner` for whether a run holds the slot, and its `list_run_changes` for the lines each finished run changed. It hands them to X-App's `Board`:
a column per stage, a lane per repository when grouped, and each item an `ItemCard` (`src/web/board/ItemCard.tsx`) in
the column of its stage, which takes the item, the stages and its runs and draws only the inside of the widget's card.
`can_move` allows only earlier columns (`is_send_back`), and `on_move` asks before calling `send_item_back`. The items
page is `contained`, so the Shell keeps the window still and the board scrolls inside the main pane.

## Runs page and diffs

`src/web/runs/` lists `list_run_summaries`, every run without its transcript, and sums tokens and cost by stage and
model with `sum_runs_by`. A run's tokens come from the result line's `usage`, added to the run after each turn. The
changes view (`src/web/changes/ChangesView.tsx`) asks the runner for `get_changes`, which `src/server/item_diff.ts` reads
with git in the item's worktree against the run's or the item's start, new files included, each with a fingerprint of
its content; `get_file_change` for one file's diff with every line, parsed and laid out side by side or in one column with word marks and folds by X-App's `diff_rows`;
`revert_file`; and `list_files` and `get_file` for every file in the worktree, which `src/server/worktree_files.ts`
reads through git and confines to the worktree. X-App's `FileTree` and `FileDiff` draw the file tree and the file's diff. Reviewed marks are the store
call `set_file_reviewed` on the run; `list_run_changes` counts each finished run's lines, files and reviewed files for
the board.

## Notifications

`src/server/run_notices.ts` checks after every run write, and every GitHub sync, how the runs under way and the open
items' pull requests changed since the last check (`run_notices` and `checks_notices` in
`src/shared/runs/notices.ts`), and hands each to the base app's `notify` with its kind, keyed by its item so a newer one
replaces the older. The daemon shows the kinds `desktop.json` has on; a window or phone working on it from elsewhere
shows them by its own switches. The server checks too when runs arrive by sync, for the pages and phones on it.

## History

X-App's `item_history` keeps a version of every item a write touches, the kinds in `src/shared/history/kinds.ts`, each
snapshot the item's rows across its tables. The base app records after every write, and after the runner's and the
sync's own writes through the services' `wrote`, so the page, the API and MCP are all covered; writes that arrive by
sync are left to the device that made them. Changes are kept for `history_days`, 180 unless set.

## Sync

The server and every daemon run the same store. X-App `sync_engine` stamps every write to a synced table through
triggers, value by value; the newest write of each value wins. Every copy is an X-App `sync_peer`: two devices link
with **Link a device** once both show the same code, and from then on each sends the devices it is linked with its
changes within seconds, takes theirs in the same round trip, passes on what it took from the others, and keeps
working offline. Every call is sealed with both devices' keys, so sync needs no account or token. The calls travel
over js-libp2p on port 23934 (`ports.peer`), TCP between daemons and the server and UDP for WebRTC-Direct; X-App keeps
every app's sync port from 10000 to 32767, and X-Dev's moved there from 3934. A desktop daemon listens once the user
lets other devices connect for sync (`sync-listening.json`), apart from the remote access that lets web UIs work on
it. The phone keeps no data and does not sync.

