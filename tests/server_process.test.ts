// The web server as a process, started as `npm start` and the NixOS module start it: signing in with the admins file,
// the page's calls, the stage files for the owner, what the page may offer, backups, the OpenAPI document and MCP tools,
// GitHub's webhook path, the open sync path, and stopping on SIGTERM.

// ── Imports ──────────────────────────────────────────────────────────────────

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { hash_password } from "@x-tech-laboratories/x-app/server/passwords";

import { free_port, temp_folder } from "@x-tech-laboratories/x-app/test_helpers";
import { through_search } from "./mcp_search.ts";

// ── Paths ────────────────────────────────────────────────────────────────────

// The server's call tables by what they hold; on X-App's base app the backups moved from /api/backup/ to /api/backups/.
const paths = { backups: "/api/backups/", stages: "/api/stages/", webhook: "/api/github_webhook/" };

// ── Process ──────────────────────────────────────────────────────────────────

const folder = temp_folder("server-process");
const password = "a long enough password";
let server: ChildProcess;
let output = "";
let base = "";
let token = "";

async function until(check: () => boolean | Promise<boolean>, ms = 20_000): Promise<void> {
  const end = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > end) throw new Error(`timed out: ${output}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

// One call as the signed-in owner's device, its arguments as a JSON list.
async function post(path: string, body: unknown = [], with_token = true): Promise<Response> {
  return fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json", ...(with_token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
}

async function call(path: string, args: unknown[] = []): Promise<unknown> {
  const response = await post(path, args);
  if (!response.ok) throw new Error(`${path} answered ${response.status}: ${await response.text()}`);
  const text = await response.text();
  return text === "" ? undefined : JSON.parse(text);
}

async function mcp_raw(method: string, params: unknown = {}): Promise<Record<string, unknown>> {
  const response = await fetch(`${base}/api/mcp`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const text = await response.text();
  const data = /^data: (.+)$/m.exec(text)?.[1] ?? text;
  return (JSON.parse(data) as { result: Record<string, unknown> }).result;
}

// The endpoint's calls as though each were its own tool.
const mcp = through_search(mcp_raw);

beforeAll(async () => {
  const port = await free_port();
  base = `http://127.0.0.1:${port}`;
  const config = join(folder, "config.json");
  writeFileSync(config, JSON.stringify({ database: join(folder, "data", "dev.db"), backups_folder: join(folder, "backups"), stages_folder: join(folder, "stages") }));
  const admins = join(folder, "admins");
  writeFileSync(admins, `root:${hash_password(password)}\n`);
  const env = { PATH: process.env.PATH ?? "", HOME: folder, X_DEV_CONFIG: config, X_DEV_PASSWORD_HASH_FILE: admins, X_DEV_HOST: "127.0.0.1", X_DEV_PORT: String(port), X_DEV_DECLARED_FILE: "" };
  server = spawn(process.execPath, ["src/server/main.ts"], { env, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout!.on("data", (chunk: Buffer) => void (output += chunk.toString()));
  server.stderr!.on("data", (chunk: Buffer) => void (output += chunk.toString()));
  await until(async () => {
    if (server.exitCode !== null) throw new Error(`the server stopped: ${output}`);
    return fetch(`${base}/api/me`).then(() => true, () => false);
  });
  const login = await fetch(`${base}/api/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "root", password, device: "tests" }) });
  token = ((await login.json()) as { token: string }).token;
}, 30_000);

afterAll(() => {
  if (server.exitCode === null && server.pid) process.kill(server.pid, "SIGKILL");
  rmSync(folder, { recursive: true, force: true });
});

// ── Tests ────────────────────────────────────────────────────────────────────

describe("the server process", () => {
  it("signs a device in with a token of X-Dev's own, and refuses calls without one", async () => {
    expect(token).toMatch(/^xf_/);
    expect((await post("/api/call/get_settings", [], false)).status).toBe(401);
  });

  it("answers the page's calls on the database the config names", async () => {
    const id = await call("/api/call/save_item", [{ title: "Board", repository: "x-tech-laboratories/X-Dev" }]);
    expect(((await call("/api/call/list_items", [false])) as { id: string }[]).map((item) => item.id)).toContain(id);
    expect(existsSync(join(folder, "data", "dev.db"))).toBe(true);
  });

  it("keeps the stage files in the folder the config names, for the owner", async () => {
    await call(`${paths.stages}add_default_stages`);
    expect(((await call(`${paths.stages}list_stages`)) as { stages: { id: string }[] }).stages.map((stage) => stage.id)).toContain("plan");
    expect(existsSync(join(folder, "stages", "stage-plan.md"))).toBe(true);
  });

  it("tells the owner's page it may change stages and webhooks, but runs no agents", async () => {
    // What the page may offer, once /api/abilities, is now the base app's host abilities.
    expect(await call("/api/host/get_host_abilities")).toEqual({ admin: true, tables: ["stages", "github_webhook", "plugin_installs"] });
    expect((await post("/api/runner/get_runner")).status).toBeGreaterThanOrEqual(400);
  });

  it("makes and lists backups in the folder the config names", async () => {
    await call(`${paths.backups}create_backup`);
    expect(((await call(`${paths.backups}list_backups`)) as { name: string }[])[0]!.name).toMatch(/^dev-.*\.db$/);
  });

  it("describes its calls in OpenAPI and offers them as MCP tools, the stage files' among them", async () => {
    const document = (await (await fetch(`${base}/api/openapi.json`, { headers: { authorization: `Bearer ${token}` } })).json()) as { paths: Record<string, unknown> };
    expect(Object.keys(document.paths)).toEqual(expect.arrayContaining(["/api/call/get_item", "/api/stages/list_stages", "/api/github_webhook/get_github_webhook"]));
    const tools = ((await mcp("tools/list")).tools as { name: string }[]).map((tool) => tool.name);
    expect(tools).toEqual(expect.arrayContaining(["save_item", "list_items", "list_stages", "get_github_webhook"]));
    expect(tools).not.toContain("start_run");
  });

  it("sets up GitHub's webhook for the owner and takes deliveries without a session", async () => {
    expect(await call(`${paths.webhook}get_github_webhook`)).toBeTypeOf("object");
    const delivery = await fetch(`${base}/api/github/webhook`, { method: "POST", headers: { "content-type": "application/json", "x-github-event": "ping", "x-hub-signature-256": "sha256=00" }, body: "{}" });
    // Refused for its signature, not for want of a session.
    expect(delivery.status).toBe(401);
    expect(await delivery.text()).toContain("webhook secret");
  });

  it("lets paired devices reach its sync without signing in", async () => {
    expect((await post("/api/sync/peer", {}, false)).status).not.toBe(401);
  });

  it("stops on SIGTERM", async () => {
    server.kill("SIGTERM");
    await until(() => server.exitCode !== null || server.signalCode !== null, 10_000);
    expect(server.exitCode === 0 || server.signalCode === "SIGTERM").toBe(true);
  }, 15_000);
});
