import { findStory } from "../backlog.ts";
import type { Config } from "../config.ts";
import type { Story } from "../story.ts";
import { required } from "./args.ts";

/** What every command after `init` works with: the project root and its configuration. */
export interface Context {
  root: string;
  config: Config;
}

/** Takes the arguments after the command name and returns what to print. */
export type Handler = (args: string[], context: Context) => string;

/** The story that a command argument names. */
export function storyArg(value: string | undefined, { root, config }: Context): Story {
  return findStory(root, required(value, "story id"), config.idPrefix);
}
