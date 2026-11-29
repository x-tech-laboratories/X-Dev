// X-Dev's notices about runs and pull requests: after each change it compares them with how they looked before and
// hands what is new to the base app's notify, which shows each kind where its switch is on, here and on every window
// and phone working on this host from elsewhere.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { AppNotice } from "@x-tech-laboratories/x-app/app/protocol";
import type { SqlDatabase } from "@x-tech-laboratories/x-app/sql";

import { read_pull_request } from "../shared/items/github.ts";
import { runs_feature } from "../shared/runs/store.ts";
import { checks_notices, run_notices, type PullRequestSnapshot, type RunSnapshot, type SeenRun } from "../shared/runs/notices.ts";

// ── Watching ─────────────────────────────────────────────────────────────────

export interface RunNoticeOptions {
  database: () => SqlDatabase;
  notify: (notice: AppNotice) => void;
  // The stage's name as the page shows it, such as Plan for plan.
  stage_label: (stage: string) => string;
}

// Watches the runs from now on, the ones already running included; check() after each change tells what is due.
export function watch_run_notices({ database, notify, stage_label }: RunNoticeOptions): { check: () => void } {
  let seen = new Map<string, SeenRun>();
  let checks_running = new Set<string>();

  // The runs under way, and those that were under way last time, as they are now.
  function read(): RunSnapshot[] {
    return runs_feature.methods.list_watched_runs(database(), [...seen.keys()]);
  }

  // The open items' pull requests.
  function read_pull_requests(): PullRequestSnapshot[] {
    const rows = database().prepare("SELECT id, title, pull_request FROM items WHERE closed_at IS NULL AND pull_request != ''").all() as unknown as { id: string; title: string; pull_request: string }[];
    return rows.map((row) => ({ item_id: row.id, item_title: row.title, pull_request: read_pull_request(row.pull_request) }));
  }

  function check(): void {
    const runs = run_notices(seen, read(), stage_label);
    const checks = checks_notices(checks_running, read_pull_requests());
    seen = runs.seen;
    checks_running = checks.running;
    for (const notice of [...runs.notices, ...checks.notices]) notify(notice);
  }

  seen = run_notices(seen, read(), stage_label).seen;
  checks_running = checks_notices(checks_running, read_pull_requests()).running;
  return { check };
}
