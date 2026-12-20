import type { Config } from "./config.ts";
import { Refusal, type State } from "./model.ts";
import {
  checkboxes,
  isTicked,
  latestRound,
  openBoxes,
  type RoundSection,
  scenarios,
  section,
  verdict,
} from "./sections.ts";
import type { Story } from "./story.ts";

/** Every gate returns the list of problems; an empty list means the gate is open. */
export type Problems = string[];

/** `checkCommands` runs the project's check commands, only when a gate needs them. */
type Gate = (story: Story, config: Config, checkCommands: () => Problems) => Problems;

/** The gate of each transition that has one. All other transitions are open. */
const GATES: Partial<Record<`${State} ${State}`, Gate>> = {
  "refinement awaiting-approval": definitionOfReady,
  "planning in-progress": planWritten,
  "in-progress review": readyForReview,
  "review qa": reviewApproved,
  "review in-progress": (story) => rejected(story, "Review"),
  "qa in-progress": (story) => rejected(story, "QA Report"),
  "qa awaiting-merge": (story, config, checkCommands) => [
    ...pullRequestOpened(story),
    ...definitionOfDone(story, config, checkCommands()),
  ],
};

export function gateOf(from: State, to: State): Gate {
  return GATES[`${from} ${to}`] ?? (() => []);
}

/** Refuses with every problem when the gate is not open. */
export function demand(gate: string, problems: Problems): void {
  if (problems.length === 0) return;
  throw new Refusal(`${gate}: not met\n- ${problems.join("\n- ")}`);
}

export function definitionOfReady(story: Story, config: Config): Problems {
  return [
    ...storyTextWritten(story),
    ...scenariosComplete(story),
    ...openBoxes(section(story, "Open Questions")).map((question) => `Open question: ${question}`),
    ...forecastFits(story, config),
    ...scenarioCountFits(story, config),
    ...unticked(
      section(story, "Readiness"),
      config.definitionOfReady,
      'Not ticked under "Readiness"',
    ),
  ];
}

function planWritten(story: Story): Problems {
  return checkboxes(section(story, "Plan")).length > 0 ? [] : ['"Plan" has no task checkbox'];
}

function tasksDone(story: Story): Problems {
  return [
    ...planWritten(story),
    ...openBoxes(section(story, "Plan")).map((task) => `Open task: ${task}`),
  ];
}

/** Runs the checks even when tasks are open, so that one refusal lists every problem. */
function readyForReview(story: Story, _config: Config, checkCommands: () => Problems): Problems {
  return [...tasksDone(story), ...checkCommands()];
}

function reviewApproved(story: Story, config: Config): Problems {
  const round = latestRound(story, "Review");
  return [
    ...expectVerdict("Review", round, "approved"),
    ...unticked(round, config.principles, "Principle not ticked in the review round"),
  ];
}

/** For sending a story back: the reviewer or QA must have written down why. */
function rejected(story: Story, name: RoundSection): Problems {
  const wanted = name === "Review" ? "changes-requested" : "failed";
  return expectVerdict(name, latestRound(story, name), wanted);
}

function qaPassed(story: Story, config: Config): Problems {
  const round = latestRound(story, "QA Report");
  const names = scenarios(story).map(({ name }) => name);
  return [
    ...expectVerdict("QA Report", round, "passed"),
    ...unticked(round, names, "Scenario not verified by QA"),
    ...unticked(round, config.definitionOfDone, "Not ticked in the QA round"),
  ];
}

/**
 * Everything the Definition of Done asks for except the pull request itself.
 * `failedCommands` are the problems of the project's check commands.
 */
export function definitionOfDone(story: Story, config: Config, failedCommands: Problems): Problems {
  return [
    ...tasksDone(story),
    ...reviewApproved(story, config),
    ...qaPassed(story, config),
    ...failedCommands,
  ];
}

function pullRequestOpened(story: Story): Problems {
  return story.meta.pr ? [] : ["No pull request recorded"];
}

const BUG_SECTIONS = ["Story", "Steps to Reproduce", "Expected", "Actual"];

function storyTextWritten(story: Story): Problems {
  const required = story.meta.type === "bug" ? BUG_SECTIONS : ["Story"];
  return required
    .filter((name) => !section(story, name))
    .map((name) => `Section "${name}" is empty`);
}

function scenariosComplete(story: Story): Problems {
  const found = scenarios(story);
  if (found.length === 0) {
    return ['"Acceptance Criteria" has no Gherkin scenario in a ```gherkin block'];
  }
  const problems: Problems = [];
  const names = new Set<string>();
  for (const { name, complete } of found) {
    if (!name) problems.push("A Gherkin scenario has no name");
    else if (names.has(name)) problems.push(`Scenario name "${name}" is used twice`);
    else if (!complete) problems.push(`Scenario "${name}" needs at least a When and a Then step`);
    names.add(name);
  }
  return problems;
}

function forecastFits(story: Story, config: Config): Problems {
  const forecast = story.meta.forecast_tokens;
  const threshold = config.limits.splitThresholdTokens;
  if (!forecast) return ["No token forecast set"];
  if (forecast > threshold) {
    return [`Forecast of ${forecast} tokens is above ${threshold}: split the story`];
  }
  return [];
}

function scenarioCountFits(story: Story, config: Config): Problems {
  const count = scenarios(story).length;
  const limit = config.limits.maxScenarios;
  if (count > limit) {
    return [`${count} scenarios are more than the limit of ${limit}: split the story`];
  }
  return [];
}

/** One problem per label that has no ticked checkbox in `text`. */
function unticked(text: string, labels: readonly string[], problem: string): Problems {
  return labels.filter((label) => !isTicked(text, label)).map((label) => `${problem}: ${label}`);
}

function expectVerdict(name: string, round: string, wanted: string): Problems {
  const actual = verdict(round);
  if (actual === wanted) return [];
  if (actual) return [`Verdict of the latest "${name}" round is "${actual}", not "${wanted}"`];
  return [`The latest "${name}" round has no line "**Verdict:** ${wanted}"`];
}
