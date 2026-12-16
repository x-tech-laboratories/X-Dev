// A desktop daemon's parts as the base app runs X-Dev's: its database, stages and runner with the stand-in claude and gh.

import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { create_run_tools } from "../../src/server/run_tools.ts";
import { create_runner } from "../../src/server/runner.ts";
import { create_stage_files } from "../../src/server/stage_files.ts";
import { bind_methods, open_store } from "../../src/shared/store.ts";
import { make_checkout, temp_folder } from "@x-tech-laboratories/x-app/test_helpers";

export const repository = "x-tech-laboratories/X-Dev";
export const fake_claude = join(import.meta.dirname, "..", "fixtures", "fake_claude.mjs");
export const fake_gh = join(import.meta.dirname, "..", "fixtures", "fake_gh.mjs");

export type TestDaemon = Awaited<ReturnType<typeof start_test_daemon>>;

export async function start_test_daemon() {
  const profile = temp_folder("daemon");
  const database = new DatabaseSync(join(profile, "dev.db"));
  open_store(database);

  const stages = create_stage_files({ folder: join(profile, "stages") }).methods;
  stages.add_default_stages();
  const run_tools = create_run_tools({ database: () => database, after_write: () => undefined, on_asked: (run_id) => runner.mark_asked(run_id) });
  await run_tools.start();
  const runner = create_runner({ database: () => database, stages, run_tools, folder: profile, after_write: () => undefined });
  runner.methods.set_runner_setting("claude_program", fake_claude);
  runner.methods.set_runner_setting("gh_program", fake_gh);
  runner.methods.set_repository(repository, make_checkout());

  return {
    profile,
    database,
    store: bind_methods(() => database, () => undefined),
    runner,
    stop: async () => {
      runner.stop_current();
      await runner.idle();
      await run_tools.stop();
      database.close();
    },
  };
}
