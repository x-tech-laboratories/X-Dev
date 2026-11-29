// @vitest-environment jsdom
import "@x-tech-laboratories/x-app/web/react/test_stubs";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { read_desktop_settings, type DesktopMethods } from "@x-tech-laboratories/x-app/app/protocol";
import type { Client } from "@x-tech-laboratories/x-app/electron/bridge";
import { Dialogs } from "@x-tech-laboratories/x-app/web/react/dialog";

import { app } from "../src/app.ts";
import type { RunnerMethods } from "../src/shared/runs/runner.ts";
import { setting_defaults, type DevMethods } from "../src/shared/store.ts";
import { DevSettings as SettingsView, set_dev_page as set_page_api } from "./helpers/page.tsx";

afterEach(cleanup);

function fake_calls(saved: Record<string, unknown>): Client<DevMethods> {
  return {
    get_settings: vi.fn(async () => ({ ...setting_defaults, ...saved })),
    set_setting: vi.fn(async (key: string, value: unknown) => {
      saved[key] = value;
    }),
  } as unknown as Client<DevMethods>;
}

describe("settings", () => {
  it("shows how long history is kept and saves a change", async () => {
    const calls = fake_calls({});
    set_page_api({ host: "web", calls, on_change: () => () => undefined });
    render(<SettingsView />);

    fireEvent.click(await screen.findByRole("button", { name: "More keep changes for" }));
    await waitFor(() => expect(calls.set_setting).toHaveBeenCalledWith("history_days", 181));
  });

  it("switches each kind of notification on this computer with the desktop app's own settings, and shows none in a browser", async () => {
    const desktop = {
      get_desktop_settings: vi.fn(async () => read_desktop_settings(null, app.desktop_settings)),
      set_desktop_setting: vi.fn(async () => undefined),
      quit_completely: vi.fn(),
      pick_folder: vi.fn(),
      get_data_paths: vi.fn(async () => ({ database: "/home/me/.config/x-dev/dev.db", backups: "/home/me/.config/x-dev/backups" })),
    } as unknown as Client<DesktopMethods>;
    set_page_api({ host: "desktop", calls: fake_calls({}), desktop, on_change: () => () => undefined });
    render(<><SettingsView /><Dialogs /></>);

    fireEvent.click(await screen.findByRole("switch", { name: "A run asked questions" }));
    await waitFor(() => expect(desktop.set_desktop_setting).toHaveBeenCalledWith("notify_run_asked", false));
    expect(screen.getByRole("switch", { name: "A pull request's checks finished" })).toBeTruthy();
    cleanup();

    set_page_api({ host: "web", calls: fake_calls({}), on_change: () => () => undefined });
    render(<SettingsView />);
    await screen.findByRole("button", { name: "More keep changes for" });
    expect(screen.queryByRole("switch", { name: "A run finished" })).toBeNull();
  });
});

describe("runs on a daemon elsewhere", () => {
  it("show the programs and permissions without letting them change", async () => {
    const runner = {
      get_runner: vi.fn(async () => ({ settings: { repositories: {}, permission_mode: "auto", claude_program: "claude", describer_model: "haiku", gh_program: "gh" }, running_run_id: null })),
      get_github: vi.fn(async () => ({ signed_in: false, account: "", problem: "" })),
      set_runner_setting: vi.fn(),
    } as unknown as Client<RunnerMethods>;
    set_page_api({ host: "android", calls: fake_calls({}), runner, on_change: () => () => undefined });
    render(<SettingsView />);

    expect(await screen.findByText("Auto: each action is checked")).toBeTruthy();
    expect(screen.getByLabelText("Claude program")).toHaveProperty("disabled", true);
    expect(screen.getByLabelText("GitHub program")).toHaveProperty("disabled", true);
    expect(screen.getByLabelText("Describing model")).toHaveProperty("disabled", false);
    expect(screen.getByText(/gives a code to enter on GitHub's device page from this device/)).toBeTruthy();
  });
});
