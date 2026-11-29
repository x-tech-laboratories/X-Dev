// Starts the X-Dev web server on the database the config names, with the stage files and GitHub's webhook beside the calls.

import { run_server } from "@x-tech-laboratories/x-app/app/server";

import { app } from "../app.ts";
import { dev_routes, dev_services } from "./services.ts";

await run_server(app, { web_folder: new URL("../../out/web", import.meta.url), services: dev_services, routes: dev_routes, env: { X_DEV_DECLARED_FILE: "", ...process.env } });
