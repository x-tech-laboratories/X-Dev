// X-Dev's page in tests on X-App's base page: the page's api set from the calls and host tables a test hands in, and
// the whole app as the base page draws it.

import type { PageApi } from "@x-tech-laboratories/x-app/app/protocol";
import { AppView } from "@x-tech-laboratories/x-app/app/web/app_page";
import { set_page_api } from "@x-tech-laboratories/x-app/app/web/page";
import { SettingsView } from "@x-tech-laboratories/x-app/app/web/settings_page";

import { dev_pages } from "../../src/web/pages.tsx";

type Table = NonNullable<PageApi["tables"]>[string];

// The page's api with X-Dev's host tables named as the views read them, each left out where not given.
export type DevPageInput = Partial<Omit<PageApi, "tables">> & Pick<PageApi, "host"> & { calls: unknown; stages?: unknown; runner?: unknown; github_webhook?: unknown };

export function set_dev_page({ stages, runner, github_webhook, ...rest }: DevPageInput): void {
  const tables = Object.fromEntries(Object.entries({ stages, runner, github_webhook }).filter(([, table]) => table !== undefined)) as Record<string, Table>;
  set_page_api({ device: null, backups: null, on_change: () => () => undefined, ...rest, calls: rest.calls as PageApi["calls"], tables } as PageApi);
}

export function DevApp() {
  return <AppView pages={dev_pages} />;
}

// The Settings page as the base page draws it with X-Dev's own sections.
export function DevSettings() {
  return <SettingsView pages={dev_pages} />;
}
