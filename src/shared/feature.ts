// What each part of X-Dev, such as the items, brings to the one database every device keeps, as X-App's base app
// takes it, with the ids and typed queries the features share.

// ── Imports ──────────────────────────────────────────────────────────────────

import { open_drizzle, type Drizzle } from "@x-tech-laboratories/x-app/drizzle";
import type { SqlDatabase } from "@x-tech-laboratories/x-app/sql";

export { define_feature, type Feature, type StoreMethod } from "@x-tech-laboratories/x-app/app/define";

// ── Ids and queries ──────────────────────────────────────────────────────────

// A new id that every device can make on its own without clashing.
export function new_id(): string {
  return crypto.randomUUID();
}

const drizzles = new WeakMap<SqlDatabase, Drizzle>();

// Typed queries on the connection given, made once per connection.
export function drizzle_of(database: SqlDatabase): Drizzle {
  let drizzle = drizzles.get(database);
  if (!drizzle) drizzles.set(database, (drizzle = open_drizzle(database)));
  return drizzle;
}
