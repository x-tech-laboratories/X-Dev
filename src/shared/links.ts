// Links such as x-dev://items, which open the desktop app on that page from a notification or any other program, on
// X-App's app links.

// ── Imports ──────────────────────────────────────────────────────────────────

import { app_link as link_in, route_of_link as route_in } from "@x-tech-laboratories/x-app/app/links";

// ── Links ────────────────────────────────────────────────────────────────────

export const link_scheme = "x-dev";

// The link to a page, given its route such as "#/items".
export const app_link = (route: string): string => link_in(link_scheme, route);

// The page's route a link names, such as "#/items", or null when the text is not one of the app's links.
export const route_of_link = (text: string): string | null => route_in(link_scheme, text);
