// Starts the page on whichever host it runs, the desktop app, the phone app or a browser, through X-App's base page.

import "./app.css";
import { render_app } from "@x-tech-laboratories/x-app/app/web/app_page";

import { dev_pages } from "./pages.tsx";

void render_app(dev_pages);
