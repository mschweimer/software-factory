import { basename, relative } from "node:path";
import type { Config } from "../config.ts";
import {
  branchesWithPrefix,
  changesOutsideBacklog,
  commitFile,
  currentBranch,
  isModified,
  showFile,
} from "../git.ts";
import { Refusal } from "../model.ts";
import { parseStory, type Story } from "../story.ts";

/** The branch a story gets when it starts: the prefix plus the name of its file. */
export function storyBranch(story: Story, config: Config): string {
  return config.git.branchPrefix + basename(story.file, ".md");
}

/** Stories without a branch live on the base branch, all others on their own branch. */
export function homeBranch(story: Story, config: Config): string {
  return story.meta.branch ?? config.git.baseBranch;
}

export function requireStoryBranch(story: Story, root: string, config: Config): void {
  const wanted = homeBranch(story, config);
  const actual = currentBranch(root);
  if (actual !== wanted) {
    throw new Refusal(
      `${story.meta.id} belongs to branch "${wanted}", but "${actual}" is checked out.`,
    );
  }
}

/** Code must be committed before a story moves on, so that every step is in the history. */
export function requireCommittedCode(root: string): void {
  const changes = changesOutsideBacklog(root);
  if (changes.length > 0) {
    throw new Refusal(`Commit or undo these changes first:\n  ${changes.join("\n  ")}`);
  }
}

/** The message of the commit that records the story in its current state. */
export function backlogCommitMessage(story: Story): string {
  return `chore(backlog): ${story.meta.id} ${story.meta.status}`;
}

/** Commits the story file on the story's own branch. */
export function commitStory(story: Story, root: string, config: Config, message?: string): string {
  requireStoryBranch(story, root, config);
  if (!isModified(root, story.file)) return "Nothing to commit.";
  const text = message ?? backlogCommitMessage(story);
  commitFile(root, story.file, text);
  return `Committed on ${currentBranch(root)}: ${text}`;
}

/** On the base branch a started story still reads "ready"; its branch knows better. */
export function activeVersion(story: Story, root: string, config: Config): Story {
  if (story.meta.status !== "ready" || story.meta.branch) return story;
  const branch = storyBranch(story, config);
  if (!branchesWithPrefix(root, config.git.branchPrefix).includes(branch)) return story;
  const text = showFile(root, branch, relative(root, story.file));
  return text ? parseStory(text, story.file) : story;
}
