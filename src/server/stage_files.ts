// The stage files: Claude Code agent files named stage-<id>.md in one folder, read and written with their frontmatter,
// keys X-Dev does not know kept as they were, so Claude Code and X-Dev run the same stages.

// ── Imports ──────────────────────────────────────────────────────────────────

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, watch, writeFileSync } from "node:fs";
import { join } from "node:path";

import { frontmatter_list, frontmatter_text, frontmatter_values, parse_frontmatter, write_frontmatter } from "@x-tech-laboratories/x-app/frontmatter";
import type { Document } from "yaml";

import {
  check_stage,
  default_max_proposals,
  done,
  efforts,
  gate_name_now,
  label_of_id,
  sort_stages,
  stage_file_name,
  stage_id_of_file,
  type Effort,
  type Stage,
  type StageInput,
  type StageProblem,
  type StagesMethods,
} from "../shared/stages/model.ts";
import { is_run_mode } from "../shared/runs/modes.ts";
import { default_stages } from "./default_stages.ts";

// ── Reading ──────────────────────────────────────────────────────────────────

interface StageFile {
  frontmatter: Document;
  prompt: string;
}

// A stage file's frontmatter and its prompt, the body after it; throws in plain words when it is not one.
export function parse_stage_file(text: string): StageFile {
  const file = parse_frontmatter(text);
  return { frontmatter: file.frontmatter, prompt: file.body };
}

// Claude Code takes tools as a comma-separated line; a list is read too.
const text_of = frontmatter_text;
const list_of = frontmatter_list;

export function stage_of_file(id: string, file: StageFile): Stage {
  const keys = frontmatter_values({ frontmatter: file.frontmatter, body: file.prompt });
  const effort = text_of(keys.effort);
  const order = Number(keys["x-dev-order"]);
  const max_proposals = Number(keys["x-dev-max-proposals"] ?? default_max_proposals);
  return {
    id,
    label: text_of(keys["x-dev-label"]) || label_of_id(id),
    description: text_of(keys.description),
    order: Number.isFinite(order) ? order : Number.MAX_SAFE_INTEGER,
    next: text_of(keys["x-dev-next"]) || done,
    model: text_of(keys.model),
    effort: efforts.includes(effort as Effort) ? (effort as Effort) : "",
    mode: is_run_mode(keys["x-dev-mode"]) ? keys["x-dev-mode"] : "",
    gates: list_of(keys["x-dev-gates"]).map(gate_name_now),
    max_proposals: Number.isInteger(max_proposals) && max_proposals >= 0 ? max_proposals : default_max_proposals,
    paths: list_of(keys["x-dev-paths"]),
    tools: list_of(keys.tools),
    disallowed_tools: list_of(keys.disallowedTools),
    prompt: file.prompt,
  };
}

// ── Writing ──────────────────────────────────────────────────────────────────

// The file's text with the stage's fields set, every other key and comment kept.
export function write_stage_file(stage: Stage, previous: Document | null): string {
  return write_frontmatter(
    {
      name: `stage-${stage.id}`,
      description: stage.description,
      model: stage.model,
      effort: stage.effort,
      tools: stage.tools.join(", "),
      disallowedTools: stage.disallowed_tools.join(", "),
      "x-dev-label": stage.label,
      "x-dev-order": stage.order,
      "x-dev-next": stage.next,
      "x-dev-gates": stage.gates,
      "x-dev-max-proposals": stage.max_proposals,
      "x-dev-paths": stage.paths,
      "x-dev-mode": stage.mode,
    },
    stage.prompt,
    previous,
  );
}

// ── Folder ───────────────────────────────────────────────────────────────────

export interface StageFilesOptions {
  folder: string;
  // Told when a stage file changed, here or in another program.
  on_change?: () => void;
}

export interface StageFiles {
  methods: StagesMethods;
  // Follows the folder for changes made elsewhere; gives back the function that stops.
  watch: () => () => void;
}

const watch_settle_ms = 300;

export function create_stage_files({ folder, on_change = () => undefined }: StageFilesOptions): StageFiles {
  const path_of = (id: string): string => join(folder, stage_file_name(id));

  function read_all(): { stages: Stage[]; files: Map<string, StageFile>; problems: StageProblem[] } {
    const files = new Map<string, StageFile>();
    const problems: StageProblem[] = [];
    const names = existsSync(folder) ? readdirSync(folder).sort() : [];
    for (const name of names) {
      const id = stage_id_of_file(name);
      if (!id) continue;
      try {
        files.set(id, parse_stage_file(readFileSync(join(folder, name), "utf8")));
      } catch (error) {
        problems.push({ file: name, problem: (error as Error).message });
      }
    }
    const stages = sort_stages([...files].map(([id, file]) => stage_of_file(id, file)));
    return { stages, files, problems };
  }

  // Written beside the file and moved over it, so a reader never sees half a file.
  function write(stage: Stage, previous: Document | null): void {
    mkdirSync(folder, { recursive: true });
    const target = path_of(stage.id);
    const temporary = `${target}.x-dev-saving`;
    writeFileSync(temporary, write_stage_file(stage, previous));
    renameSync(temporary, target);
  }

  // Numbers the stages 1, 2, 3 in the order given, writing only the files whose number changed.
  function renumber(stages: Stage[], files: Map<string, StageFile>): void {
    stages.forEach((stage, index) => {
      if (stage.order !== index + 1) write({ ...stage, order: index + 1 }, files.get(stage.id)?.frontmatter ?? null);
    });
  }

  const methods: StagesMethods = {
    list_stages: () => {
      const { stages, problems } = read_all();
      return { folder, stages, problems };
    },
    get_stage: (id: string) => {
      const found = read_all().stages.find((stage) => stage.id === id);
      if (!found) throw new Error(`no stage ${id}`);
      return found;
    },
    save_stage: (input: StageInput, original_id: string | null) => {
      const { stages, files } = read_all();
      const existing = original_id === null ? undefined : stages.find((stage) => stage.id === original_id);
      if (original_id !== null && !existing) throw new Error(`no stage ${original_id}`);
      const other_ids = stages.map((stage) => stage.id).filter((id) => id !== original_id);
      const checked = check_stage(input, other_ids);
      const order = existing?.order ?? Math.max(0, ...stages.filter((stage) => stage.order !== Number.MAX_SAFE_INTEGER).map((stage) => stage.order)) + 1;
      write({ ...checked, order }, existing ? (files.get(existing.id)?.frontmatter ?? null) : null);
      if (existing && existing.id !== checked.id) {
        rmSync(path_of(existing.id));
        // Stages that came after the old id now come after the new one.
        for (const stage of stages) if (stage.next === existing.id && stage.id !== existing.id) write({ ...stage, next: checked.id }, files.get(stage.id)!.frontmatter);
      }
      on_change();
    },
    delete_stage: (id: string) => {
      const { stages, files } = read_all();
      const stage = stages.find((each) => each.id === id);
      if (!stage) throw new Error(`no stage ${id}`);
      rmSync(path_of(id));
      // A stage that came before it now goes where it went.
      const rest = stages.filter((each) => each.id !== id).map((each) => (each.next === id ? { ...each, next: stage.next } : each));
      for (const each of rest) if (each.next === stage.next && stages.find((old) => old.id === each.id)!.next === id) write(each, files.get(each.id)!.frontmatter);
      renumber(rest, files);
      on_change();
    },
    move_stage: (id: string, delta: -1 | 1) => {
      const { stages, files } = read_all();
      const index = stages.findIndex((stage) => stage.id === id);
      if (index < 0) throw new Error(`no stage ${id}`);
      const target = index + delta;
      if (target < 0 || target >= stages.length) return;
      const moved = [...stages];
      [moved[index], moved[target]] = [moved[target]!, moved[index]!];
      renumber(moved, files);
      on_change();
    },
    add_default_stages: () => {
      const { stages, files } = read_all();
      const present = new Set(stages.map((stage) => stage.id));
      const missing = default_stages.filter((stage) => !present.has(stage.id));
      const unreadable = new Set(missing.filter((stage) => existsSync(path_of(stage.id))).map((stage) => stage.id));
      const to_write = missing.filter((stage) => !unreadable.has(stage.id));
      const start = stages.length;
      to_write.forEach((stage, index) => write({ ...stage, order: start + index + 1 }, null));
      if (to_write.length) {
        renumber([...stages, ...to_write.map((stage, index) => ({ ...stage, order: start + index + 1 }))], files);
        on_change();
      }
      return to_write.length;
    },
  };

  return {
    methods,
    watch: () => {
      mkdirSync(folder, { recursive: true });
      let timer: ReturnType<typeof setTimeout> | undefined;
      const watcher = watch(folder, (_event, name) => {
        if (name !== null && !stage_id_of_file(String(name))) return;
        clearTimeout(timer);
        timer = setTimeout(on_change, watch_settle_ms);
      });
      return () => {
        clearTimeout(timer);
        watcher.close();
      };
    },
  };
}
