import { runCheckCommands } from "../checks.ts";
import { definitionOfDone, definitionOfReady, demand } from "../gates.ts";
import { unpushedCommits } from "../git.ts";
import { expectState } from "../lifecycle.ts";
import { isState, Refusal, type State } from "../model.ts";
import { requireStoryBranch } from "./branches.ts";
import { type Context, storyArg } from "./context.ts";
import { describe } from "./stories.ts";

/** `factory expect`: the skills' check that a story is where they expect it. */
export function expect(args: string[], context: Context): string {
  const story = storyArg(args[0], context);
  const states = args.slice(1);
  for (const state of states) {
    if (!isState(state)) throw new Refusal(`Unknown state "${state}"`);
  }
  expectState(story, ...(states as State[]));
  requireStoryBranch(story, context.root, context.config);
  return describe(story, context);
}

/** `factory check`: a gate on its own, without moving the story. */
export function check(args: string[], context: Context): string {
  const { root, config } = context;
  const story = storyArg(args[0], context);
  if (args[1] === "dor") {
    demand("Definition of Ready", definitionOfReady(story, config));
    return "Definition of Ready: met";
  }
  if (args[1] === "dod") {
    demand("Definition of Done", definitionOfDone(story, config, runCheckCommands(config, root)));
    return "Definition of Done: met (pull request not included)";
  }
  throw new Refusal('Check must be "dor" or "dod"');
}

/** `factory base-pushed`: unpushed base commits would end up in the pull request. */
export function basePushed(_args: string[], { root, config }: Context): string {
  const base = config.git.baseBranch;
  const count = unpushedCommits(root, base);
  if (count === null) throw new Refusal(`"${base}" does not exist on origin yet. Push it first.`);
  if (count > 0) {
    throw new Refusal(
      `"${base}" has ${count} unpushed commit(s). Push it first, or they end up in the pull request.`,
    );
  }
  return `"${base}" is pushed.`;
}
