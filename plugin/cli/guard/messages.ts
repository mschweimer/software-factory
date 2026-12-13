/** Every denial names the allowed way, so that the agent can go on without asking. */
const REJECTED = "Rejected by the factory guard.";

export const APPROVAL_DENIED =
  `${REJECTED} Only the human approves a story, by typing /factory:approve <id> themselves. ` +
  "Tell them which story waits for their approval.";

export const FRONTMATTER_DENIED =
  `${REJECTED} The frontmatter of a story file belongs to the factory CLI. Use its commands: ` +
  "transition to move a story, set for forecast_tokens, priority and pr, start to begin planning.";

export const LOG_DENIED =
  `${REJECTED} The Log of a story file belongs to the factory CLI, which adds a line on every ` +
  "move. Leave the Log unchanged.";

export const NEW_STORY_DENIED =
  `${REJECTED} Story files are created by the factory CLI, with its command ` +
  "new --type <type> --title <title>.";

export const UNCHECKED_EDIT_DENIED =
  `${REJECTED} This edit of a story file cannot be checked, because old_string does not occur ` +
  "in the file as written. Read the file again and repeat the edit with its exact text.";

export const STORY_SHELL_DENIED =
  `${REJECTED} Shell commands do not write to story files. Change your own sections with the ` +
  "file edit tools, the frontmatter and the Log with the factory CLI.";

export const MERGE_DENIED =
  `${REJECTED} Merging a pull request is the human's decision. Tell them that it is ready; ` +
  "they merge it on the hosting service.";

export function baseBranchDenied(baseBranch: string): string {
  return (
    `${REJECTED} Only the human pushes "${baseBranch}" and merges into it, in their own ` +
    "terminal or on the hosting service. That holds even when they ask for it in chat: " +
    "tell them what is ready instead."
  );
}

export const CONFIG_DENIED = `${REJECTED} Only the human changes factory.config.json. Tell them what to change and why.`;
