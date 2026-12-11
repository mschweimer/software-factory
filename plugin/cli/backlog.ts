import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { Refusal } from "./model.ts";
import {
  formatId,
  idNumber,
  normalizeId,
  parseStory,
  type Story,
  serializeStory,
} from "./story.ts";

/** Where the story files live, relative to the project root. */
export const STORIES_DIR = join("backlog", "stories");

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

export function findStory(root: string, query: string, prefix: string): Story {
  const id = normalizeId(query, prefix);
  const story = loadStories(root).find((candidate) => candidate.meta.id === id);
  if (!story) throw new Refusal(`Story ${id} not found in ${STORIES_DIR}`);
  return story;
}

export function saveStory(story: Story): void {
  story.meta.updated = new Date().toISOString().slice(0, 10);
  mkdirSync(dirname(story.file), { recursive: true });
  writeFileSync(story.file, serializeStory(story));
}

/** The id after the highest one in the backlog. */
export function nextId(root: string, prefix: string): string {
  const numbers = loadStories(root).map((story) => idNumber(story.meta.id));
  return formatId(prefix, Math.max(0, ...numbers) + 1);
}

export function storyFile(root: string, name: string): string {
  return join(root, STORIES_DIR, `${name}.md`);
}

/** The story file relative to the project root, with forward slashes on every system. */
export function storyPath(root: string, story: Story): string {
  return relative(root, story.file).replaceAll("\\", "/");
}
