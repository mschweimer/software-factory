import { loadStories, saveStory } from "../backlog.ts";
import { runCheckCommands } from "../checks.ts";
import { definitionOfReady, demand, gateOf } from "../gates.ts";
import { branchExists, commitFile, currentBranch, git } from "../git.ts";
import { expectState, prepareEntry, recordMove, resetRetries } from "../lifecycle.ts";
import { isState, Refusal, type State, TRANSITIONS } from "../model.ts";
import type { Story } from "../story.ts";
import { parseOptions, required } from "./args.ts";
import {
  backlogCommitMessage,
  commitStory,
  homeBranch,
  requireCommittedCode,
  requireStoryBranch,
  storyBranch,
} from "./branches.ts";
import { type Context, storyArg } from "./context.ts";

/** States in which the story's code is written on its branch. */
const STATES_WITH_CODE: readonly State[] = ["planning", "in-progress", "review", "qa"];

/** Why a move is missing from the table, for the states that have their own command. */
const OWN_COMMAND: Partial<Record<State, string>> = {
  ready: " Only a human can make a story ready, with /factory:approve.",
  planning: ' Use "factory start".',
  done: ' Use "factory sync" after the pull request is merged.',
};

/** `factory transition`: one move from the table, through its gate. */
export function transition(args: string[], context: Context): string {
  const { root, config } = context;
  const { values, positionals } = parseOptions(args, {
    by: { type: "string" },
    note: { type: "string" },
  });
  const story = storyArg(positionals[0], context);
  const to = positionals[1];
  const by = required(values.by, "--by <role>");
  const note = values.note?.trim();
  if (!isState(to)) throw new Refusal(`Unknown state "${to ?? ""}"`);
  const from = story.meta.status;

  requireAllowed(story, from, to);
  requireStoryBranch(story, root, config);
  requireLeavable(from, to, note, root);
  const gate = gateOf(from, to);
  demand(
    `${from} → ${to}`,
    gate(story, config, () => runCheckCommands(config, root)),
  );

  prepareEntry(story, to, config);
  recordMove(story, to, by, note);
  const committed = commitMove(story, context);
  return `${story.meta.id}: ${from} → ${to}. ${committed}`;
}

/** A blocked story needs the reason; every other move from a working state needs committed code. */
function requireLeavable(from: State, to: State, note: string | undefined, root: string): void {
  if (to === "blocked") {
    if (!note) {
      throw new Refusal('"blocked" needs --note: what happened, what was tried, what to decide');
    }
  } else if (STATES_WITH_CODE.includes(from)) {
    requireCommittedCode(root);
  }
}

function requireAllowed(story: Story, from: State, to: State): void {
  if (TRANSITIONS[from].includes(to)) return;
  throw new Refusal(
    `${story.meta.id} cannot go from "${from}" to "${to}".${OWN_COMMAND[to] ?? ""} ` +
      `Allowed from here: ${TRANSITIONS[from].join(", ") || "nothing"}.`,
  );
}

/** `factory approve`: the human gate, only through /factory:approve. */
export function approve(args: string[], context: Context): string {
  const { root, config } = context;
  const story = storyArg(args[0], context);
  expectState(story, "awaiting-approval", "blocked");
  requireStoryBranch(story, root, config);
  demand("Definition of Ready", definitionOfReady(story, config));
  resetRetries(story);
  recordMove(story, "ready", "Human");
  const committed = commitMove(story, context);
  return `${story.meta.id} "${story.meta.title}" is approved and ready. ${committed}`;
}

/** `factory start`: creates the story branch and hands the story to the Architect. */
export function start(args: string[], context: Context): string {
  const { root, config } = context;
  const story = storyArg(args[0], context);
  expectState(story, "ready");
  requireStoryBranch(story, root, config);
  requireCommittedCode(root);
  if (!story.meta.branch) {
    const branch = storyBranch(story, config);
    if (branchExists(root, branch)) {
      throw new Refusal(
        `Branch ${branch} already exists. Switch to it, or delete it to start over.`,
      );
    }
    git(root, "switch", "--quiet", "--create", branch);
    story.meta.branch = branch;
  }
  recordMove(story, "planning", "Architect");
  const committed = commitMove(story, context);
  return `${story.meta.id}: planning on branch ${story.meta.branch}. ${committed}`;
}

/**
 * Saves a moved story and commits it on its branch. A failed commit does not undo the move,
 * so the refusal says that the story is already in its new state and how to commit it later.
 */
function commitMove(story: Story, { root, config }: Context): string {
  saveStory(story);
  try {
    return commitStory(story, root, config);
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    const { id, status } = story.meta;
    throw new Refusal(
      `${id} is now in "${status}", but its story file is not committed: ${error.message}\n` +
        `Fix the cause on branch "${homeBranch(story, config)}", then run "factory save ${id}".`,
    );
  }
}

/** `factory sync`: marks the stories whose pull request was merged as done. */
export function sync(_args: string[], { root, config }: Context): string {
  if (currentBranch(root) !== config.git.baseBranch) {
    return `Not on "${config.git.baseBranch}", nothing synced.`;
  }
  // "awaiting-merge" is only ever committed on a story branch, so on the base
  // branch it proves that the pull request was merged.
  const merged = loadStories(root).filter((story) => story.meta.status === "awaiting-merge");
  for (const story of merged) {
    recordMove(story, "done", "Factory");
    saveStory(story);
    commitFile(root, story.file, backlogCommitMessage(story));
  }
  return merged.length === 0
    ? "Nothing to sync."
    : `Done: ${merged.map((story) => story.meta.id).join(", ")}`;
}
