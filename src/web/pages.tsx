// X-Dev's page on X-App's base page: the items with their board, the runs, the repositories and the history, with
// X-Dev's own settings.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { App } from "@x-tech-laboratories/x-app/app/define";
import type { AppPages } from "@x-tech-laboratories/x-app/app/web/app_page";
import { HistoryView } from "@x-tech-laboratories/x-app/app/web/item_history";

import { app } from "../app.ts";
import { is_items_layout, ItemsView } from "./items/index.tsx";
import { RepositoriesView } from "./repositories/index.tsx";
import { RunsView } from "./runs/index.tsx";
import { general_sections, pipeline_categories } from "./settings/sections.tsx";

// ── Pages ────────────────────────────────────────────────────────────────────

// The items page's board and list keep the window still and share one view, whose state survives a switch; an item's
// page does neither.
const is_layout = (parts: readonly string[]): boolean => !parts[0] || is_items_layout(parts[0]);

export const dev_pages: AppPages & { app: App } = {
  app,
  pages: [
    { id: "items", label: "Items", view: (parts) => <ItemsView parts={parts} />, view_key: (parts) => (is_layout(parts) ? "" : parts.join("/")) },
    // The board was a page of its own, so its old address opens the items page's board.
    { id: "board", label: "Board", in_sidebar: false, active_as: "items", view: () => <ItemsView parts={["board"]} /> },
    { id: "runs", label: "Runs", view: () => <RunsView /> },
    { id: "repositories", label: "Repositories", view: () => <RepositoriesView /> },
    { id: "history", label: "History", view: () => <HistoryView /> },
  ],
  default_page: "items",
  general_settings: general_sections,
  settings_categories: pipeline_categories,
  use_chrome: (parts) => ({ contained: (parts[0] === "items" || parts[0] === undefined) && is_layout(parts.slice(1)) || parts[0] === "board" }),
  phone_notifications: async () => (await import("@capacitor/local-notifications")).LocalNotifications,
  remote_access_reach: "Phones, browsers and other computers sign in with the owner password below and can start runs here with this computer's rights.",
};
