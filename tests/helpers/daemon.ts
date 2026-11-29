// A desktop daemon that lets other devices connect, as the base app runs X-Dev's: its database, stages and runner with
// the stand-in claude and gh, served on a loopback port behind the sign-in for one admin, over https when given a
// certificate.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { remote_runner } from "../../src/server/remote_runner.ts";
import { create_run_tools } from "../../src/server/run_tools.ts";
import { create_runner } from "../../src/server/runner.ts";
import { create_stage_files } from "../../src/server/stage_files.ts";
import { open_store } from "../../src/shared/store.ts";
import { build_test_host, password } from "./host.ts";
import { free_port, make_checkout, temp_folder } from "@x-tech-laboratories/x-app/test_helpers";

export const admin = { name: "root", password };
export const repository = "x-tech-laboratories/X-Dev";
export const fake_claude = join(import.meta.dirname, "..", "fixtures", "fake_claude.mjs");
export const fake_gh = join(import.meta.dirname, "..", "fixtures", "fake_gh.mjs");

export interface TestDaemonOptions {
  // The certificate and key to serve https with; plain http without them.
  https?: { certificate_file: string; key_file: string };
}

export type TestDaemon = Awaited<ReturnType<typeof start_test_daemon>>;

export async function start_test_daemon(options: TestDaemonOptions = {}) {
  const profile = temp_folder("daemon");
  const database = new DatabaseSync(join(profile, "dev.db"));
  open_store(database);

  const stages = create_stage_files({ folder: join(profile, "stages") }).methods;
  stages.add_default_stages();
  // The host's change stream is known only once it is built, so a run's writes reach it through this.
  let announce = (): void => undefined;
  const run_tools = create_run_tools({ database: () => database, after_write: () => announce(), on_asked: (run_id) => runner.mark_asked(run_id) });
  await run_tools.start();
  const runner = create_runner({ database: () => database, stages, run_tools, folder: profile, after_write: () => announce() });
  runner.methods.set_runner_setting("claude_program", fake_claude);
  runner.methods.set_runner_setting("gh_program", fake_gh);
  runner.methods.set_repository(repository, make_checkout());

  const https = options.https ? { cert: readFileSync(options.https.certificate_file), key: readFileSync(options.https.key_file) } : undefined;
  const host = await build_test_host({ kind: "desktop", database, tables: { stages: { methods: stages }, runner: { methods: runner.methods, elsewhere: remote_runner(runner.methods) } }, ...(https ? { https } : {}) });
  announce = () => host.changes.announce_change();
  const port = await free_port();
  await host.server.listen({ host: "127.0.0.1", port });

  return {
    profile,
    database,
    store: host.store,
    changes: host.changes,
    runner,
    address: `${https ? "https" : "http"}://127.0.0.1:${port}`,
    stop: async () => {
      runner.stop_current();
      await runner.idle();
      await host.server.close();
      await run_tools.stop();
      database.close();
    },
  };
}
