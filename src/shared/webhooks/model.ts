// GitHub's webhooks: the address GitHub posts to, the events X-Dev listens for, and the calls the owner sets them up with.
// A delivery only says which repository and which pull requests, branches or issues changed, as X-App's
// github_targets reads it; the sync then reads everything else from GitHub itself.

// ── Imports ──────────────────────────────────────────────────────────────────

import { github_target_events, type WebhookTargets } from "@x-tech-laboratories/x-app/github_targets";

export { delivery_id_of, is_repository_name, read_targets, repository_of, targets_of, type WebhookTargets } from "@x-tech-laboratories/x-app/github_targets";

// ── Setup ────────────────────────────────────────────────────────────────────

// Where GitHub posts, after the address the host is reached at.
export const webhook_path = "/api/github/webhook";

export const webhook_content_type = "application/json";

// The events to tick on GitHub; each only makes X-Dev look at the items it names.
export const webhook_events = github_target_events;

// How long after a delivery a repository is taken as heard by webhook, so polling it slows down.
export const heard_minutes = 30;

// ── Deliveries ───────────────────────────────────────────────────────────────

export interface WebhookDelivery {
  repository: string;
  // GitHub's id for the delivery, from X-GitHub-Delivery, or "" when it gave none.
  delivery_id: string;
  event: string;
  received_at: string;
  targets: WebhookTargets;
}

// ── Calls ────────────────────────────────────────────────────────────────────

export interface WebhookStatus {
  // The address GitHub reaches this host at, such as https://dev.example.org, or "" while not given.
  public_url: string;
  // What to enter as GitHub's Payload URL, or "" while the public address is not given.
  payload_url: string;
  content_type: string;
  events: string[];
  has_secret: boolean;
  // When the secret was made, or "" while there is none.
  secret_created_at: string;
  // Whether this host can add the hook to a repository itself, through gh.
  can_register: boolean;
  // The latest delivery from each repository, newest first.
  deliveries: WebhookDelivery[];
}

// Everything GitHub's form asks for, the secret included; given only by show_github_webhook_setup.
export interface WebhookSetup {
  payload_url: string;
  content_type: string;
  events: string[];
  secret: string;
}

export interface WebhookMethods {
  get_github_webhook: () => WebhookStatus;
  set_github_webhook_url: (public_url: string) => WebhookStatus;
  // Makes a new secret, replacing any before it; the secret itself is not given back.
  create_github_webhook_secret: () => WebhookStatus;
  show_github_webhook_setup: () => WebhookSetup;
  // Adds the hook to the repository through gh, or updates the one already pointing here, and says which.
  register_github_webhook: (repository: string) => Promise<string>;
}

export const webhook_method_names = ["get_github_webhook", "set_github_webhook_url", "create_github_webhook_secret", "show_github_webhook_setup", "register_github_webhook"] as const satisfies readonly (keyof WebhookMethods)[];
