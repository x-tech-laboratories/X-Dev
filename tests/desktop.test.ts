import { describe, expect, it, vi } from "vitest";

import { read_desktop_settings } from "@x-tech-laboratories/x-app/app/protocol";

import { app } from "../src/app.ts";
import { items_label, tray_rows, tray_view } from "../src/main/tray_menu.ts";

// ============================================================================
// Desktop settings
// ============================================================================

const all_on = { show_tray_icon: true, keep_running_in_background: true, start_at_login: true, start_in_tray: false, notify_run_finished: true, notify_run_failed: true, notify_run_asked: true, notify_run_approval: true, notify_run_proposed: true, notify_checks_finished: true };

describe("the desktop settings", () => {
  it("are all on when none were saved, each kind of notice a switch of its own", () => {
    expect(read_desktop_settings(null, app.desktop_settings)).toEqual(all_on);
    expect(app.desktop_settings!.notify_run_approval).toMatchObject({ label: "A run waits for approval" });
  });

  it("keep what was saved and default anything damaged", () => {
    expect(read_desktop_settings({ show_tray_icon: false, start_at_login: "yes", notify_run_failed: false }, app.desktop_settings)).toEqual({ ...all_on, show_tray_icon: false, notify_run_failed: false });
  });
});

// ============================================================================
// Tray menu
// ============================================================================

describe("the tray menu", () => {
  it("counts the open items in words", () => {
    expect(items_label(0)).toBe("0 open items");
    expect(items_label(1)).toBe("1 open item");
    expect(items_label(3)).toBe("3 open items");
  });

  it("shows the open items above the base app's rows, and opens the items from theirs", () => {
    const open = vi.fn();
    const view = tray_view(2, open);
    expect(view.rows.map((row) => (row.kind === "item" ? row.label : "—"))).toEqual(["2 open items"]);
    expect(view.tooltip).toBe("X-Dev\n2 open items");
    for (const row of view.rows) if (row.kind === "item") row.run();
    expect(open).toHaveBeenCalledWith("#/items");
  });

  it("counts the open items on the daemon the window works on", async () => {
    const call = vi.fn(async () => [{ id: "a" }, { id: "b" }, { id: "c" }]);
    const view = await tray_rows({ call, open: vi.fn() });
    expect(call).toHaveBeenCalledWith("list_items", [false]);
    expect(view.tooltip).toBe("X-Dev\n3 open items");
  });
});
