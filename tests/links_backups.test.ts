import { describe, expect, it } from "vitest";

import { app_link, route_of_link } from "../src/shared/links.ts";

// ============================================================================
// Links
// ============================================================================

describe("the app's links", () => {
  it("turns a route into a link and back, refusing text that is not one", () => {
    expect(app_link("#/items")).toBe("x-dev://items");
    expect(app_link("runs")).toBe("x-dev://runs");

    expect(route_of_link("x-dev://items/abc/")).toBe("#/items/abc");
    expect(route_of_link("X-DEV://runs")).toBe("#/runs");
    expect(route_of_link("https://example.org")).toBeNull();
  });
});
