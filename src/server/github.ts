// GitHub through the gh program the user is signed into, on X-App's github_cli, so X-Dev never holds a token: each call
// takes the gh program the runner's settings name, as the runner, the GitHub sync, the gates and the webhooks call it.

// ── Imports ──────────────────────────────────────────────────────────────────

import { best_title_match, github_cli, type HookConfig, type IssueEdit, type IssueRequest } from "@x-tech-laboratories/x-app/agent/github";

export { type HookConfig, type IssueEdit, type IssueRequest, type IssueState, type PullRequestFound } from "@x-tech-laboratories/x-app/agent/github";

// ── Calls ────────────────────────────────────────────────────────────────────

const gh = (program: string) => github_cli({ program });

export const github_account = (program = "gh") => gh(program).account();
export const start_github_sign_in = (program: string, on_done: (signed_in: boolean) => void) => gh(program).start_sign_in(on_done);
export const github_sign_out = (account: string, program = "gh") => gh(program).sign_out(account);

// The open issue whose title is most like the one given, or null when none is close enough.
export const best_match = (title: string, issues: { number: number; title: string }[]) => best_title_match(title, issues);

export const find_or_open_issue = (request: IssueRequest, program = "gh") => gh(program).find_or_open_issue(request);
export const view_issue = (repository: string, number: number, program = "gh") => gh(program).view_issue(repository, number);
export const ensure_labels = (repository: string, names: string[], program = "gh") => gh(program).ensure_labels(repository, names);
export const edit_issue = (repository: string, number: number, edit: IssueEdit, program = "gh") => gh(program).edit_issue(repository, number, edit);
export const post_comment = (repository: string, number: number, body: string, program = "gh") => gh(program).post_comment(repository, number, body);
export const update_comment = (repository: string, id: number, body: string, program = "gh") => gh(program).update_comment(repository, id, body);
export const close_issue = (repository: string, number: number, program = "gh") => gh(program).close_issue(repository, number);
export const find_pull_request = (repository: string, branch: string, program = "gh") => gh(program).find_pull_request(repository, branch);
export const view_pull_request = (repository: string, number: number, program = "gh") => gh(program).view_pull_request(repository, number);
export const read_checks = (repository: string, number: number, program = "gh") => gh(program).read_checks(repository, number);
export const register_hook = (repository: string, hook: HookConfig, program = "gh") => gh(program).register_hook(repository, hook);
