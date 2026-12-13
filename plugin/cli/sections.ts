import type { Story } from "./story.ts";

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

/** Content of a "## name" section in Markdown text as written, or null when missing. */
export function rawSection(markdown: string, name: string): string | null {
  const lines = markdown.replaceAll("\r\n", "\n").split("\n");
  const range = sectionRange(lines, name);
  return range ? lines.slice(...range).join("\n") : null;
}

/** Content of a "## name" section without HTML comments, or "" when missing. */
export function section(story: Story, name: string): string {
  return (rawSection(story.body, name) ?? "").replace(/<!--[\s\S]*?-->/g, "").trim();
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

// --- Checkboxes and scenarios ------------------------------------------------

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

/** The texts of the boxes that are not ticked yet. */
export function openBoxes(text: string): string[] {
  return checkboxes(text)
    .filter((box) => !box.done)
    .map((box) => box.text);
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

export type RoundSection = "Review" | "QA Report";

/**
 * The CLI opens a fresh round when a story enters review or QA. A verdict from an
 * earlier round can therefore never pass a later gate.
 */
export function openRound(story: Story, name: RoundSection): void {
  const rounds = section(story, name).match(/^### Round \d+/gm)?.length ?? 0;
  appendToSection(story, name, `### Round ${rounds + 1}`);
}

export function latestRound(story: Story, name: RoundSection): string {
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
