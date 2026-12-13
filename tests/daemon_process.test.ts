// The desktop app's daemon as a process, started as the window starts it: the page's calls over its socket, the stage
// files, the runner running a stage with the stand-in claude, the notice it shows when the run ends, backups, its own
// settings, letting other devices connect, change events between windows, one daemon per database, and stopping.

// ── Imports ──────────────────────────────────────────────────────────────────

import { spawn, type ChildProcess } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { call_daemon, follow_daemon_events } from "@x-tech-laboratories/x-app/local_daemon";

import { fake_claude, fake_gh, repository } from "./helpers/daemon.ts";
import { free_port, make_checkout, temp_folder } from "@x-tech-laboratories/x-app/test_helpers";

// ── Paths ────────────────────────────────────────────────────────────────────

// The daemon's call tables by what they hold; on X-App's base app the backups moved from /api/device/ to /api/backups/
// and listening from /api/listening/ to /api/peer_listening/.
const paths = { backups: "/api/backups/", listening: "/api/peer_listening/", device: "/api/device/", daemon: "/api/daemon/", stages: "/api/stages/", runner: "/api/runner/", remote: "/api/remote/", webhook: "/api/github_webhook/" };

// ── Process ──────────────────────────────────────────────────────────────────

const folder = temp_folder("daemon-process");
const database_path = join(folder, "dev.db");
const socket_path = join(folder, "daemon.sock");
const stages_folder = join(folder, "stages");
const bin = join(folder, "bin");
const notices_file = join(folder, "notices.txt");

// notify-send as the notifier runs it, writing each notice's arguments to a file instead of the screen.
function fake_notify_send(): void {
  mkdirSync(bin, { recursive: true });
  const script = join(bin, "notify-send");
  writeFileSync(script, `#!/bin/sh\nprintf '%s\\n' "$*" >> '${notices_file}'\necho 1\n`);
  chmodSync(script, 0o755);
}

const env = { PATH: `${bin}:${process.env.PATH ?? ""}`, HOME: folder, X_DEV_DB: database_path, X_DEV_SOCKET: socket_path, X_DEV_STAGES: stages_folder, X_DEV_DECLARED_FILE: "" };
let daemon: ChildProcess;
let output = "";

function start(): ChildProcess {
  const child = spawn(process.execPath, ["src/daemon/main.ts"], { env, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout!.on("data", (chunk: Buffer) => void (output += chunk.toString()));
  child.stderr!.on("data", (chunk: Buffer) => void (output += chunk.toString()));
  return child;
}

function exit_of(child: ChildProcess): Promise<number | null> {
  return child.exitCode !== null ? Promise.resolve(child.exitCode) : new Promise((resolve) => child.once("exit", (code) => resolve(code)));
}

async function until(check: () => boolean | Promise<boolean>, ms = 20_000): Promise<void> {
  const end = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > end) throw new Error(`timed out: ${output}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

const call = (path: string, args: unknown[] = [], headers: Record<string, string> = {}) => call_daemon(socket_path, path, args, headers);
const notices = (): string => (existsSync(notices_file) ? readFileSync(notices_file, "utf8") : "");

beforeAll(async () => {
  fake_notify_send();
  daemon = start();
  await until(async () => {
    if (daemon.exitCode !== null) throw new Error(`the daemon stopped: ${output}`);
    return call(`${paths.daemon}get_desktop_settings`).then(() => true, () => false);
  });
}, 30_000);

afterAll(() => {
  if (daemon.exitCode === null && daemon.pid) process.kill(daemon.pid, "SIGKILL");
  rmSync(folder, { recursive: true, force: true });
});

// ── Tests ────────────────────────────────────────────────────────────────────

describe("the daemon process", () => {
  it("answers the page's calls on its database", async () => {
    expect(((await call("/api/call/get_settings")) as Record<string, unknown>)).toBeTypeOf("object");
    const id = await call("/api/call/save_item", [{ title: "Board", repository }]);
    expect(typeof id).toBe("string");
    const items = (await call("/api/call/list_items", [false])) as { id: string }[];
    expect(items.map((item) => item.id)).toContain(id);
  });

  it("keeps the files it needs beside the database", async () => {
    await until(() => existsSync(join(folder, "sync-peers.json")));
    expect(existsSync(database_path)).toBe(true);
  });

  it("lists and makes backups in the folder beside the database", async () => {
    await call(`${paths.backups}create_backup`);
    const listed = (await call(`${paths.backups}list_backups`)) as { name: string }[];
    expect(listed.length).toBeGreaterThan(0);
    expect(listed[0]!.name).toMatch(/^dev-.*\.db$/);
    expect(existsSync(join(folder, "backups"))).toBe(true);
  });

  it("answers sync's status and its listening, on port 3934 from the start, as X-App has it since 0.150", async () => {
    expect(await call(`${paths.device}get_sync_status`)).toBeTruthy();
    const listening = (await call(`${paths.listening}get_peer_listening`)) as { on: boolean; port: number };
    expect(listening.on).toBe(true);
    expect(listening.port).toBe(3934);
  });

  it("keeps the desktop's own settings, the notice kinds among them, in desktop.json", async () => {
    expect(await call(`${paths.daemon}get_desktop_settings`)).toMatchObject({ show_tray_icon: true, keep_running_in_background: true, start_at_login: true, notify_run_finished: true, notify_run_failed: true, notify_run_asked: true, notify_run_approval: true, notify_run_proposed: true, notify_checks_finished: true });
    await call(`${paths.daemon}set_desktop_setting`, ["start_at_login", false]);
    expect(((await call(`${paths.daemon}get_desktop_settings`)) as Record<string, boolean>).start_at_login).toBe(false);
    expect(JSON.parse(readFileSync(join(folder, "desktop.json"), "utf8")).start_at_login).toBe(false);
  });

  it("keeps the stage files in the folder it was given", async () => {
    await call(`${paths.stages}add_default_stages`);
    const listed = (await call(`${paths.stages}list_stages`)) as { stages: { id: string; label: string }[] };
    expect(listed.stages.map((stage) => stage.id)).toContain("plan");
    expect(existsSync(join(stages_folder, "stage-plan.md"))).toBe(true);
  });

  it("keeps who may connect from elsewhere, off at first", async () => {
    expect(await call(`${paths.remote}get_remote_access`)).toMatchObject({ settings: { enabled: false }, admins: [], listening: "" });
    expect(await call(`${paths.webhook}get_github_webhook`)).toBeTypeOf("object");
  });

  it("tells every other window of a change, but not the one that made it", async () => {
    const seen: Record<string, string[]> = { watcher: [], maker: [] };
    let maker_id = "";
    const stops = (["watcher", "maker"] as const).map((who) =>
      follow_daemon_events(socket_path, "/api/events", (event, data) => {
        seen[who]!.push(event);
        if (who === "maker" && event === "hello") maker_id = data;
      }),
    );
    await until(() => seen.watcher!.includes("hello") && maker_id !== "");
    // Changes still settling from earlier tests, such as the stage folder's watch, are left out.
    await new Promise((resolve) => setTimeout(resolve, 1500));
    seen.watcher = [];
    seen.maker = [];
    await call("/api/call/save_item", [{ title: "Another", repository }], { "x-client-id": maker_id });
    await until(() => seen.watcher!.includes("changed"));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(seen.maker).not.toContain("changed");
    for (const stop of stops) stop();
  });

  it("lets other devices sign in as an admin and reach its calls and runner, but not pick its programs", async () => {
    await call(`${paths.remote}set_remote_admin`, ["root", "a long enough password"]);
    const port = await free_port();
    const status = (await call(`${paths.remote}set_remote_access`, [{ enabled: true, host: "127.0.0.1", port, certificate_file: "", key_file: "" }])) as { listening: string; problem: string };
    expect(status).toMatchObject({ listening: `http://127.0.0.1:${port}`, problem: "" });
    expect(existsSync(join(folder, "remote.json"))).toBe(true);
    const login = await fetch(`${status.listening}/api/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "root", password: "a long enough password", device: "phone" }) });
    const { token } = (await login.json()) as { token: string };
    const remote = (path: string, args: unknown[] = []) => fetch(`${status.listening}${path}`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(args) });
    expect((await remote("/api/call/list_items", [false])).status).toBe(200);
    expect((await remote(`${paths.runner}get_runner`)).status).toBe(200);
    // What the page may offer, once /api/abilities, is now the base app's host abilities.
    expect(await (await remote("/api/host/get_host_abilities")).json()).toEqual({ admin: true, tables: ["stages", "runner", "github_webhook"] });
    const refused = await remote(`${paths.runner}set_runner_setting`, ["claude_program", "/bin/true"]);
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(await refused.text()).toContain("only from X-Dev on the computer that runs the agents");
    // Who may connect changes only over the socket.
    expect((await remote(`${paths.remote}get_remote_access`)).status).toBeGreaterThanOrEqual(400);
    await call(`${paths.remote}set_remote_access`, [{ enabled: false, host: "127.0.0.1", port, certificate_file: "", key_file: "" }]);
  });

  it("runs a stage with the runner and tells of the finished run as a notice", async () => {
    await call(`${paths.runner}set_runner_setting`, ["claude_program", fake_claude]);
    await call(`${paths.runner}set_runner_setting`, ["gh_program", fake_gh]);
    await call(`${paths.runner}set_repository`, [repository, make_checkout()]);
    const id = (await call("/api/call/save_item", [{ title: "Swimlanes", repository, body: "Plan it. STATUS", stage: "plan", issue_number: 7 }])) as string;
    const run_id = (await call(`${paths.runner}start_run`, [id, {}])) as string;
    await until(async () => { const run = (await call("/api/call/get_run", [run_id])) as { state: string; error: string; output: string }; if (run.state === "failed") throw new Error(run.error + run.output); return run.state === "done"; }, 30_000);
    expect(((await call("/api/call/get_item", [id])) as { stage: string }).stage).toBe("specify");
    await until(() => notices().includes("Plan finished: Swimlanes"));
    expect(notices()).toContain("--app-name=X-Dev");
  }, 40_000);

  it("leaves a second daemon on the same database nothing to do", async () => {
    const second = start();
    expect(await exit_of(second)).toBe(0);
    expect(daemon.exitCode).toBe(null);
  }, 30_000);

  it("stops when asked", async () => {
    await call(`${paths.daemon}stop_daemon`);
    expect(await exit_of(daemon)).toBe(0);
  }, 15_000);
});
