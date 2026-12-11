import { spawnSync } from "node:child_process";
import type { Config } from "./config.ts";
import {
  checkboxes,
  isTicked,
  latestRound,
  type Story,
  scenarios,
  section,
  verdict,
} from "./story.ts";

/** Every gate returns the list of problems; an empty list means the gate is open. */
export type Problems = string[];

export function definitionOfReady(story: Story, config: Config): Problems {
  const problems: Problems = [];
  if (!section(story, "Story")) problems.push('Section "Story" is empty');
  if (story.meta.type === "bug") {
    for (const name of ["Steps to Reproduce", "Expected", "Actual"]) {
      if (!section(story, name)) problems.push(`Section "${name}" is empty`);
    }
  }

  const found = scenarios(story);
  if (found.length === 0) {
    problems.push('"Acceptance Criteria" has no Gherkin scenario in a ```gherkin block');
  }
  const names = new Set<string>();
  for (const { name, complete } of found) {
    if (!name) problems.push("A Gherkin scenario has no name");
    else if (names.has(name)) problems.push(`Scenario name "${name}" is used twice`);
    else if (!complete) problems.push(`Scenario "${name}" needs at least a When and a Then step`);
    names.add(name);
  }

  const open = checkboxes(section(story, "Open Questions")).filter((box) => !box.done);
  for (const question of open) problems.push(`Open question: ${question.text}`);

  const forecast = story.meta.forecast_tokens;
  const threshold = config.limits.splitThresholdTokens;
  if (!forecast) problems.push("No token forecast set");
  else if (forecast > threshold) {
    problems.push(`Forecast of ${forecast} tokens is above ${threshold}: split the story`);
  }

  const readiness = section(story, "Readiness");
  for (const criterion of config.definitionOfReady) {
    if (!isTicked(readiness, criterion)) {
      problems.push(`Not ticked under "Readiness": ${criterion}`);
    }
  }
  return problems;
}

export function planWritten(story: Story): Problems {
  return checkboxes(section(story, "Plan")).length > 0 ? [] : ['"Plan" has no task checkbox'];
}

export function tasksDone(story: Story): Problems {
  return [
    ...planWritten(story),
    ...checkboxes(section(story, "Plan"))
      .filter((task) => !task.done)
      .map((task) => `Open task: ${task.text}`),
  ];
}

export function reviewApproved(story: Story, config: Config): Problems {
  const round = latestRound(story, "Review");
  const problems = expectVerdict("Review", round, "approved");
  for (const principle of config.principles) {
    if (!isTicked(round, principle))
      problems.push(`Principle not ticked in the review round: ${principle}`);
  }
  return problems;
}

/** For sending a story back: the reviewer or QA must have written down why. */
export function rejected(story: Story, name: "Review" | "QA Report"): Problems {
  const wanted = name === "Review" ? "changes-requested" : "failed";
  return expectVerdict(name, latestRound(story, name), wanted);
}

export function qaPassed(story: Story, config: Config): Problems {
  const round = latestRound(story, "QA Report");
  const problems = expectVerdict("QA Report", round, "passed");
  for (const { name } of scenarios(story)) {
    if (!isTicked(round, name)) problems.push(`Scenario not verified by QA: ${name}`);
  }
  for (const criterion of config.definitionOfDone) {
    if (!isTicked(round, criterion)) problems.push(`Not ticked in the QA round: ${criterion}`);
  }
  return problems;
}

export function commandsPass(config: Config, root: string): Problems {
  const entries = Object.entries(config.commands);
  if (entries.length === 0) {
    return ['No "commands" configured in factory.config.json (set one to null to switch it off)'];
  }
  const problems: Problems = [];
  for (const [name, command] of entries) {
    if (command === null) continue;
    const result = spawnSync(command, { cwd: root, shell: true, encoding: "utf8" });
    if (result.status === 0) continue;
    const tail = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim().split("\n").slice(-20);
    problems.push(`Command "${name}" failed (${command}):\n    ${tail.join("\n    ")}`);
  }
  return problems;
}

/** Everything the Definition of Done asks for except the pull request itself. */
export function definitionOfDone(story: Story, config: Config, root: string): Problems {
  return [
    ...tasksDone(story),
    ...reviewApproved(story, config),
    ...qaPassed(story, config),
    ...commandsPass(config, root),
  ];
}

export function pullRequestOpened(story: Story): Problems {
  return story.meta.pr ? [] : ["No pull request recorded"];
}

function expectVerdict(name: string, round: string, wanted: string): Problems {
  const actual = verdict(round);
  if (actual === wanted) return [];
  if (actual) return [`Verdict of the latest "${name}" round is "${actual}", not "${wanted}"`];
  return [`The latest "${name}" round has no line "**Verdict:** ${wanted}"`];
}
