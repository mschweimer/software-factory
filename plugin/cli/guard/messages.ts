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

export const CONFIG_DENIED = `${REJECTED} Only the human changes factory.config.json. Tell them what to change and why.`;
