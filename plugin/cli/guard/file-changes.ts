import { existsSync, readFileSync } from "node:fs";
import { rawSection } from "../sections.ts";
import { splitFrontmatter } from "../story.ts";
import { type HookInput, isRecord, textField } from "./input.ts";
import {
  CONFIG_DENIED,
  FRONTMATTER_DENIED,
  LOG_DENIED,
  NEW_STORY_DENIED,
  UNCHECKED_EDIT_DENIED,
} from "./messages.ts";
import { protectionOf, resolvePath } from "./paths.ts";

interface Replacement {
  oldText: string;
  newText: string;
  everywhere: boolean;
}

/** Edit, MultiEdit and Write: the reason to deny the change, or null to allow it. */
export function checkFileChange(input: HookInput, root: string): string | null {
  const file = resolvePath(input.cwd, textField(input.tool_input, "file_path"));
  const protection = protectionOf(file, root);
  if (protection === "config") return CONFIG_DENIED;
  if (protection === "story") return checkStoryChange(input, file);
  return null;
}

function checkStoryChange(input: HookInput, file: string): string | null {
  if (!existsSync(file)) return NEW_STORY_DENIED;
  const before = readFileSync(file, "utf8").replaceAll("\r\n", "\n");
  const after = contentAfter(input, before);
  if (after === null) return UNCHECKED_EDIT_DENIED;
  if (frontmatterOf(before) !== frontmatterOf(after)) return FRONTMATTER_DENIED;
  if (logOf(before) !== logOf(after)) return LOG_DENIED;
  return null;
}

/** The file as the tool would leave it, or null when a replacement does not apply literally. */
function contentAfter(input: HookInput, before: string): string | null {
  if (input.tool_name === "Write") return textField(input.tool_input, "content");
  let text: string | null = before;
  for (const replacement of replacementsOf(input)) {
    if (text === null) return null;
    text = applyReplacement(text, replacement);
  }
  return text;
}

function replacementsOf(input: HookInput): Replacement[] {
  if (input.tool_name === "Edit") return [replacementOf(input.tool_input)];
  const edits = input.tool_input.edits;
  if (!Array.isArray(edits)) throw new Error('the tool input has no list "edits"');
  return edits.map((edit: unknown) => {
    if (!isRecord(edit)) throw new Error('an entry of "edits" is not an object');
    return replacementOf(edit);
  });
}

function replacementOf(fields: Record<string, unknown>): Replacement {
  // The Edit tool matches line endings loosely, so the guard compares with LF only.
  return {
    oldText: textField(fields, "old_string").replaceAll("\r\n", "\n"),
    newText: textField(fields, "new_string").replaceAll("\r\n", "\n"),
    everywhere: fields.replace_all === true,
  };
}

function applyReplacement(text: string, { oldText, newText, everywhere }: Replacement) {
  const at = text.indexOf(oldText);
  if (at === -1) return null;
  if (everywhere) return text.split(oldText).join(newText);
  return text.slice(0, at) + newText + text.slice(at + oldText.length);
}

function frontmatterOf(text: string): string | null {
  return splitFrontmatter(text)?.frontmatter ?? null;
}

function logOf(text: string): string | null {
  return rawSection(text, "Log")?.trim() ?? null;
}
