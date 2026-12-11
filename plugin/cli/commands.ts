import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { CONFIG_FILE, type Config, findRoot, loadConfig } from "./config.ts";
import {
  definitionOfDone,
  definitionOfReady,
  type Problems,
  planWritten,
  pullRequestOpened,
  rejected,
  reviewApproved,
  tasksDone,
} from "./gates.ts";
import {
  branchExists,
  branchesWithPrefix,
  changesOutsideBacklog,
  currentBranch,
  git,
  showFile,
  unpushedCommits,
} from "./git.ts";
import { isState, isType, Refusal, STATES, type State, TRANSITIONS, TYPES } from "./model.ts";
import {
  appendToSection,
  checkboxes,
  findStory,
  formatId,
  loadStories,
  openRound,
  parseStory,
  STORIES_DIR,
  type Story,
  saveStory,
  scenarios,
  section,
  slugify,
} from "./story.ts";

export const USAGE = `Usage: factory <command>

  init [--prefix SF]                  Set up backlog and config in the current directory
  new --type <type> --title <title>   Create a draft story (${TYPES.join(", ")})
  list [--status <status>]... [--type <type>]... [--json]
                                      Show the backlog, filtered by status and type
  show <id>                           Story details as JSON
  expect <id> <state>...              Fail unless the story is in one of the states
  set <id> <field> <value>            Set forecast_tokens, priority or pr
  check <id> dor|dod                  Check Definition of Ready or Definition of Done
  transition <id> <state> --by <role> [--note <text>]
  approve <id>                        Human approval; only through /factory:approve
  start <id>                          Create the story branch and begin planning
  base-pushed                         Fail when the base branch has unpushed commits
  save <id> [--message <text>]        Commit the story file
  sync                                Mark merged stories as done
`;

interface Context {
  root: string;
  config: Config;
}

/** Runs one command and returns what to print. Throws Refusal when it is not allowed. */
export function run(argv: string[], cwd: string): string {
  const [command, ...rest] = argv;
  if (!command || command === "help" || command === "--help") return USAGE;
  if (command === "init") return init(rest, cwd);

  const handler = HANDLERS[command];
  if (!handler) throw new Refusal(`Unknown command "${command}"\n\n${USAGE}`);
  const root = findRoot(cwd);
  return handler(rest, { root, config: loadConfig(root) });
}

const HANDLERS: Record<string, (args: string[], context: Context) => string> = {
  new: create,
  list,
  show,
  expect,
  set,
  check,
  transition,
  approve,
  start,
  "base-pushed": basePushed,
  save,
  sync,
};

function init(args: string[], cwd: string): string {
  const { values } = options(args, { prefix: { type: "string" } });
  const prefix = values.prefix ?? "SF";
  if (!/^[A-Z][A-Z0-9]*$/.test(prefix)) {
    throw new Refusal("--prefix must be upper-case letters and digits, e.g. SF");
  }
  const done: string[] = [];
  const config = join(cwd, CONFIG_FILE);
  if (existsSync(config)) {
    done.push(`${CONFIG_FILE} already exists, left unchanged`);
  } else {
    const template = JSON.parse(readFileSync(templatePath(CONFIG_FILE), "utf8"));
    writeFileSync(config, `${JSON.stringify({ ...template, idPrefix: prefix }, null, 2)}\n`);
    done.push(`Created ${CONFIG_FILE}: set the test, lint and typecheck commands there`);
  }
  const stories = join(cwd, STORIES_DIR);
  if (!existsSync(stories)) {
    mkdirSync(stories, { recursive: true });
    copyFileSync(templatePath("backlog-readme.md"), join(cwd, "backlog", "README.md"));
    done.push("Created backlog/");
  }
  return done.join("\n");
}

function create(args: string[], { root, config }: Context): string {
  const { values } = options(args, { type: { type: "string" }, title: { type: "string" } });
  const { type } = values;
  const title = values.title?.trim();
  if (!isType(type)) throw new Refusal(`--type must be one of ${TYPES.join(", ")}`);
  if (!title) throw new Refusal("--title is missing");

  if (currentBranch(root) !== config.git.baseBranch) {
    throw new Refusal(`New stories are created on "${config.git.baseBranch}". Switch to it first.`);
  }
  const numbers = loadStories(root).map((story) => Number(story.meta.id.split("-").at(-1)));
  const id = formatId(config.idPrefix, Math.max(0, ...numbers) + 1);
  const file = join(root, STORIES_DIR, `${id}-${slugify(title)}.md`);
  const today = new Date().toISOString().slice(0, 10);
  const story: Story = {
    file,
    meta: {
      id,
      title,
      type,
      status: "draft",
      priority: 3,
      forecast_tokens: null,
      actual_tokens: 0,
      branch: null,
      pr: null,
      review_retries: 0,
      qa_retries: 0,
      created: today,
      updated: today,
    },
    body: readFileSync(templatePath(`${type}.md`), "utf8").replaceAll("\r\n", "\n"),
  };
  log(story, "created", "Product Owner");
  mkdirSync(join(root, STORIES_DIR), { recursive: true });
  saveStory(story);
  return `${id} ${toPosix(relative(root, file))}`;
}

function list(args: string[], { root, config }: Context): string {
  const { values, positionals } = options(args, {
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
    .filter(
      ({ meta }) =>
        (!statuses || statuses.includes(meta.status)) && (!types || types.includes(meta.type)),
    )
    .sort(
      (a, b) =>
        STATES.indexOf(a.meta.status) - STATES.indexOf(b.meta.status) ||
        a.meta.priority - b.meta.priority ||
        a.meta.id.localeCompare(b.meta.id),
    );
  if (values.json) {
    const rows = stories.map(({ meta, file }) => ({
      ...meta,
      file: toPosix(relative(root, file)),
    }));
    return JSON.stringify(rows, null, 2);
  }
  if (all.length === 0) return "The backlog is empty.";
  if (stories.length === 0) return "No story matches.";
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

function show(args: string[], { root, config }: Context): string {
  const story = findStory(root, required(args[0], "story id"), config.idPrefix);
  return JSON.stringify(
    {
      ...story.meta,
      file: toPosix(relative(root, story.file)),
      language: config.language,
      baseBranch: config.git.baseBranch,
      scenarios: scenarios(story).map(({ name }) => name),
      openQuestions: checkboxes(section(story, "Open Questions"))
        .filter((box) => !box.done)
        .map((box) => box.text),
      definitionOfReady: config.definitionOfReady,
      definitionOfDone: config.definitionOfDone,
      principles: config.principles,
      commands: config.commands,
    },
    null,
    2,
  );
}

function expect(args: string[], { root, config }: Context): string {
  const story = findStory(root, required(args[0], "story id"), config.idPrefix);
  const states = args.slice(1);
  for (const state of states) {
    if (!isState(state)) throw new Refusal(`Unknown state "${state}"`);
  }
  expectState(story, ...(states as State[]));
  requireStoryBranch(story, root, config);
  return show([story.meta.id], { root, config });
}

function set(args: string[], { root, config }: Context): string {
  const story = findStory(root, required(args[0], "story id"), config.idPrefix);
  const value = required(args[2], "value");
  switch (args[1]) {
    case "forecast_tokens":
    case "priority":
      if (!/^[1-9]\d*$/.test(value))
        throw new Refusal(`${args[1]} must be a positive whole number`);
      story.meta[args[1]] = Number(value);
      break;
    case "pr":
      if (!/^https:\/\/\S+$/.test(value)) throw new Refusal("pr must be an https link");
      story.meta.pr = value;
      break;
    default:
      throw new Refusal(`Field must be forecast_tokens, priority or pr, not "${args[1] ?? ""}"`);
  }
  saveStory(story);
  return `${story.meta.id}: ${args[1]} = ${value}`;
}

function check(args: string[], { root, config }: Context): string {
  const story = findStory(root, required(args[0], "story id"), config.idPrefix);
  if (args[1] === "dor") {
    demand("Definition of Ready", definitionOfReady(story, config));
    return "Definition of Ready: met";
  }
  if (args[1] === "dod") {
    demand("Definition of Done", definitionOfDone(story, config, root));
    return "Definition of Done: met (pull request not included)";
  }
  throw new Refusal('Check must be "dor" or "dod"');
}

function transition(args: string[], { root, config }: Context): string {
  const { values, positionals } = options(args, {
    by: { type: "string" },
    note: { type: "string" },
  });
  const story = findStory(root, required(positionals[0], "story id"), config.idPrefix);
  const to = positionals[1];
  const by = required(values.by, "--by <role>");
  const note = values.note?.trim();
  if (!isState(to)) throw new Refusal(`Unknown state "${to ?? ""}"`);

  const from = story.meta.status;
  if (!TRANSITIONS[from].includes(to)) {
    const hints: Partial<Record<State, string>> = {
      ready: " Only a human can make a story ready, with /factory:approve.",
      planning: ' Use "factory start".',
      done: ' Use "factory sync" after the pull request is merged.',
    };
    throw new Refusal(
      `${story.meta.id} cannot go from "${from}" to "${to}".${hints[to] ?? ""} ` +
        `Allowed from here: ${TRANSITIONS[from].join(", ") || "nothing"}.`,
    );
  }
  requireStoryBranch(story, root, config);
  if (to === "blocked") {
    if (!note)
      throw new Refusal('"blocked" needs --note: what happened, what was tried, what to decide');
  } else if (["planning", "in-progress", "review", "qa"].includes(from)) {
    const changes = changesOutsideBacklog(root);
    if (changes.length > 0) {
      throw new Refusal(`Commit or undo these changes first:\n  ${changes.join("\n  ")}`);
    }
  }

  demand(`${from} → ${to}`, gateFor(story, from, to, config, root));

  if (from === "review" && to === "in-progress") countRetry(story, "review", config);
  if (from === "qa" && to === "in-progress") countRetry(story, "qa", config);
  if (to === "review") openRound(story, "Review");
  if (to === "qa") openRound(story, "QA Report");
  move(story, to, by, note);
  return `${story.meta.id}: ${from} → ${to}`;
}

function gateFor(story: Story, from: State, to: State, config: Config, root: string): Problems {
  switch (`${from} ${to}`) {
    case "refinement awaiting-approval":
      return definitionOfReady(story, config);
    case "planning in-progress":
      return planWritten(story);
    case "in-progress review":
      return tasksDone(story);
    case "review qa":
      return reviewApproved(story, config);
    case "review in-progress":
      return rejected(story, "Review");
    case "qa in-progress":
      return rejected(story, "QA Report");
    case "qa awaiting-merge":
      return [...pullRequestOpened(story), ...definitionOfDone(story, config, root)];
    default:
      return [];
  }
}

function countRetry(story: Story, kind: "review" | "qa", config: Config): void {
  const limit = kind === "review" ? config.limits.reviewRetries : config.limits.qaRetries;
  if (story.meta[`${kind}_retries`] >= limit) {
    throw new Refusal(
      `${story.meta.id} already used all ${limit} ${kind} retries. Move it to "blocked" with a note.`,
    );
  }
  story.meta[`${kind}_retries`] += 1;
}

function approve(args: string[], { root, config }: Context): string {
  const story = findStory(root, required(args[0], "story id"), config.idPrefix);
  expectState(story, "awaiting-approval", "blocked");
  requireStoryBranch(story, root, config);
  demand("Definition of Ready", definitionOfReady(story, config));
  story.meta.review_retries = 0;
  story.meta.qa_retries = 0;
  move(story, "ready", "Human");
  return `${story.meta.id} "${story.meta.title}" is approved and ready. ${commit(story, root, config)}`;
}

function start(args: string[], { root, config }: Context): string {
  const story = findStory(root, required(args[0], "story id"), config.idPrefix);
  expectState(story, "ready");
  requireStoryBranch(story, root, config);
  const changes = changesOutsideBacklog(root);
  if (changes.length > 0) {
    throw new Refusal(`Commit or undo these changes first:\n  ${changes.join("\n  ")}`);
  }
  if (!story.meta.branch) {
    const branch = config.git.branchPrefix + basename(story.file, ".md");
    if (branchExists(root, branch)) {
      throw new Refusal(
        `Branch ${branch} already exists. Switch to it, or delete it to start over.`,
      );
    }
    git(root, "switch", "--quiet", "--create", branch);
    story.meta.branch = branch;
  }
  move(story, "planning", "Architect");
  return `${story.meta.id}: planning on branch ${story.meta.branch}`;
}

function basePushed(_args: string[], { root, config }: Context): string {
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

function save(args: string[], { root, config }: Context): string {
  const { values, positionals } = options(args, { message: { type: "string", short: "m" } });
  const story = findStory(root, required(positionals[0], "story id"), config.idPrefix);
  return commit(story, root, config, values.message);
}

function sync(_args: string[], { root, config }: Context): string {
  if (currentBranch(root) !== config.git.baseBranch) {
    return `Not on "${config.git.baseBranch}", nothing synced.`;
  }
  // "awaiting-merge" is only ever committed on a story branch, so on the base
  // branch it proves that the pull request was merged.
  const merged = loadStories(root).filter((story) => story.meta.status === "awaiting-merge");
  for (const story of merged) {
    move(story, "done", "Factory");
    git(root, "add", "--", story.file);
    git(root, "commit", "--quiet", "-m", `chore(backlog): ${story.meta.id} done`, "--", story.file);
  }
  return merged.length === 0
    ? "Nothing to sync."
    : `Done: ${merged.map((story) => story.meta.id).join(", ")}`;
}

// --- Helpers -----------------------------------------------------------------

function move(story: Story, to: State, by: string, note?: string): void {
  const from = story.meta.status;
  story.meta.status = to;
  log(story, `${from} → ${to}`, by, note);
  saveStory(story);
}

function log(story: Story, event: string, by: string, note?: string): void {
  const time = `${new Date().toISOString().slice(0, 16)}Z`;
  const suffix = note ? `: ${note.replace(/\s*\n\s*/g, " ")}` : "";
  appendToSection(story, "Log", `- ${time} ${event} (${by})${suffix}`);
}

function commit(story: Story, root: string, config: Config, message?: string): string {
  requireStoryBranch(story, root, config);
  if (!git(root, "status", "--porcelain", "--", story.file).trim()) return "Nothing to commit.";
  const text = message ?? `chore(backlog): ${story.meta.id} ${story.meta.status}`;
  git(root, "add", "--", story.file);
  git(root, "commit", "--quiet", "-m", text, "--", story.file);
  return `Committed on ${currentBranch(root)}: ${text}`;
}

/** Stories without a branch live on the base branch, all others on their own branch. */
function requireStoryBranch(story: Story, root: string, config: Config): void {
  const wanted = story.meta.branch ?? config.git.baseBranch;
  const actual = currentBranch(root);
  if (actual !== wanted) {
    throw new Refusal(
      `${story.meta.id} belongs to branch "${wanted}", but "${actual}" is checked out.`,
    );
  }
}

/** On the base branch a started story still reads "ready"; its branch knows better. */
function activeVersion(story: Story, root: string, config: Config): Story {
  if (story.meta.status !== "ready" || story.meta.branch) return story;
  const branch = config.git.branchPrefix + basename(story.file, ".md");
  if (!branchesWithPrefix(root, config.git.branchPrefix).includes(branch)) return story;
  const text = showFile(root, branch, relative(root, story.file));
  return text ? parseStory(text, story.file) : story;
}

function expectState(story: Story, ...states: State[]): void {
  if (states.includes(story.meta.status)) return;
  throw new Refusal(
    `${story.meta.id} is in state "${story.meta.status}", expected ${states.map((s) => `"${s}"`).join(" or ")}.`,
  );
}

function demand(gate: string, problems: Problems): void {
  if (problems.length === 0) return;
  throw new Refusal(`${gate}: not met\n- ${problems.join("\n- ")}`);
}

function required(value: string | undefined, name: string): string {
  if (!value) throw new Refusal(`Missing ${name}`);
  return value;
}

/** Checks every value of an option, also an empty one. Undefined when the option is not given. */
function oneOf<T extends string>(
  option: string,
  values: string[] | undefined,
  allowed: readonly T[],
): readonly string[] | undefined {
  for (const value of values ?? []) {
    if (!allowed.includes(value as T)) {
      throw new Refusal(`${option} must be one of ${allowed.join(", ")}, not "${value}"`);
    }
  }
  return values;
}

type OptionSpec = Record<
  string,
  { type: "string" | "boolean"; short?: string; multiple?: boolean }
>;

function options<T extends OptionSpec>(args: string[], spec: T) {
  try {
    return parseArgs({ args, options: spec, allowPositionals: true });
  } catch (error) {
    throw new Refusal((error as Error).message);
  }
}

function templatePath(name: string): string {
  return fileURLToPath(new URL(`../templates/${name}`, import.meta.url));
}

function toPosix(path: string): string {
  return path.replaceAll("\\", "/");
}
