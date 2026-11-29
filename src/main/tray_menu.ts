// What the tray shows above the base app's Show and Quit rows, worked out apart from Electron: how many items are open,
// which opens the items page.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { AppTrayRows } from "@x-tech-laboratories/x-app/app/desktop";
import type { TrayRow } from "@x-tech-laboratories/x-app/electron/tray";

import type { Item } from "../shared/items/model.ts";

// ── Menu ─────────────────────────────────────────────────────────────────────

export function items_label(count: number): string {
  return count === 1 ? "1 open item" : `${count} open items`;
}

// The open items, which opens the items page, and the tooltip saying how many.
export function tray_view(open_items: number, open: (route: string) => void): { tooltip: string; rows: TrayRow[] } {
  return { tooltip: `X-Dev\n${items_label(open_items)}`, rows: [{ kind: "item", label: items_label(open_items), run: () => open("#/items") }] };
}

// The tray's own rows, read from the daemon the window works on.
export const tray_rows: AppTrayRows = async ({ call, open }) => tray_view(((await call("list_items", [false])) as Item[]).length, open);
