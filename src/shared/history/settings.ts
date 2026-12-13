// How long the history keeps changes, and how Settings shows it: its label, hint and control, drawn by X-App's SettingRows.

import { shown, type SettingSpec } from "@x-tech-laboratories/x-app/settings";

// How many days of changes the history keeps until the user chooses.
export const history_days = 180;

// The row's spec with its default, which an emptied number goes back to.
export const history_shown: Record<string, SettingSpec> = {
  history_days: { default: history_days, ...shown("Keep changes for", { kind: "number", min: 1, unit: "days" }, "Older changes are pruned; each item always keeps its latest.") },
};
