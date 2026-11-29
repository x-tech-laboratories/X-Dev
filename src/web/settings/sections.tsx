// X-Dev's own settings beside the base app's: the stages, GitHub, webhooks and runs under Pipeline, and how long the
// history keeps changes under General.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { PageSettingsProps } from "@x-tech-laboratories/x-app/app/web/app_page";
import { NumberField } from "@x-tech-laboratories/x-app/web/react/controls";
import { SettingRow, type SettingsCategory, type SettingsSection } from "@x-tech-laboratories/x-app/web/react/layout";

import { history_days } from "../../app.ts";
import { page } from "../api.ts";
import { GitHubSettings, RunSettings } from "../stages/RunnerSettings.tsx";
import { StagesSettings } from "../stages/StagesSettings.tsx";
import { WebhookSettings } from "../webhooks/WebhookSettings.tsx";

// ── Pipeline ─────────────────────────────────────────────────────────────────

// The stages wherever the page reaches their files, and the runner wherever the daemon runs the agents.
export function pipeline_categories(): SettingsCategory[] {
  const { stages, runner, github_webhook, daemon_is_here } = page();
  // GitHub's webhooks wherever the host takes them and the user is an admin, with or without a runner.
  const webhook_section: SettingsSection[] = github_webhook ? [{ id: "webhooks", heading: "Webhooks", hint: "Let GitHub tell X-Dev at once when a pull request, its checks or an issue change, instead of waiting for the next poll.", content: <WebhookSettings webhooks={github_webhook} runner={runner} /> }] : [];
  const sections: SettingsSection[] = [
    ...(stages ? [{ id: "stages", heading: "Stages", hint: "The steps every item goes through, in order, each run by an agent on its own model.", content: <StagesSettings stages_client={stages} /> }] : []),
    ...(runner
      ? [
          { id: "github", heading: "GitHub", hint: "The account issues are found and opened with.", content: <GitHubSettings runner={runner} /> },
          ...webhook_section,
          { id: "runs", heading: "Runs", hint: daemon_is_here ? "How this computer runs each stage's agent." : "How the computer that holds the checkouts runs each stage's agent.", content: <RunSettings runner={runner} is_here={daemon_is_here === true} /> },
        ]
      : webhook_section),
  ];
  return sections.length ? [{ heading: "Pipeline", sections }] : [];
}

// ── General ──────────────────────────────────────────────────────────────────

export function general_sections({ settings, set_setting }: PageSettingsProps): SettingsSection[] {
  return [
    {
      id: "history",
      heading: "History",
      hint: "Every change to an item is kept, to look back on or restore under History.",
      content: (
        <SettingRow label="Keep changes for" hint="Older changes are pruned; each item always keeps its latest.">
          <NumberField label="Keep changes for" bare unit="days" min={1} value={Number(settings.history_days ?? history_days)} on_change={(days) => void set_setting("history_days", days ?? history_days)} />
        </SettingRow>
      ),
    },
  ];
}
