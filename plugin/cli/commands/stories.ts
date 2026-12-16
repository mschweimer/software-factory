import { loadStories, nextId, saveStory, storyFile, storyPath } from "../backlog.ts";
import { currentBranch } from "../git.ts";
import { logEvent } from "../lifecycle.ts";
import { isType, Refusal, STATES, TYPES } from "../model.ts";
import { openBoxes, scenarios, section } from "../sections.ts";
import { newStory, type Story, slugify } from "../story.ts";
import { oneOf, parseOptions, required } from "./args.ts";
import { activeVersion, commitStory } from "./branches.ts";
import { type Context, storyArg } from "./context.ts";
import { readTemplate } from "./templates.ts";

/** `factory new`: a draft story from the template of its type. */
export function create(args: string[], { root, config }: Context): string {
  const { values } = parseOptions(args, {
    type: { type: "string" },
    title: { type: "string" },
  });
  const { type } = values;
  const title = values.title?.trim();
  if (!isType(type)) throw new Refusal(`--type must be one of ${TYPES.join(", ")}`);
  if (!title) throw new Refusal("--title is missing");
  if (currentBranch(root) !== config.git.baseBranch) {
    throw new Refusal(`New stories are created on "${config.git.baseBranch}". Switch to it first.`);
  }

  const id = nextId(root, config.idPrefix);
  const file = storyFile(root, `${id}-${slugify(title)}`);
  const story = newStory({ id, title, type, file, body: readTemplate(`${type}.md`) });
  logEvent(story, "created", "Product Owner");
  saveStory(story);
  return `${id} ${storyPath(root, story)}`;
}

/** `factory list`: the backlog by state and priority, optionally filtered. */
export function list(args: string[], { root, config }: Context): string {
  const { values, positionals } = parseOptions(args, {
    json: { type: "boolean" },
    status: { type: "string", multiple: true },
    type: { type: "string", multiple: true },
  });
  const [unexpected] = positionals;
  if (unexpected !== undefined) {
    throw new Refusal(
      `Unexpected argument "${unexpected}". Filter with --status <status> and --type <type>, ` +
        "each of which can be repeated.",
    );
  }
  const statuses = oneOf("--status", values.status, STATES);
  const types = oneOf("--type", values.type, TYPES);
  // Filter after activeVersion: before it, a started story still reads "ready".
  const all = loadStories(root).map((story) => activeVersion(story, root, config));
  const stories = all
    .filter(({ meta }) => matches(statuses, meta.status) && matches(types, meta.type))
    .sort(byStateAndPriority);

  if (values.json) {
    return JSON.stringify(
      stories.map((story) => ({ ...story.meta, file: storyPath(root, story) })),
      null,
      2,
    );
  }
  if (all.length === 0) return "The backlog is empty.";
  if (stories.length === 0) return "No story matches.";
  return formatBoard(stories);
}

/** A filter that was not given matches everything. */
function matches(filter: readonly string[] | undefined, value: string): boolean {
  return !filter || filter.includes(value);
}

function byStateAndPriority(a: Story, b: Story): number {
  return (
    STATES.indexOf(a.meta.status) - STATES.indexOf(b.meta.status) ||
    a.meta.priority - b.meta.priority ||
    a.meta.id.localeCompare(b.meta.id)
  );
}

/** One heading per state with its stories; states without stories are left out. */
function formatBoard(stories: Story[]): string {
  const lines: string[] = [];
  for (const state of STATES) {
    const inState = stories.filter((story) => story.meta.status === state);
    if (inState.length === 0) continue;
    lines.push(`${state} (${inState.length})`);
    for (const { meta } of inState) {
      lines.push(`  ${meta.id}  P${meta.priority}  ${meta.type.padEnd(10)}  ${meta.title}`);
    }
  }
  return lines.join("\n");
}

/** `factory show`: the story with everything an agent needs from the configuration. */
export function show(args: string[], context: Context): string {
  return describe(storyArg(args[0], context), context);
}

export function describe(story: Story, { root, config }: Context): string {
  return JSON.stringify(
    {
      ...story.meta,
      file: storyPath(root, story),
      language: config.language,
      baseBranch: config.git.baseBranch,
      scenarios: scenarios(story).map(({ name }) => name),
      openQuestions: openBoxes(section(story, "Open Questions")),
      definitionOfReady: config.definitionOfReady,
      definitionOfDone: config.definitionOfDone,
      principles: config.principles,
      commands: config.commands,
      maxScenarios: config.limits.maxScenarios,
    },
    null,
    2,
  );
}

/** `factory set`: the few fields that agents and skills may change. */
export function set(args: string[], context: Context): string {
  const story = storyArg(args[0], context);
  const [, field, rawValue] = args;
  const value = required(rawValue, "value");
  switch (field) {
    case "forecast_tokens":
    case "priority":
      if (!/^[1-9]\d*$/.test(value)) throw new Refusal(`${field} must be a positive whole number`);
      story.meta[field] = Number(value);
      break;
    case "pr":
      if (!/^https:\/\/\S+$/.test(value)) throw new Refusal("pr must be an https link");
      story.meta.pr = value;
      break;
    default:
      throw new Refusal(`Field must be forecast_tokens, priority or pr, not "${field ?? ""}"`);
  }
  saveStory(story);
  return `${story.meta.id}: ${field} = ${value}`;
}

/** `factory save`: commits the story file and nothing else. */
export function save(args: string[], context: Context): string {
  const { values, positionals } = parseOptions(args, {
    message: { type: "string", short: "m" },
  });
  const story = storyArg(positionals[0], context);
  return commitStory(story, context.root, context.config, values.message);
}
