// The one database every X-Dev device keeps, as the base app's define_app put it together in src/app.ts: opening it,
// the calls bound to it, and what every call does, under the names the rest of X-Dev uses.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { SqlDatabase } from "@x-tech-laboratories/x-app/sql";

import { app, type DevMethods } from "../app.ts";

export type { DevMethods };

// ── Store ────────────────────────────────────────────────────────────────────

export const { features, sync_engine, setting_defaults, method_names, needs_upgrade, open_store, is_read_only } = app;

// What every call does and takes, for programs other than the page.
export const dev_api = app.api_spec;

// The calls run on the database given; after each write the features catch up, the history records what it touched and
// on_change tells the other pages and devices.
export function bind_methods(database: () => SqlDatabase, on_change: () => void): DevMethods {
  return app.bind_methods(database, on_change);
}

// After the runner or the GitHub sync wrote to the database themselves, the history records what they touched.
export function record_writes(database: SqlDatabase): void {
  app.record_writes(database);
}
