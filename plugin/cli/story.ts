import { basename } from "node:path";
import { isState, isType, Refusal, type State, type StoryType } from "./model.ts";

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
      meta[key] = parseNumber(key, value);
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

/** Only the forecast may be unknown: it is set during refinement. */
function parseNumber(key: string, value: string): number | null {
  if (key === "forecast_tokens" && value === "null") return null;
  if (!/^\d+$/.test(value)) throw new Refusal(`"${key}" must be a whole number, not "${value}"`);
  return Number(value);
}

/** The frontmatter between its "---" lines and the body after it, or null without frontmatter. */
export function splitFrontmatter(text: string): { frontmatter: string; body: string } | null {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text.replaceAll("\r\n", "\n"));
  return match ? { frontmatter: match[1] as string, body: match[2] as string } : null;
}

export function parseStory(text: string, file: string): Story {
  const name = basename(file);
  const parts = splitFrontmatter(text);
  if (!parts) throw new Refusal(`${name}: no frontmatter found`);
  try {
    const meta = parseMeta(parts.frontmatter);
    if (!name.startsWith(`${meta.id}-`)) {
      throw new Refusal(`file name does not start with its id "${meta.id}"`);
    }
    return { file, meta, body: parts.body };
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

/** A new story in "draft" with default values. */
export function newStory({ id, title, type, file, body }: NewStory): Story {
  const today = new Date().toISOString().slice(0, 10);
  return {
    file,
    meta: {
      id,
      title,
      type,
      status: "draft",
      priority: 3,
      forecast_tokens: null,
      actual_tokens: 0,
      branch: null,
      pr: null,
      review_retries: 0,
      qa_retries: 0,
      created: today,
      updated: today,
    },
    body,
  };
}

interface NewStory {
  id: string;
  title: string;
  type: StoryType;
  file: string;
  body: string;
}

export function formatId(prefix: string, number: number): string {
  return `${prefix}-${String(number).padStart(4, "0")}`;
}

/** Accepts SF-0002 as well as the shorthands sf-2 and 2. */
export function normalizeId(query: string, prefix: string): string {
  const digits = /^(?:([A-Za-z][A-Za-z0-9]*)-)?(\d+)$/.exec(query);
  if (!digits || (digits[1] && digits[1].toUpperCase() !== prefix)) {
    throw new Refusal(`"${query}" is not a story id, expected e.g. ${prefix}-0001`);
  }
  return formatId(prefix, Number(digits[2]));
}

/** The sequence number of an id: 7 for SF-0007. */
export function idNumber(id: string): number {
  return Number(id.split("-").at(-1));
}

export function slugify(title: string): string {
  const slug = title
    .replaceAll("ß", "ss")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // the accents that NFD split off their letters
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 50)
    .replace(/^-+|-+$/g, "");
  return slug || "story";
}
