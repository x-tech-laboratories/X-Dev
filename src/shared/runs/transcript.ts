// A run's transcript on X-App's agent transcripts: the same steps, and X-Dev's own words for who wrote a user step and
// for allowing a tool for the rest of the run, which X-App calls the session.

// ── Imports ──────────────────────────────────────────────────────────────────

import { close_open_blocks as close_agent_blocks, read_transcript as read_agent_transcript, type PermissionDecision, type Transcript } from "@x-tech-laboratories/x-app/agent_transcript";

export * from "@x-tech-laboratories/x-app/agent_transcript";

// ── Words ────────────────────────────────────────────────────────────────────

// Who wrote a user step: the stage's input, the user's interjection, or their answers.
export type UserRole = "input" | "interjection" | "answers";

// How the user answered a tool call the run asked about, as the runner's calls and MCP take it.
export type RunPermissionDecision = "allowed" | "allowed_for_run" | "denied";

// The answer as the transcript keeps it: allowing for the run is allowing for its session.
export function stored_decision(decision: RunPermissionDecision): PermissionDecision {
  return decision === "allowed_for_run" ? "allowed_for_session" : decision;
}

// ── Reading ──────────────────────────────────────────────────────────────────

// A stored transcript, its older allowed_for_run answers read as allowed for the session.
export function read_transcript(text: string): Transcript {
  const transcript = read_agent_transcript(text);
  for (const entry of transcript.entries) {
    if (entry.kind === "permission" && (entry.decision as string | undefined) === "allowed_for_run") entry.decision = "allowed_for_session";
  }
  return transcript;
}

// Ends what the session left open, a tool call still waiting refused as the run ended.
export function close_open_blocks(transcript: Transcript): void {
  const waiting = new Set(transcript.entries.filter((entry) => entry.kind === "permission" && !entry.decision));
  close_agent_blocks(transcript);
  for (const entry of waiting) if (entry.kind === "permission") entry.message = "The run ended first.";
}
