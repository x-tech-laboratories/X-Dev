// X-Dev as the base app runs it: its name, ports and files, the items, runs and webhook features with their history,
// the tables its hosts answer themselves (the stage files, the runner and GitHub's webhook), and its notices.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_app, type AppMethodsOf } from "@x-tech-laboratories/x-app/app/define";
import { item_history_feature } from "@x-tech-laboratories/x-app/app/item_history";
import type { DesktopSettingSpec } from "@x-tech-laboratories/x-app/app/protocol";
import { read_setting, write_setting } from "@x-tech-laboratories/x-app/settings";
import type { SqlDatabase } from "@x-tech-laboratories/x-app/sql";

import package_json from "../package.json" with { type: "json" };
import { item_kinds } from "./shared/history/kinds.ts";
import { items_feature } from "./shared/items/store.ts";
import { link_scheme } from "./shared/links.ts";
import { mcp_instructions } from "./shared/mcp.ts";
import { notice_kind_labels, notice_kinds } from "./shared/runs/notices.ts";
import { runner_api } from "./shared/runs/api.ts";
import { runs_feature } from "./shared/runs/store.ts";
import { stages_api } from "./shared/stages/api.ts";
import { webhooks_api } from "./shared/webhooks/api.ts";
import { webhooks_feature } from "./shared/webhooks/store.ts";

// ── History ──────────────────────────────────────────────────────────────────

// How many days of changes the history keeps until the user chooses.
export const history_days = 180;

// An older X-Dev kept the days in history.keep_days; they move into the base's history_days once.
function move_keep_days(database: SqlDatabase): void {
  const kept = read_setting(database, "history.keep_days");
  if (kept === undefined) return;
  if (read_setting(database, "history_days") === undefined) write_setting(database, "history_days", kept);
  database.prepare("DELETE FROM settings WHERE key = 'history.keep_days'").run();
}

export const history_feature = { ...item_history_feature(item_kinds, { item_id_description: "The item's id, as list_items or get_item gives it." }), on_open: move_keep_days };

// ── Desktop ──────────────────────────────────────────────────────────────────

// Each kind of notice this computer shows, a switch of its own under Settings → Desktop app, and on a phone.
const notice_switches: Record<string, DesktopSettingSpec> = Object.fromEntries(notice_kinds.map((kind) => [`notify_${kind}`, { default: true, label: notice_kind_labels[kind][0], hint: notice_kind_labels[kind][1] }]));

// ── App ──────────────────────────────────────────────────────────────────────

export const app = define_app({
  id: "x-dev",
  name: "X-Dev",
  env_prefix: "X_DEV",
  version: package_json.version,
  summary: "Serves X-Dev as a web app and syncs its devices.",
  instructions: mcp_instructions,
  data_name: "items",
  database_file: "dev.db",
  backup_prefix: "dev",
  ports: { server: 7760, peer: 3934 },
  server_example: "https://dev.example.org",
  features: [items_feature, runs_feature, webhooks_feature, history_feature],
  settings_descriptions: { get_settings: "Every setting by key, such as history_days, the ones never set at their defaults." },
  setting_key_example: "history_days",
  history_days,
  // The token start X-Dev's server gave devices before it ran on the base app, so their tokens keep working.
  token_prefix: "xf",
  link_scheme,
  local_mcp: { default_port: 3921 },
  desktop_settings: notice_switches,
  host_tables: {
    // The stage files, on every host, for an admin.
    stages: { hosts: ["server", "desktop"], api: stages_api },
    // The runner, only where a desktop daemon holds the checkouts and runs the agents.
    runner: { hosts: ["desktop"], api: runner_api },
    // GitHub's webhook: its address, secret and registration, for an admin.
    github_webhook: { hosts: ["server", "desktop"], api: webhooks_api },
  },
  remote_access: true,
  phone: "portal",
});

// Every call the page can make, as it makes them.
export type DevMethods = AppMethodsOf<typeof app>;
