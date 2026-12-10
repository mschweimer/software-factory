import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { isState, isType, Refusal, type State, type StoryType } from "./model.ts";

export const STORIES_DIR = join("backlog", "stories");

export interface Meta {
  id: string;
  title: string;
  type: StoryType;
  status: State;
  priority: number;
  forecast_tokens: number | null;
  actual_tokens: number;
  branch: string | null;
  pr: string | null;
  review_retries: number;
  qa_retries: number;
  created: string;
  updated: string;
}

export interface Story {
  file: string;
  meta: Meta;
  body: string;
}

/** All frontmatter fields, in the order they are written. */
const FIELDS: Record<keyof Meta, "text" | "number"> = {
  id: "text",
  title: "text",
  type: "text",
  status: "text",
  priority: "number",
  forecast_tokens: "number",
  actual_tokens: "number",
  branch: "text",
  pr: "text",
  review_retries: "number",
  qa_retries: "number",
  created: "text",
  updated: "text",
};

/**
 * Frontmatter is a flat subset of YAML, one `key: value` per line. That keeps the
 * plugin free of dependencies, so it runs without npm install or a build.
 */
function parseMeta(text: string): Meta {
  const meta: Record<string, string | number | null> = {
    priority: 3,
    forecast_tokens: null,
    actual_tokens: 0,
    branch: null,
    pr: null,
    review_retries: 0,
    qa_retries: 0,
  };
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    const [, key = "", raw = ""] = /^([a-z_]+):(?: +(.*))?$/.exec(line) ?? [];
    const value = raw.trim();
    const kind = FIELDS[key as keyof Meta];
    if (kind === "text") {
      meta[key] = parseText(value);
    } else if (kind === "number") {
      const empty = key === "forecast_tokens" && value === "null";
      if (!empty && !/^\d+$/.test(value)) {
        throw new Refusal(`"${key}" must be a whole number, not "${value}"`);
      }
      meta[key] = empty ? null : Number(value);
    } else {
      throw new Refusal(`cannot read the line "${line}" in the frontmatter`);
    }
  }
  if (!isState(meta.status)) throw new Refusal(`unknown status "${meta.status ?? ""}"`);
  if (!isType(meta.type)) throw new Refusal(`unknown type "${meta.type ?? ""}"`);
  if (!meta.title) throw new Refusal("the title is missing");
  return meta as unknown as Meta;
}

function parseText(value: string): string | null {
  if (value === "" || value === "null") return null;
  if (!value.startsWith('"')) return value;
  try {
    return String(JSON.parse(value));
  } catch {
    throw new Refusal(`${value} is not a valid quoted text`);
  }
}

export function parseStory(text: string, file: string): Story {
  const name = basename(file);
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text.replaceAll("\r\n", "\n"));
  if (!match) throw new Refusal(`${name}: no frontmatter found`);
  try {
    const meta = parseMeta(match[1] as string);
    if (!name.startsWith(`${meta.id}-`)) {
      throw new Refusal(`file name does not start with its id "${meta.id}"`);
    }
    return { file, meta, body: match[2] as string };
  } catch (error) {
    if (error instanceof Refusal) throw new Refusal(`${name}: ${error.message}`);
    throw error;
  }
}

export function serializeStory({ meta, body }: Story): string {
  const lines = (Object.keys(FIELDS) as (keyof Meta)[]).map((key) =>
    // The title is free text: a quoted JSON string is valid YAML for any content.
    key === "title" ? `title: ${JSON.stringify(meta.title)}` : `${key}: ${meta[key]}`,
  );
  return `---\n${lines.join("\n")}\n---\n${body}`;
}

export function saveStory(story: Story): void {
  story.meta.updated = new Date().toISOString().slice(0, 10);
  writeFileSync(story.file, serializeStory(story));
}

export function loadStories(root: string): Story[] {
  const dir = join(root, STORIES_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".md"))
    .sort()
    .map((name) => {
      const file = join(dir, name);
      return parseStory(readFileSync(file, "utf8"), file);
    });
}

/** Accepts SF-0002 as well as the shorthands sf-2 and 2. */
export function findStory(root: string, query: string, prefix: string): Story {
  const digits = /^(?:([A-Za-z][A-Za-z0-9]*)-)?(\d+)$/.exec(query);
  if (!digits || (digits[1] && digits[1].toUpperCase() !== prefix)) {
    throw new Refusal(`"${query}" is not a story id, expected e.g. ${prefix}-0001`);
  }
  const id = formatId(prefix, Number(digits[2]));
  const story = loadStories(root).find((candidate) => candidate.meta.id === id);
  if (!story) throw new Refusal(`Story ${id} not found in ${STORIES_DIR}`);
  return story;
}

export function formatId(prefix: string, number: number): string {
  return `${prefix}-${String(number).padStart(4, "0")}`;
}

export function slugify(title: string): string {
  const slug = title
    .replaceAll("ß", "ss")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 50)
    .replace(/^-+|-+$/g, "");
  return slug || "story";
}

// --- Markdown sections -------------------------------------------------------

/** Marks the lines that are outside fenced code blocks, so "## x" in code is no heading. */
function outsideFences(lines: string[]): boolean[] {
  let fence: string | null = null;
  return lines.map((line) => {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence === null) {
      if (marker) fence = marker;
      return !marker;
    }
    const closes = marker?.startsWith(fence) && line.trim() === marker;
    if (closes) fence = null;
    return false;
  });
}

function sectionRange(lines: string[], name: string): [start: number, end: number] | null {
  const outside = outsideFences(lines);
  const start = lines.findIndex((line, i) => outside[i] && line.trim() === `## ${name}`);
  if (start === -1) return null;
  const next = lines.findIndex((line, i) => i > start && outside[i] && /^## /.test(line));
  return [start + 1, next === -1 ? lines.length : next];
}

/** Content of a "## name" section without HTML comments, or "" when missing. */
export function section(story: Story, name: string): string {
  const lines = story.body.split("\n");
  const range = sectionRange(lines, name);
  if (!range) return "";
  return lines
    .slice(...range)
    .join("\n")
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim();
}

/** Appends text at the end of a section and creates the section when missing. */
export function appendToSection(story: Story, name: string, text: string): void {
  const lines = story.body.trimEnd().split("\n");
  const range = sectionRange(lines, name);
  if (!range) {
    story.body = `${lines.join("\n")}\n\n## ${name}\n\n${text}\n`;
    return;
  }
  const [start, end] = range;
  const content = lines.slice(start, end).join("\n").trim();
  // Log entries form one list; everything else gets a blank line in between.
  const gap = text.startsWith("- ") ? "\n" : "\n\n";
  const merged = content ? `${content}${gap}${text}` : text;
  const after = lines.slice(end).join("\n");
  story.body = `${lines.slice(0, start).join("\n")}\n\n${merged}\n${after ? `\n${after}\n` : ""}`;
}

export interface Checkbox {
  done: boolean;
  text: string;
}

export function checkboxes(text: string): Checkbox[] {
  return [...text.matchAll(/^\s*[-*] \[([ xX])\] (.*)$/gm)].map((match) => ({
    done: match[1] !== " ",
    text: (match[2] as string).trim(),
  }));
}

/** Is there a ticked checkbox for `label`, optionally followed by " — evidence"? */
export function isTicked(text: string, label: string): boolean {
  return checkboxes(text).some((box) => {
    if (!box.done) return false;
    const plain = box.text.replace(/[*`]/g, "");
    const wanted = label.replace(/[*`]/g, "").trim();
    return plain.startsWith(wanted) && /^\s*($|[—–:-])/.test(plain.slice(wanted.length));
  });
}

export interface Scenario {
  name: string;
  complete: boolean;
}

export function scenarios(story: Story): Scenario[] {
  const criteria = section(story, "Acceptance Criteria");
  const found: Scenario[] = [];
  for (const block of criteria.matchAll(/```gherkin\n([\s\S]*?)```/g)) {
    for (const part of (block[1] as string).split(/^\s*Scenario(?: Outline)?:/m).slice(1)) {
      const [name = "", ...steps] = part.split("\n");
      const text = steps.join("\n");
      found.push({
        name: name.trim(),
        complete: /^\s*When /m.test(text) && /^\s*Then /m.test(text),
      });
    }
  }
  return found;
}

// --- Review and QA rounds ----------------------------------------------------

/**
 * The CLI opens a fresh round when a story enters review or QA. A verdict from an
 * earlier round can therefore never pass a later gate.
 */
export function openRound(story: Story, name: "Review" | "QA Report"): void {
  const rounds = section(story, name).match(/^### Round \d+/gm)?.length ?? 0;
  appendToSection(story, name, `### Round ${rounds + 1}`);
}

export function latestRound(story: Story, name: "Review" | "QA Report"): string {
  return (
    section(story, name)
      .split(/^### Round \d+.*$/m)
      .slice(1)
      .at(-1)
      ?.trim() ?? ""
  );
}

export function verdict(round: string): string | null {
  return /^\*\*Verdict:\*\*\s*([a-z-]+)\s*$/m.exec(round)?.[1] ?? null;
}
