import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterEach, describe, expect, it, vi } from "vitest";

import { mcp_tools } from "@x-tech-laboratories/x-app/app/host_tables";
import { create_local_mcp, type LocalMcp } from "@x-tech-laboratories/x-app/electron/mcp";

import { app as dev_app } from "../src/app.ts";
import { remote_runner } from "../src/server/remote_runner.ts";
import { create_run_tools, type RunTools } from "../src/server/run_tools.ts";
import { create_runner, type Runner } from "../src/server/runner.ts";
import { create_stage_files } from "../src/server/stage_files.ts";
import { mcp_instructions } from "../src/shared/mcp.ts";
import { runner_api } from "../src/shared/runs/api.ts";
import { stages_api } from "../src/shared/stages/api.ts";
import { bind_methods, dev_api, is_read_only, open_store } from "../src/shared/store.ts";
import { build_test_host, password, type TestHost } from "./helpers/host.ts";
import { through_search } from "./mcp_search.ts";

// Each test runs a real stand-in agent process, which takes longer while the whole suite runs at once.
vi.setConfig({ testTimeout: 30_000 });

const fake_claude = join(import.meta.dirname, "fixtures", "fake_claude.mjs");
const fake_gh = join(import.meta.dirname, "fixtures", "fake_gh.mjs");
let host: TestHost | null = null;
let local: LocalMcp | null = null;
let runner: Runner | null = null;
let run_tools: RunTools | null = null;

afterEach(async () => {
  await host?.stop();
  await local?.stop();
  runner?.stop_current();
  await runner?.idle();
  await run_tools?.stop();
  local = runner = run_tools = null;
  host = null;
});

// A throwaway checkout whose origin names x-tech-laboratories/X-Dev, standing in for the user's own.
function make_checkout(): string {
  const folder = mkdtempSync(join(tmpdir(), "x-dev-checkout-"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: folder, stdio: "ignore" });
  git("init", "-q", "-b", "main");
  git("remote", "add", "origin", "git@github.com:x-tech-laboratories/X-Dev.git");
  writeFileSync(join(folder, "README.md"), "# Test\n");
  git("add", ".");
  git("-c", "user.name=Test", "-c", "user.email=test@example.org", "commit", "-q", "-m", "chore: start");
  return folder;
}

// The daemon's parts with stand-ins for claude and gh, so nothing reaches Claude or GitHub.
async function daemon_parts() {
  const database = new DatabaseSync(":memory:");
  open_store(database);
  const stages = create_stage_files({ folder: mkdtempSync(join(tmpdir(), "x-dev-stages-")) }).methods;
  stages.add_default_stages();
  run_tools = create_run_tools({ database: () => database, after_write: () => undefined, on_asked: (run_id) => runner!.mark_asked(run_id) });
  await run_tools.start();
  runner = create_runner({ database: () => database, stages, run_tools, folder: mkdtempSync(join(tmpdir(), "x-dev-runner-")), after_write: () => undefined });
  runner.methods.set_runner_setting("claude_program", fake_claude);
  runner.methods.set_runner_setting("gh_program", fake_gh);
  return { database, stages, runner };
}

// One MCP request as a client speaking the 2025 protocol sends it, giving back its result.
async function mcp(url: string, headers: Record<string, string>, method: string, params: unknown = {}): Promise<Record<string, unknown>> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const text = await response.text();
  const data = /^data: (.+)$/m.exec(text)?.[1] ?? text;
  return (JSON.parse(data) as { result: Record<string, unknown> }).result;
}

// A tool's answer as the JSON it holds, or its error text.
function answer(result: Record<string, unknown>): { error: boolean; value: unknown } {
  const text = (result.content as { text: string }[])[0]!.text;
  try {
    return { error: result.isError === true, value: JSON.parse(text) };
  } catch {
    return { error: result.isError === true, value: text };
  }
}

async function server_endpoint() {
  const stages = create_stage_files({ folder: mkdtempSync(join(tmpdir(), "x-dev-stages-")) }).methods;
  host = await build_test_host({ kind: "server", tables: { stages: { methods: stages } } });
  const server = host.server;
  await server.listen({ host: "127.0.0.1", port: 0 });
  const base = `http://127.0.0.1:${(server.server.address() as { port: number }).port}`;
  const sign_in = async () => ((await (await fetch(`${base}/api/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password, device: "a session" }) })).json()) as { token: string }).token;
  const session = (await fetch(`${base}/api/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "root", password }) })).headers.get("set-cookie")!.split(";")[0]!;
  const read_only = ((await (await fetch(`${base}/api/account/tokens`, { method: "POST", headers: { "content-type": "application/json", cookie: session }, body: JSON.stringify({ name: "reader", read_only: true }) })).json()) as { token: string }).token;
  const as = (token: string) => through_search((method: string, params?: unknown) => mcp(`${base}/api/mcp`, { authorization: `Bearer ${token}` }, method, params));
  return { owner: as(await sign_in()), reader: as(read_only), anyone: async () => (await fetch(`${base}/api/mcp`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status };
}

// The desktop daemon's MCP on 127.0.0.1, turned on, its runner refusing what only this computer's window may change.
async function local_endpoint() {
  const settings_folder = mkdtempSync(join(tmpdir(), "x-dev-mcp-"));
  const parts = await daemon_parts();
  const services = { tables: { stages: { methods: parts.stages }, runner: { methods: parts.runner.methods, elsewhere: remote_runner(parts.runner.methods) } }, stop: () => undefined };
  const tools = mcp_tools(dev_app, { kind: "desktop", from_network: true, is_admin: () => true }, () => services, () => parts.database, () => undefined);
  local = create_local_mcp({ name: "x-dev", version: "0.0.0", instructions: mcp_instructions, api: tools.api, is_read_only, settings_file: join(settings_folder, "mcp.json"), default_port: 0, call: (method, args) => tools.call(method, args) });
  await local.start();
  return { ...parts, local };
}

// Turns the local endpoint on and gives back a client for it.
async function turn_on(endpoint: LocalMcp) {
  endpoint.methods.set_local_mcp_settings({ enabled: true, port: 0 });
  await endpoint.start();
  const status = await endpoint.methods.get_local_mcp_status();
  return { status, client: through_search((method: string, params?: unknown) => mcp(status.url, {}, method, params)) };
}

describe("the server's MCP endpoint", () => {
  it("offers the data and stage calls but no runner, the reads marked read-only", async () => {
    const { owner } = await server_endpoint();

    const tools = (await owner("tools/list")).tools as { name: string; annotations: { readOnlyHint: boolean } }[];
    const by_name = new Map(tools.map((tool) => [tool.name, tool]));
    // Changing what a device may do is the page's alone, so no MCP client is offered it.
    for (const name of [...Object.keys(dev_api), ...Object.keys(stages_api)].filter((name) => !["set_device_template", "set_device_grant", "remove_device_grant", "unlist_device", "follow_device", "unfollow_device"].includes(name))) expect(by_name.has(name), name).toBe(true);
    for (const name of Object.keys(runner_api)) expect(by_name.has(name), name).toBe(false);
    for (const name of ["list_items", "get_run", "list_stages", "get_stage"]) expect(by_name.get(name)!.annotations.readOnlyHint, name).toBe(true);
    expect(by_name.get("save_stage")!.annotations.readOnlyHint).toBe(false);
  });

  it("lets a read-only token read and nothing else, and refuses no token at all", async () => {
    const { reader, anyone } = await server_endpoint();

    expect(answer(await reader("tools/call", { name: "list_items", arguments: {} })).value).toEqual([]);
    expect(answer(await reader("tools/call", { name: "save_item", arguments: { item: { title: "Nope", repository: "x-tech-laboratories/X-Dev" } } })).error).toBe(true);
    expect(await anyone()).toBe(401);
  });

  it("tells a client to add an item first", () => {
    expect(mcp_instructions).toMatch(/^To add an item, call add_item/);
  });
});

describe("the desktop daemon's local MCP endpoint", () => {
  it("is off until turned on, then listens on 127.0.0.1 alone and adds an item with its issue", async () => {
    const { local: endpoint } = await local_endpoint();
    expect((await endpoint.methods.get_local_mcp_status()).state).toBe("off");

    const { status, client: local_mcp } = await turn_on(endpoint);
    expect(status.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/mcp$/);

    const added = answer(await local_mcp("tools/call", { name: "add_item", arguments: { input: { title: "Swimlanes on the board", repository: make_checkout() } } }));
    expect(added.value).toMatchObject({ repository: "x-tech-laboratories/X-Dev", issue: { number: 42 } });
    const refused = answer(await local_mcp("tools/call", { name: "set_runner_setting", arguments: { key: "claude_program", value: "/bin/sh" } }));
    expect(refused.error).toBe(true);
  });

  it("offers every control, the reads marked read-only and the ones that act on the host saying so", async () => {
    const { client } = await turn_on((await local_endpoint()).local);

    const tools = (await client("tools/list")).tools as { name: string; description: string; annotations: { readOnlyHint: boolean } }[];
    const by_name = new Map(tools.map((tool) => [tool.name, tool]));
    for (const name of [...Object.keys(dev_api), ...Object.keys(stages_api), ...Object.keys(runner_api)].filter((name) => !["set_device_template", "set_device_grant", "remove_device_grant", "unlist_device", "follow_device", "unfollow_device"].includes(name))) expect(by_name.has(name), name).toBe(true);
    for (const name of ["list_items", "get_run", "list_proposals", "list_run_summaries", "get_changes", "get_file_change", "list_stages", "get_stage", "get_runner"]) expect(by_name.get(name)!.annotations.readOnlyHint, name).toBe(true);
    for (const name of ["add_item", "start_run", "answer_run", "discard_run", "save_stage", "add_repository", "override_gate", "send_item_back"]) expect(by_name.get(name)!.annotations.readOnlyHint, name).toBe(false);
    for (const name of ["start_run", "answer_run"]) expect(by_name.get(name)!.description).toContain("starts an AI coding agent");
    expect(by_name.get("discard_run")!.description).toContain("with its user's rights");
  });

  it("adds an item from a checkout's folder as the form does, opening its issue, then runs it and answers its question", async () => {
    const parts = await local_endpoint();
    const { client: owner } = await turn_on(parts.local);
    const checkout = make_checkout();

    const added = answer(await owner("tools/call", { name: "add_item", arguments: { input: { title: "Swimlanes on the board", repository: checkout, body: "One lane per repository. ASK STATUS" } } }));
    expect(added).toMatchObject({ error: false, value: { repository: "x-tech-laboratories/X-Dev", issue: { number: 42, opened: true }, checkout_added: true, problem: "" } });
    const id = (added.value as { id: string }).id;
    const store = bind_methods(() => parts.database, () => undefined);
    expect(store.get_item(id)).toMatchObject({ title: "Swimlanes on the board", repository: "x-tech-laboratories/X-Dev", issue_number: 42, stage: "triage" });

    const run_id = answer(await owner("tools/call", { name: "start_run", arguments: { item_id: id, options: { stage: "plan" } } })).value as string;
    await runner!.idle();
    expect(store.get_run(run_id).state).toBe("waiting");
    expect(answer(await owner("tools/call", { name: "get_run", arguments: { id: run_id } })).value).toMatchObject({ questions: [{ question: "Which board layout?" }] });

    await owner("tools/call", { name: "answer_run", arguments: { run_id, answers: "Lanes" } });
    await runner!.idle();
    expect(store.get_run(run_id)).toMatchObject({ state: "done", answers: "Lanes" });
  });

  it("refuses to loosen permissions or name another program", async () => {
    const { client: owner } = await turn_on((await local_endpoint()).local);

    const refused = answer(await owner("tools/call", { name: "set_runner_setting", arguments: { key: "permission_mode", value: "bypassPermissions" } }));
    expect(refused).toMatchObject({ error: true, value: expect.stringContaining("only from X-Dev on the computer that runs the agents") });
    expect(runner!.methods.get_runner().settings.permission_mode).toBe("auto");
  });
});
