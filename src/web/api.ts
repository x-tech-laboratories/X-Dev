// The page's one way to the data, on X-App's base page, whichever host it runs on: X-Dev's calls typed, the host
// tables the host lets this viewer reach (the stage files, the runner and GitHub's webhook), a watch every view reloads
// on when anything changed, and calls run with their failure shown as a toast.

// ── Imports ──────────────────────────────────────────────────────────────────

import { data_watch, host_table, page_hooks, set_page_api } from "@x-tech-laboratories/x-app/app/web/page";
import type { PageApi } from "@x-tech-laboratories/x-app/app/protocol";
import type { Client } from "@x-tech-laboratories/x-app/electron/bridge";
import { attempt_value, show_error, succeeds } from "@x-tech-laboratories/x-app/web/react/toasts";

import type { DevMethods } from "../app.ts";
import type { RunnerMethods } from "../shared/runs/runner.ts";
import type { StagesMethods } from "../shared/stages/model.ts";
import type { WebhookMethods } from "../shared/webhooks/model.ts";

export { data_watch, set_page_api, show_error, succeeds };

// ── Api ──────────────────────────────────────────────────────────────────────

const hooks = page_hooks<DevMethods>();

// The base page's api with X-Dev's host tables by name, each left out where the host does not let this viewer reach it.
export interface DevPage extends PageApi<DevMethods> {
  stages?: Client<StagesMethods>;
  runner?: Client<RunnerMethods>;
  github_webhook?: Client<WebhookMethods>;
}

export function page(): DevPage {
  const stages = host_table<StagesMethods>("stages");
  const runner = host_table<RunnerMethods>("runner");
  const github_webhook = host_table<WebhookMethods>("github_webhook");
  return { ...hooks.page(), ...(stages ? { stages } : {}), ...(runner ? { runner } : {}), ...(github_webhook ? { github_webhook } : {}) };
}

// Every data call, such as calls().get_settings().
export const calls = hooks.calls;
export const use_data = hooks.use_data;
export const use_settings = hooks.use_settings;

// Saves one setting, such as set_setting("history_days", 90).
export async function set_setting(key: string, value: unknown): Promise<void> {
  await calls().set_setting(key as never, value as never);
}

// Runs a call and shows its failure as a toast, giving undefined back then.
export const attempt = attempt_value;
