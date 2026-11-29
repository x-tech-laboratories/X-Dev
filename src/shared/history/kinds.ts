// The kinds of item X-Dev keeps versions of, through X-App's item history: an item with its stage and status sheet.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { ItemKind, Snapshot } from "@x-tech-laboratories/x-app/app/item_history";

// ── Kinds ────────────────────────────────────────────────────────────────────

const first = (snapshot: Snapshot, table: string) => snapshot[table]?.[0];

export const item_kinds: ItemKind[] = [
  {
    kind: "item",
    label: "Item",
    item_table: "items",
    levels: [{ table: "items", column: "id" }],
    watches: [{ table: "items", item_columns: ["id"] }],
    name_of: (snapshot) => String(first(snapshot, "items")?.title ?? "Item"),
    summary: (snapshot) => {
      const item = first(snapshot, "items");
      return item ? `${String(item.repository)} at ${String(item.stage)}` : "";
    },
  },
];
