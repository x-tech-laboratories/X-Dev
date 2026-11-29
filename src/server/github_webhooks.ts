// GitHub's webhooks on whichever host GitHub can reach, the server or a desktop daemon that lets other devices connect: a
// delivery signed with the host's secret is kept as its repository's latest, and where the GitHub sync runs it looks at
// the items the delivery names at once, a burst of deliveries making one sync per item. The secret is made here, kept in
// a file only its user may read, and given out only by the admin's explicit show_github_webhook_setup.

// ── Imports ──────────────────────────────────────────────────────────────────

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { IncomingHttpHeaders } from "node:http";
import { dirname } from "node:path";

import { and, eq, isNotNull, isNull, ne, sql } from "@x-tech-laboratories/x-app/drizzle";
import { create_secret_file } from "@x-tech-laboratories/x-app/server/config";
import { Debouncer, type WebhookAnswer } from "@x-tech-laboratories/x-app/server/forge_webhook";
import { create_github_receiver, payload_url_of as payload_url_at, read_public_url } from "@x-tech-laboratories/x-app/server/github_webhook";
import type { SqlDatabase } from "@x-tech-laboratories/x-app/sql";

import { drizzle_of } from "../shared/feature.ts";
import { read_pull_request } from "../shared/items/github.ts";
import { proposed } from "../shared/items/model.ts";
import { items } from "../shared/items/schema.ts";
import { heard_minutes, is_repository_name, webhook_content_type, webhook_events, webhook_path, type WebhookMethods, type WebhookStatus, type WebhookTargets } from "../shared/webhooks/model.ts";
import { list_deliveries, record_delivery } from "../shared/webhooks/store.ts";
import type { SyncOptions } from "./github_sync.ts";
import { register_hook } from "./github.ts";

// ── Options ──────────────────────────────────────────────────────────────────

export interface GitHubWebhooksOptions {
  database: () => SqlDatabase;
  // The file holding the secret, written with mode 600.
  secret_file: string;
  // The public address and when the secret was made, beside the secret.
  settings_file: string;
  // Runs after a delivery is kept, so history and the pages hear of it and sync passes it on.
  after_write: () => void;
  // The gh program, where this host can add the hook to a repository itself.
  program?: () => string;
  // Hears what a delivery named, where the GitHub sync runs.
  on_targets?: (targets: WebhookTargets) => void;
  now?: () => Date;
}

export interface GitHubWebhooks {
  methods: WebhookMethods;
  // Answers one delivery from its sender's address, headers and raw body.
  receive: (address: string, headers: IncomingHttpHeaders, body: Buffer) => WebhookAnswer;
  // Whether the repository delivered something lately, so polling it can slow down.
  heard_recently: (repository: string) => boolean;
  // Passes on deliveries another host kept that arrived here by sync, once each.
  catch_up: () => void;
}

interface WebhookSettings {
  public_url: string;
  secret_created_at: string;
}

const deliveries_remembered = 1000;

// The payload URL for a public address such as https://dev.example.org, or "" when none is given.
export const payload_url_of = (public_url: string): string => payload_url_at(public_url, webhook_path);

// ── Webhooks ─────────────────────────────────────────────────────────────────

export function create_github_webhooks({ database, secret_file, settings_file, after_write, program, on_targets, now = () => new Date() }: GitHubWebhooksOptions): GitHubWebhooks {
  // Delivery ids already taken by sync, oldest first, so a replayed delivery is answered without a second sync.
  const seen = new Set<string>();
  // The delivery each repository was last passed on for, by id or time, and whether the stored ones were read yet.
  const handled = new Map<string, string>();
  let has_read_stored = false;

  function read_settings(): WebhookSettings {
    try {
      const saved = JSON.parse(readFileSync(settings_file, "utf8")) as Partial<WebhookSettings>;
      return { public_url: typeof saved.public_url === "string" ? saved.public_url : "", secret_created_at: typeof saved.secret_created_at === "string" ? saved.secret_created_at : "" };
    } catch {
      return { public_url: "", secret_created_at: "" };
    }
  }

  function write_settings(settings: WebhookSettings): void {
    mkdirSync(dirname(settings_file), { recursive: true });
    writeFileSync(settings_file, JSON.stringify(settings, null, 2));
  }

  function read_secret(): string {
    return existsSync(secret_file) ? readFileSync(secret_file, "utf8").trim() : "";
  }

  function status(): WebhookStatus {
    const settings = read_settings();
    return {
      public_url: settings.public_url,
      payload_url: payload_url_of(settings.public_url),
      content_type: webhook_content_type,
      events: [...webhook_events],
      has_secret: read_secret() !== "",
      secret_created_at: settings.secret_created_at,
      can_register: program !== undefined,
      deliveries: list_deliveries(database()),
    };
  }

  function remember(delivery_id: string): void {
    seen.add(delivery_id);
    if (seen.size > deliveries_remembered) seen.delete(seen.values().next().value!);
  }

  function is_recent(received_at: string): boolean {
    return now().getTime() - Date.parse(received_at) < heard_minutes * 60_000;
  }

  // The deliveries kept before this host started are only noted, since the poller looks at every item on start.
  function read_stored(): void {
    if (has_read_stored) return;
    has_read_stored = true;
    for (const delivery of list_deliveries(database())) if (!handled.has(delivery.repository)) handled.set(delivery.repository, delivery.delivery_id || delivery.received_at);
  }

  // Only GitHub's own signature counts, never a bearer token or another forge's header.
  const receive: (address: string, headers: IncomingHttpHeaders, body: Buffer) => WebhookAnswer = create_github_receiver({
    secret: read_secret,
    events: webhook_events,
    remembered: deliveries_remembered,
    unsigned_text: "The delivery is not signed with this X-Dev's webhook secret.",
    on_delivery: ({ delivery_id, event, targets }) => {
      read_stored();
      // One that already arrived here by sync from the host that took it is not taken again.
      if (delivery_id && (seen.has(delivery_id) || handled.get(targets.repository) === delivery_id)) return;
      const received_at = now().toISOString();
      record_delivery(database(), { repository: targets.repository, delivery_id, event, received_at, targets });
      handled.set(targets.repository, delivery_id || received_at);
      after_write();
      if (event !== "ping") on_targets?.(targets);
    },
  });

  function catch_up(): void {
    read_stored();
    for (const delivery of list_deliveries(database())) {
      const key = delivery.delivery_id || delivery.received_at;
      if (handled.get(delivery.repository) === key) continue;
      handled.set(delivery.repository, key);
      if (delivery.delivery_id) remember(delivery.delivery_id);
      if (delivery.event !== "ping" && is_recent(delivery.received_at)) on_targets?.(delivery.targets);
    }
  }

  function heard_recently(repository: string): boolean {
    const wanted = repository.toLowerCase();
    return list_deliveries(database()).some((delivery) => delivery.repository.toLowerCase() === wanted && is_recent(delivery.received_at));
  }

  const methods: WebhookMethods = {
    get_github_webhook: status,
    set_github_webhook_url: (public_url) => {
      write_settings({ ...read_settings(), public_url: read_public_url(public_url) });
      return status();
    },
    create_github_webhook_secret: () => {
      create_secret_file(secret_file);
      write_settings({ ...read_settings(), secret_created_at: now().toISOString() });
      return status();
    },
    show_github_webhook_setup: () => {
      const secret = read_secret();
      if (secret === "") throw new Error("Create a secret first.");
      const { payload_url, content_type, events } = status();
      return { payload_url, content_type, events, secret };
    },
    register_github_webhook: async (typed) => {
      const repository = typed.trim();
      if (!program) throw new Error("Only X-Dev on the computer that runs the agents adds hooks through gh; add this one on the repository's Webhooks settings on GitHub.");
      if (!is_repository_name(repository)) throw new Error("Name the repository as owner/name.");
      const { payload_url } = status();
      if (payload_url === "") throw new Error("Give the public address GitHub reaches X-Dev at first.");
      const secret = read_secret();
      if (secret === "") throw new Error("Create a secret first.");
      const done = await register_hook(repository, { url: payload_url, secret, events: webhook_events }, program());
      return done === "added" ? `Added the webhook to ${repository}.` : `Updated the webhook on ${repository}.`;
    },
  };

  return { methods, receive, heard_recently, catch_up };
}

// ── Syncing what a delivery named ────────────────────────────────────────────

export interface WebhookSyncOptions {
  database: () => SqlDatabase;
  sync_item: (item_id: string, options?: SyncOptions) => Promise<string>;
  // How long an item waits after the last delivery naming it, so a burst of check events makes one sync.
  delay_seconds?: number;
}

export interface WebhookSync {
  // Schedules a sync of each item the targets name and gives back their ids.
  sync_targets: (targets: WebhookTargets) => string[];
  close: () => void;
}

const default_delay_seconds = 5;

// The open items with an issue in the repository that the targets name by issue, pull request or branch.
export function items_named(database: SqlDatabase, targets: WebhookTargets): string[] {
  const numbers = new Set([...targets.issues, ...targets.pull_requests]);
  const branches = new Set(targets.branches);
  const rows = drizzle_of(database)
    .select({ id: items.id, issue_number: items.issue_number, branch: items.branch, pull_request: items.pull_request })
    .from(items)
    .where(and(eq(sql`lower(${items.repository})`, targets.repository.toLowerCase()), isNotNull(items.issue_number), ne(items.stage, proposed), isNull(items.closed_at)))
    .all();
  return rows
    .filter((row) => numbers.has(row.issue_number!) || (row.branch !== "" && branches.has(row.branch)) || numbers.has(read_pull_request(row.pull_request)?.number ?? 0))
    .map((row) => row.id);
}

export function create_webhook_sync({ database, sync_item, delay_seconds = default_delay_seconds }: WebhookSyncOptions): WebhookSync {
  const debouncer = new Debouncer(delay_seconds);
  return {
    sync_targets: (targets) => {
      const named = items_named(database(), targets);
      // A new pull request is found from the item's branch, as after a run.
      for (const item_id of named) debouncer.schedule(item_id, () => void sync_item(item_id, { find_pull_request: true }));
      return named;
    },
    close: () => debouncer.close(),
  };
}
