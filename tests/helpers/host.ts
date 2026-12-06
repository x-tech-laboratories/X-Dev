// An X-Dev host as X-App's base app builds one, in this process on a throwaway database: the web server, or a desktop
// daemon that lets other devices connect, its host tables answered by the tables a test hands in or by X-Dev's own
// services, with an admin and a plain user signed in by token.

import { DatabaseSync } from "node:sqlite";

import type { FastifyInstance, InjectOptions } from "fastify";

import type { HostKind } from "@x-tech-laboratories/x-app/app/define";
import { build_server } from "@x-tech-laboratories/x-app/app/server";
import type { HostContext, HostServices, ServedTable } from "@x-tech-laboratories/x-app/app/services";
import { AccountStore } from "@x-tech-laboratories/x-app/server/account_store";
import { EventStream } from "@x-tech-laboratories/x-app/server/events";
import { hash_password } from "@x-tech-laboratories/x-app/server/passwords";

import { app } from "../../src/app.ts";
import { dev_routes, dev_services } from "../../src/server/services.ts";
import { bind_methods } from "../../src/shared/store.ts";
import { temp_folder } from "@x-tech-laboratories/x-app/test_helpers";

export const password = "a long enough password";

// Stands in for backups, which these tests never take.
export const no_backups = {
  list_backups: async () => [],
  create_backup: async () => ({ name: "", taken_at: "", is_automatic: false, size_bytes: 0 }),
  restore_backup: async () => undefined,
  remove_backup: async () => undefined,
  get_backup_schedule: () => ({ automatic: true, to_keep: 14 }),
  set_backup_schedule: () => undefined,
};

// What the host's services are given, on the database and folder given, the notices kept in a list.
export function host_context(database: DatabaseSync, kind: HostKind, profile: string, config: Record<string, unknown> = {}) {
  const changes = new EventStream();
  const notices: unknown[] = [];
  const context: HostContext = {
    kind,
    database: () => database,
    profile,
    device_name: "X-Dev in tests",
    config,
    plugins_folder: null,
    declared_file: "",
    config_file: null,
    declared_tokens: () => [],
    reread_declared_tokens: () => undefined,
    files: null,
    announce: (client_id) => changes.announce_change(client_id),
    wrote: () => {
      app.record_writes(database);
      changes.announce_change();
    },
    emit: (event, data) => changes.send(JSON.stringify(data), { event }),
    side_database: () => new DatabaseSync(":memory:"),
    back_up: async () => undefined,
    window_in_front: () => false,
    icon_path: null,
    notify: (notice) => void notices.push(notice),
    withdraw: () => undefined,
  };
  return { context, changes, notices };
}

export interface TestHostOptions {
  kind?: HostKind;
  // The host tables' answers by name; X-Dev's own services, on a throwaway stages folder, unless given.
  tables?: Record<string, ServedTable>;
  // What X-Dev's routes take from the services beside the tables, such as GitHub's webhooks.
  own?: unknown;
  https?: { cert: Buffer; key: Buffer };
  web_folder?: string;
  sync?: Parameters<typeof build_server>[1]["sync"];
  backup_methods?: Parameters<typeof build_server>[1]["backup_methods"];
  // The database the host works on, already open; a new one in memory unless given.
  database?: DatabaseSync;
}

export type TestHost = Awaited<ReturnType<typeof build_test_host>>;

export async function build_test_host(options: TestHostOptions = {}) {
  const kind = options.kind ?? "server";
  const profile = temp_folder("host");
  const database = options.database ?? new DatabaseSync(":memory:");
  if (!options.database) app.open_store(database);
  const { context, changes, notices } = host_context(database, kind, profile, { stages_folder: `${profile}/stages` });
  const services: HostServices = options.tables ? { tables: options.tables, own: options.own, stop: () => undefined } : await dev_services(context);
  const accounts = new AccountStore({ database: new DatabaseSync(":memory:"), app_name: app.name, token_prefix: "xf", declared: new Map([["root", hash_password(password)]]) });
  accounts.create_user({ name: "guest", role: "user", access: null, password });
  const server: FastifyInstance = await build_server(app, { database: () => database, accounts, web_folder: options.web_folder ?? "/nonexistent", changes, backup_methods: options.backup_methods ?? no_backups, kind, ...(options.sync ? { sync: options.sync } : {}), services: () => services, routes: dev_routes, ...(options.https ? { https: options.https } : {}) });
  const token_of = async (name: string, device = "tests") => (await server.inject({ method: "POST", url: "/api/login", payload: { name, password, device } })).json().token as string;
  const admin_token = await token_of("root");
  const as = (token: string) => (request: InjectOptions) => server.inject({ ...request, headers: { ...request.headers, authorization: `Bearer ${token}` } });
  return {
    server,
    database,
    changes,
    notices,
    services,
    store: bind_methods(() => database, () => changes.announce_change()),
    admin_token,
    admin: as(admin_token),
    user: as(await token_of("guest", "laptop")),
    stop: async () => {
      await server.close();
      await services.stop();
      database.close();
    },
  };
}
