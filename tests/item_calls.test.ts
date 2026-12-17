import { DatabaseSync } from "node:sqlite";

import { describe, expect, it, vi } from "vitest";

import { create_item_calls } from "../src/server/item_calls.ts";
import type { RunnerMethods } from "../src/shared/runs/runner.ts";
import { open_store } from "../src/shared/store.ts";

describe("adding an item", () => {
  it("keeps the item and says why when its issue cannot be linked", async () => {
    const database = new DatabaseSync(":memory:");
    open_store(database);
    const runner = {
      get_runner: () => ({ settings: { repositories: {} } }),
      add_repository: vi.fn(),
      link_issue: vi.fn(async () => {
        throw new Error("gh is not signed in");
      }),
    } as unknown as Pick<RunnerMethods, "get_runner" | "add_repository" | "link_issue">;
    const calls = create_item_calls({ database: () => database, after_write: () => undefined, runner });
    const added = await calls.add_item({ title: "Swimlanes", repository: "owner/repo" });
    expect(added).toMatchObject({ repository: "owner/repo", checkout_added: false, issue: null, problem: "gh is not signed in" });
    expect(added.id).toBeTruthy();
  });
});
