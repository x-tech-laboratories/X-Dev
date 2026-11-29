// What X-Dev runs beside its calls, as X-App's base app starts and stops it on the web server and the desktop daemon:
// the stage files and GitHub's webhook on both, the run notices, and on the desktop the runner with its run tools and
// the GitHub sync of each item's issue. They answer X-Dev's host tables, and the webhook route takes GitHub's deliveries.

// ── Imports ──────────────────────────────────────────────────────────────────

import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

import type { AppRoutes, HostContext, HostServices } from "@x-tech-laboratories/x-app/app/services";
import { register_webhook_route } from "@x-tech-laboratories/x-app/server/forge_webhook";

import { webhook_path } from "../shared/webhooks/model.ts";
import { watch_run_notices } from "../daemon/run_notices.ts";
import { create_github_sync } from "./github_sync.ts";
import { create_github_webhooks, create_webhook_sync, type GitHubWebhooks } from "./github_webhooks.ts";
import { remote_runner } from "./remote_runner.ts";
import { create_run_tools } from "./run_tools.ts";
import { create_runner } from "./runner.ts";
import { create_stage_files } from "./stage_files.ts";

// ── Folders ──────────────────────────────────────────────────────────────────

// The server's config may name them; the desktop keeps Claude Code's own agents folder unless the window names
// another, so the terminal and X-Dev run the same stages, and a dev profile keeps its own.
function stages_folder_of(context: HostContext): string {
  const named = context.config.stages_folder;
  if (typeof named === "string") return resolve(named);
  return process.env.X_DEV_STAGES || join(homedir(), ".claude", "agents");
}

// The webhook's secret, beside the database unless the server's config names its file.
function webhook_secret_file_of(context: HostContext): string {
  const named = context.config.github_webhook_secret_file;
  return typeof named === "string" ? resolve(named) : join(context.profile, "github-webhook-secret");
}

// ── Services ─────────────────────────────────────────────────────────────────

export async function dev_services(context: HostContext): Promise<HostServices> {
  const { database, announce } = context;
  const stage_files = create_stage_files({ folder: stages_folder_of(context), on_change: () => announce() });
  const stop_watching_stages = stage_files.watch();
  const stage_label = (id: string): string => stage_files.methods.list_stages().stages.find((stage) => stage.id === id)?.label ?? id;

  // Runs that finish, fail, ask or propose, and checks that finish, are told whoever is watching.
  const run_notices = watch_run_notices({ database, notify: context.notify, stage_label });

  // A run's or a sync's writes are recorded in history, reach every page, and may be worth a notice.
  const after_run_write = (): void => {
    context.wrote();
    run_notices.check();
  };

  const secret_file = webhook_secret_file_of(context);
  const settings_file = join(dirname(secret_file), "github-webhook.json");

  // The server runs no agents and no GitHub sync: a delivery it keeps reaches the desktop daemons syncing with it.
  if (context.kind === "server") {
    const webhooks = create_github_webhooks({ database, secret_file, settings_file, after_write: () => context.wrote() });
    return {
      tables: { stages: { methods: stage_files.methods }, github_webhook: { methods: webhooks.methods } },
      own: webhooks,
      // Runs that another device's daemon moved arrive here by sync, for the pages and phones working on the server.
      after_remote_change: () => run_notices.check(),
      stop: () => stop_watching_stages(),
    };
  }

  let runner: ReturnType<typeof create_runner> | null = null;
  const gh_program = (): string => runner!.methods.get_runner().settings.gh_program;
  const run_tools = create_run_tools({ database, after_write: after_run_write, on_asked: (run_id) => runner!.mark_asked(run_id) });
  // Each item's issue follows its runs; a repository whose webhooks reach this computer, directly or through the
  // server, is polled only every five minutes.
  const github = create_github_sync({ database, program: gh_program, after_write: after_run_write, stage_label, quiet_repository: (repository) => webhooks.heard_recently(repository) });
  // GitHub's deliveries to this computer, or to the server it syncs with, sync the items they name within seconds.
  const webhook_sync = create_webhook_sync({ database, sync_item: (item_id, options) => github.sync_item(item_id, options) });
  const webhooks: GitHubWebhooks = create_github_webhooks({ database, secret_file, settings_file, after_write: () => context.wrote(), program: gh_program, on_targets: (targets) => void webhook_sync.sync_targets(targets) });
  runner = create_runner({ database, stages: stage_files.methods, run_tools, folder: context.profile, after_write: after_run_write, github });

  await run_tools.start();
  runner.recover();
  github.start();

  return {
    tables: {
      stages: { methods: stage_files.methods },
      // From elsewhere, and from MCP, the runner refuses picking programs and loosening how actions are approved.
      runner: { methods: runner.methods, elsewhere: remote_runner(runner.methods) },
      github_webhook: { methods: webhooks.methods },
    },
    own: webhooks,
    // A delivery the server took arrives by sync, and the items it names are looked at here.
    after_remote_change: () => webhooks.catch_up(),
    // No run writes into the data a restore is about to replace.
    before_restore: () => runner?.stop_current(),
    stop: async () => {
      stop_watching_stages();
      runner?.stop_current();
      github.stop();
      webhook_sync.close();
      await run_tools.stop();
    },
  };
}

// ── Routes ───────────────────────────────────────────────────────────────────

// GitHub posts its deliveries without a session; the signature over the raw body is what lets one in.
export const dev_routes: AppRoutes = {
  open_paths: [webhook_path],
  register: async (server, services) => {
    await register_webhook_route(server, {
      path: webhook_path,
      receive: (address, headers, body) => {
        const webhooks = services().own as GitHubWebhooks | undefined;
        return webhooks ? webhooks.receive(address, headers, body) : { status: 503, body: { message: "X-Dev is still starting; GitHub sends the delivery again." } };
      },
    });
  },
};
