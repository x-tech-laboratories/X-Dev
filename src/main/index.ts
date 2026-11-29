// The desktop app's window: Electron's main process, which shows X-Dev with its open items in the tray and leaves the
// work to this computer's daemon or to the X-Dev daemon or server chosen under Settings → Connections.

import { join } from "node:path";

import * as electron from "electron";
import { run_desktop } from "@x-tech-laboratories/x-app/app/desktop";

import { app } from "../app.ts";
import { tray_rows } from "./tray_menu.ts";

run_desktop(app, electron, {
  main_dir: import.meta.dirname,
  default_size: { width: 1100, height: 760 },
  min_size: { width: 360, height: 480 },
  tray: tray_rows,
  // A dev or test profile keeps stages of its own, so it never edits the stages Claude Code runs.
  daemon_env: ({ path, is_own_profile }): Record<string, string> => (is_own_profile ? {} : { X_DEV_STAGES: join(path, "stages") }),
});
