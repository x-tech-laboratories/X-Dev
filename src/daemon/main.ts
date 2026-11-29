// Starts the desktop app's daemon on the database and socket the window names, with the stage files, the runner and
// GitHub's webhook beside the calls.

import { run_daemon } from "@x-tech-laboratories/x-app/app/daemon";

import { app } from "../app.ts";
import { dev_routes, dev_services } from "../server/services.ts";

await run_daemon(app, process.env, { services: dev_services, routes: dev_routes });
