# Instructions for AI agents

X-Dev takes features and bug fixes through stages, one AI coding agent run per stage. It is a React page that runs in a
browser against its own server or a desktop daemon that lets other devices connect, in Electron with its own daemon or
one on another computer, and on Android in Capacitor on a daemon elsewhere; every daemon's data syncs with the others as paired devices. Read `README.md` first, then `docs/design.md` and `docs/architecture.md`. It follows the
[X-Tech Application Standard](https://x-tech-laboratories.github.io/standards/application/).

## Setup and checks

- `nix-shell nix/shell.nix` (or `nix develop ./nix`) gives Node 24 and an Electron that runs on NixOS; then `npm install`.
- `npm run typecheck`, `npm test` and `npm run lint` must pass before you propose a change.
- While working, run only the tests for what you changed (`npx vitest run tests/<file>`); CI runs the full suite.
- To look at the app, build it and run it under its own Xvfb display with `--mute-audio`, never on the user's screen.

## Rules

- Every feature lives in `src/shared/<feature>/` (store, types, importers) and `src/web/<feature>/` (views, settings);
  `src/app.ts` and `src/web/pages.tsx` only list features. X-Dev runs on X-App's base app: a change the base needs goes
  into X-App, never into a copy here.
- Code in `src/shared/` runs on the server, in the desktop daemon and in the phone's page: no DOM, no `node:` imports.
- A runner call is added to `RunnerMethods` and `runner_method_names` (`src/shared/runs/runner.ts`) and to `runner_api`
  (`src/shared/runs/api.ts`); every host then serves it, the network only to an admin. A call or option that picks a
  program or loosens permissions is refused from elsewhere in `src/server/remote_runner.ts`.
- The desktop app's work goes in `src/daemon`; `src/main` keeps only what needs Electron: the window, the tray and the login entry.
- A store call that only reads is named `list_`, `get_`, `search_`, `lookup_` or `export_`; any other name announces a change.
- Every store call has a spec in `src/shared/<feature>/api.ts` saying what it does and its arguments, so the API and MCP
  offer it too; describe it for someone who has never seen the page.
- A released migration step is never edited; add a new step after it. For a feature on Drizzle, change `schema.ts` and run `npm run db:generate`.
- Queries go through X-App `drizzle` (`drizzle_of(database)`), never an import of `drizzle-orm` itself.
- Use X-App widgets and Halon classes; `app.css` holds layout only and never a colour. A widget two apps could use goes into X-App.
- Tests use a throwaway database (`:memory:` or a temp file), never `dev-data/` or a real profile.
- Comments are one plain line saying what the code does now; names are snake_case, components PascalCase.
- Commit messages follow Conventional Commits and end with an `Assisted-by:` trailer naming the tool.
- When a task is ambiguous, stop and ask rather than guess.

## X-Tech standards

- Follow the [Application Standard](https://x-tech-laboratories.github.io/standards/application/) and the
  [Design Guidelines](https://x-tech-laboratories.github.io/standards/design/), whose source is `src/content/docs/standards/`
  in [x-tech-laboratories.github.io](https://github.com/x-tech-laboratories/x-tech-laboratories.github.io). Ask before
  changing either, since a change applies to every X-app.
- Use [X-App](https://github.com/x-tech-laboratories/X-App) and Halon ([X-Themes](https://github.com/x-tech-laboratories/X-Themes))
  before writing your own code: check the module table in the X-App README first.
- A feature another app could use belongs in X-App, or Halon for styling, with tests and a README row. If that is out
  of reach, add it to the candidates in X-App's `docs/TODO.md`.
