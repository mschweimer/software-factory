import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { STATES, TRANSITIONS, TYPES } from "../plugin/cli/model.ts";
import { section } from "../plugin/cli/sections.ts";
import {
  GHERKIN,
  makeReady,
  NODE,
  type Project,
  project,
  reachInProgress,
  reachQa,
  refuseCommits,
  startStory,
} from "./helpers.ts";

/** The refusal of a bad filter value: it names the option and every value it allows. */
const allowed = (option: string, values: readonly string[], value: string) =>
  new RegExp(`: ${option} must be one of ${values.join(", ")}, not "${value}"$`);

test("a story runs from draft to done", (t) => {
  const p = project(t);
  const status = () => p.story().meta.status;

  p.factory("transition", "SF-0001", "refinement", "--by", "Product Owner");
  makeReady(p);
  assert.equal(
    p.factory("transition", "sf-1", "awaiting-approval", "--by", "Architect"),
    "SF-0001: refinement → awaiting-approval. " +
      "Committed on main: chore(backlog): SF-0001 awaiting-approval",
  );
  assert.match(p.factory("approve", "1"), /approved and ready.*Committed on main/);

  p.factory("start", "1");
  assert.equal(p.git("branch", "--show-current").trim(), "story/SF-0001-greet-the-user");
  p.fill("Plan", "- [ ] T1: Greet");
  p.factory("transition", "1", "in-progress", "--by", "Architect");
  p.edit((story) => {
    story.body = story.body.replace("- [ ] T1: Greet", "- [x] T1: Greet");
  });
  p.factory("transition", "1", "review", "--by", "Developer");
  p.fill("Review", "**Verdict:** approved");
  p.factory("transition", "1", "qa", "--by", "Reviewer");
  p.fill("QA Report", "- [x] Say hello — seen\n- [x] Say goodbye — seen\n\n**Verdict:** passed");
  p.factory("set", "1", "pr", "https://github.com/x/y/pull/1");
  p.factory("transition", "1", "awaiting-merge", "--by", "QA");
  assert.match(p.factory("sync"), /nothing synced/);

  p.git("switch", "--quiet", "main");
  p.git("merge", "--quiet", "--squash", "story/SF-0001-greet-the-user");
  p.git("commit", "--quiet", "-m", "merge");
  assert.equal(p.factory("sync"), "Done: SF-0001");
  assert.equal(status(), "done");
  assert.equal(p.git("status", "--porcelain"), "");
  assert.equal(p.factory("sync"), "Nothing to sync.");

  const log = section(p.story(), "Log").split("\n");
  assert.equal(log.length, 10);
  assert.match(
    log[1] as string,
    /^- \d{4}-\d\d-\d\dT\d\d:\d\dZ draft → refinement \(Product Owner\)$/,
  );
});

test("every transition outside the table is refused and changes nothing", (t) => {
  const p = project(t);
  for (const from of STATES) {
    p.force(from);
    const before = p.story().body;
    for (const to of STATES) {
      if (TRANSITIONS[from].includes(to)) continue;
      assert.throws(
        () => p.factory("transition", "1", to, "--by", "Test", "--note", "x"),
        /cannot go from/,
        `${from} → ${to}`,
      );
    }
    assert.equal(p.story().meta.status, from);
    assert.equal(p.story().body, before);
  }
});

test("only approve leads to ready", (t) => {
  for (const from of STATES) assert.ok(!TRANSITIONS[from].includes("ready"), from);
  const p = project(t);
  makeReady(p);
  p.force("awaiting-approval");
  assert.throws(() => p.factory("transition", "1", "ready", "--by", "X"), /Only a human/);
  p.force("refinement");
  assert.throws(() => p.factory("approve", "1"), /expected "awaiting-approval" or "blocked"/);
});

test("Definition of Ready names everything that is missing", (t) => {
  const p = project(t, { ...NODE, definitionOfReady: ["Reviewed by legal"] });
  p.force("refinement");
  p.fill("Open Questions", "- [ ] Q1: Which language?");
  const ask = () => p.factory("transition", "1", "awaiting-approval", "--by", "Architect");
  assert.throws(ask, (error: Error) => {
    for (const part of ["Story", "no Gherkin", "Which language", "forecast", "Reviewed by legal"]) {
      assert.match(error.message, new RegExp(part));
    }
    return true;
  });
  assert.equal(p.story().meta.status, "refinement");

  makeReady(p);
  p.edit((story) => {
    story.body = story.body.replace("- [ ] Q1: Which", "- [x] Q1: Which");
  });
  p.fill("Readiness", "- [x] Reviewed by legal");
  p.factory("set", "1", "forecast_tokens", "1500001");
  assert.throws(ask, /split the story/);
  p.factory("set", "1", "forecast_tokens", "1500000");
  ask();
  assert.equal(p.story().meta.status, "awaiting-approval");
});

/** A Gherkin block with `count` complete scenarios, named `${name} 1` and so on. */
function scenarioBlock(count: number, name: string): string {
  const scenarios = Array.from(
    { length: count },
    (_, index) => `Scenario: ${name} ${index + 1}\n  When it runs\n  Then it works\n`,
  );
  return `\`\`\`gherkin\n${scenarios.join("\n")}\`\`\``;
}

const TOO_MANY_SCENARIOS = /17 scenarios are more than the limit of 16: split the story/;

test("a story with more scenarios than the default limit must be split", (t) => {
  const p = project(t);
  p.force("refinement");
  makeReady(p);
  p.fill("Acceptance Criteria", scenarioBlock(14, "Extra"));
  const ask = () => p.factory("transition", "1", "awaiting-approval", "--by", "Architect");
  ask();
  assert.equal(p.story().meta.status, "awaiting-approval");

  p.force("refinement");
  p.fill("Acceptance Criteria", scenarioBlock(1, "One too many"));
  assert.throws(ask, TOO_MANY_SCENARIOS);
  assert.equal(p.story().meta.status, "refinement");
});

test("a project sets its own scenario limit", (t) => {
  const p = project(t, { ...NODE, limits: { maxScenarios: 20 } });
  p.force("refinement");
  makeReady(p);
  p.fill("Acceptance Criteria", scenarioBlock(15, "Extra"));
  p.factory("transition", "1", "awaiting-approval", "--by", "Architect");
  assert.equal(p.story().meta.status, "awaiting-approval");
});

test("a blocked story above the scenario limit cannot be approved again", (t) => {
  const p = project(t);
  makeReady(p);
  p.fill("Acceptance Criteria", scenarioBlock(15, "Extra"));
  p.force("blocked");
  assert.throws(() => p.factory("approve", "1"), TOO_MANY_SCENARIOS);
  assert.equal(p.story().meta.status, "blocked");
});

test("show tells the Product Owner the scenario limit", (t) => {
  const p = project(t, { ...NODE, limits: { maxScenarios: 20 } });
  assert.equal(JSON.parse(p.factory("show", "1")).maxScenarios, 20);
});

test("bugs need reproduction details", (t) => {
  const p = project(t);
  p.edit((story) => {
    story.meta.type = "bug";
  });
  assert.throws(
    () => p.factory("check", "1", "dor"),
    /Steps to Reproduce[\s\S]*Expected[\s\S]*Actual/,
  );
});

test("duplicate and incomplete scenarios are refused", (t) => {
  const p = project(t);
  p.fill("Acceptance Criteria", GHERKIN.replace("Say goodbye", "Say hello"));
  assert.throws(() => p.factory("check", "1", "dor"), /"Say hello" is used twice/);
  p.fill("Acceptance Criteria", "```gherkin\nScenario: Vague\n  Given nothing\n```");
  assert.throws(() => p.factory("check", "1", "dor"), /"Vague" needs at least/);
});

test("starting needs a clean tree and the base branch", (t) => {
  const p = project(t);
  makeReady(p);
  p.force("ready");
  p.write("code.txt", "x");
  assert.throws(() => p.factory("start", "1"), /code\.txt/);
  p.git("add", "-A");
  p.git("commit", "--quiet", "-m", "code");
  p.git("switch", "--quiet", "--create", "other");
  assert.throws(() => p.factory("start", "1"), /belongs to branch "main"/);
  p.git("switch", "--quiet", "main");
  p.git("branch", "story/SF-0001-greet-the-user");
  assert.throws(() => p.factory("start", "1"), /already exists/);
});

test("code must be committed before a story moves on", (t) => {
  const p = project(t);
  startStory(p);
  p.fill("Plan", "- [x] T1: Greet");
  p.write("code.txt", "x");
  const move = () => p.factory("transition", "1", "in-progress", "--by", "Architect");
  assert.throws(move, /code\.txt/);
  p.git("add", "code.txt");
  p.git("commit", "--quiet", "-m", "code");
  move();
});

test("planning needs tasks and review needs them done", (t) => {
  const p = project(t);
  startStory(p);
  assert.throws(() => p.factory("transition", "1", "in-progress", "--by", "X"), /no task/);
  p.fill("Plan", "- [ ] T1: Greet");
  p.factory("transition", "1", "in-progress", "--by", "X");
  assert.throws(() => p.factory("transition", "1", "review", "--by", "X"), /Open task: T1/);
});

test("an old approval does not pass a new review round", (t) => {
  const p = project(t);
  reachQa(p);
  p.fill("QA Report", "**Verdict:** failed");
  p.factory("transition", "1", "in-progress", "--by", "QA");
  p.factory("transition", "1", "review", "--by", "Developer");
  assert.throws(
    () => p.factory("transition", "1", "qa", "--by", "Reviewer"),
    /latest "Review" round/,
  );
  assert.equal(p.story().meta.review_retries, 0);
  assert.equal(p.story().meta.qa_retries, 1);
});

test("an approval needs every principle ticked in the review round", (t) => {
  const p = project(t, { ...NODE, principles: ["No duplication", "Small functions"] });
  reachInProgress(p);
  p.factory("transition", "1", "review", "--by", "Developer");
  p.fill(
    "Review",
    "- [x] No duplication — reuses greet()\n- [ ] Small functions\n\n**Verdict:** approved",
  );
  const approve = () => p.factory("transition", "1", "qa", "--by", "Reviewer");
  assert.throws(approve, (error: Error) => {
    assert.match(error.message, /Principle not ticked in the review round: Small functions/);
    assert.doesNotMatch(error.message, /No duplication/);
    return true;
  });
  assert.equal(p.story().meta.status, "review");

  p.edit((story) => {
    story.body = story.body.replace(
      "- [ ] Small functions",
      "- [x] Small functions — one job each",
    );
  });
  approve();
  assert.equal(p.story().meta.status, "qa");
});

test("show lists the principles and init writes the standard ones", (t) => {
  const p = project(t, { ...NODE, principles: ["Comments explain why, not what"] });
  assert.deepEqual(JSON.parse(p.factory("show", "1")).principles, [
    "Comments explain why, not what",
  ]);

  rmSync(join(p.dir, "factory.config.json"));
  p.factory("init");
  const written = JSON.parse(readFileSync(join(p.dir, "factory.config.json"), "utf8"));
  for (const start of ["Single responsibility", "Dependency inversion", "Keep it simple"]) {
    assert.ok(
      written.principles.some((rule: string) => rule.startsWith(start)),
      start,
    );
  }
  // The factory develops itself along the same rules that it hands out.
  const own = JSON.parse(readFileSync("factory.config.json", "utf8"));
  assert.deepEqual(own.principles, written.principles);
});

test("a story is sent back only with a matching verdict", (t) => {
  const p = project(t);
  reachQa(p);
  assert.throws(
    () => p.factory("transition", "1", "in-progress", "--by", "QA"),
    /Verdict:\*\* failed/,
  );
  p.fill("QA Report", "**Verdict:** passed");
  assert.throws(() => p.factory("transition", "1", "in-progress", "--by", "QA"), /is "passed"/);
});

test("retries are limited and a new approval resets them", (t) => {
  const p = project(t, { ...NODE, limits: { reviewRetries: 1 } });
  reachInProgress(p);
  const reject = () => {
    p.factory("transition", "1", "review", "--by", "Developer");
    p.fill("Review", "**Verdict:** changes-requested");
    p.factory("transition", "1", "in-progress", "--by", "Reviewer");
  };
  reject();
  assert.throws(reject, /already used all 1 review retries/);
  assert.throws(() => p.factory("transition", "1", "blocked", "--by", "X"), /needs --note/);
  p.write("half-done.txt", "x");
  p.factory("transition", "1", "blocked", "--by", "Reviewer", "--note", "stuck\non it");
  assert.match(section(p.story(), "Log"), /review → blocked \(Reviewer\): stuck on it$/);

  p.git("add", "-A");
  p.git("commit", "--quiet", "-m", "wip");
  p.factory("approve", "1");
  assert.equal(p.story().meta.review_retries, 0);
  p.factory("start", "1");
  assert.equal(p.story().meta.status, "planning");
});

test("the move to review runs the check commands", (t) => {
  const failing = `node -e "console.log('boom'); process.exit(3)"`;
  const p = project(t, { commands: { test: failing, lint: null } });
  reachInProgress(p);
  const review = () => p.factory("transition", "1", "review", "--by", "Developer");
  assert.throws(review, (error: Error) => {
    assert.ok(
      error.message.includes(`Command "test" failed (${failing}):\n    boom`),
      error.message,
    );
    assert.doesNotMatch(error.message, /lint/);
    return true;
  });
  assert.equal(p.story().meta.status, "in-progress");

  p.write("factory.config.json", JSON.stringify({ commands: { test: "node -v", lint: null } }));
  p.git("commit", "--quiet", "--all", "-m", "fix the checks");
  review();
  assert.equal(p.story().meta.status, "review");
});

test("a project without check commands cannot move to review", (t) => {
  const p = project(t, {});
  reachInProgress(p);
  assert.throws(
    () => p.factory("transition", "1", "review", "--by", "Developer"),
    /No "commands" configured in factory\.config\.json \(set one to null to switch it off\)/,
  );
  assert.equal(p.story().meta.status, "in-progress");
});

test("Definition of Done checks scenarios, criteria, commands and the pull request", (t) => {
  const definitionOfDone = ["Docs updated"];
  const p = project(t, { ...NODE, definitionOfDone });
  reachQa(p);
  p.write(
    "factory.config.json",
    JSON.stringify({
      commands: { test: 'node -e "process.exit(3)"', lint: null },
      definitionOfDone,
    }),
  );
  p.git("commit", "--quiet", "--all", "-m", "failing check");
  p.fill("QA Report", "- [x] Say hello — seen\n- [ ] Say goodbye\n\n**Verdict:** passed");
  const finish = () => p.factory("transition", "1", "awaiting-merge", "--by", "QA");
  assert.throws(finish, (error: Error) => {
    assert.match(error.message, /No pull request/);
    assert.match(error.message, /not verified by QA: Say goodbye/);
    assert.match(error.message, /Docs updated/);
    assert.match(error.message, /Command "test" failed/);
    assert.doesNotMatch(error.message, /Say hello|lint/);
    return true;
  });
});

test("missing commands do not pass silently", (t) => {
  const p = project(t, {});
  assert.throws(() => p.factory("check", "1", "dod"), /No "commands" configured/);
});

test("save commits nothing but the story file", (t) => {
  const p = project(t);
  p.fill("Story", "text");
  p.write("code.txt", "x");
  p.git("add", "code.txt");
  p.factory("save", "1");
  assert.equal(
    p.git("show", "--name-only", "--format=", "HEAD").trim(),
    "backlog/stories/SF-0001-greet-the-user.md",
  );
  assert.equal(p.factory("save", "1"), "Nothing to commit.");
});

const STORY_FILE = "backlog/stories/SF-0001-greet-the-user.md";
const STORY_BRANCH = "story/SF-0001-greet-the-user";

/** The subject of the commit that HEAD points to. */
const lastCommit = (p: Project) => p.git("log", "-1", "--format=%s").trim();
const checkedOut = (p: Project) => p.git("branch", "--show-current").trim();
const head = (p: Project) => p.git("rev-parse", "HEAD").trim();

test("a transition commits the story file", (t) => {
  const p = project(t);
  reachInProgress(p);
  assert.equal(
    p.factory("transition", "1", "review", "--by", "Developer"),
    `SF-0001: in-progress → review. Committed on ${STORY_BRANCH}: chore(backlog): SF-0001 review`,
  );
  assert.equal(checkedOut(p), STORY_BRANCH);
  assert.equal(lastCommit(p), "chore(backlog): SF-0001 review");
  assert.equal(p.git("status", "--porcelain"), "");
});

test("a move before planning is committed on the base branch", (t) => {
  const p = project(t);
  p.factory("transition", "1", "refinement", "--by", "Product Owner");
  assert.equal(checkedOut(p), "main");
  assert.equal(lastCommit(p), "chore(backlog): SF-0001 refinement");
  assert.equal(p.git("status", "--porcelain"), "");
});

test("starting a story commits it on the new story branch", (t) => {
  const p = project(t);
  makeReady(p);
  p.force("awaiting-approval");
  p.factory("approve", "1");
  const base = head(p);
  assert.equal(
    p.factory("start", "1"),
    `SF-0001: planning on branch ${STORY_BRANCH}. ` +
      `Committed on ${STORY_BRANCH}: chore(backlog): SF-0001 planning`,
  );
  assert.equal(checkedOut(p), STORY_BRANCH);
  assert.equal(lastCommit(p), "chore(backlog): SF-0001 planning");
  assert.equal(p.git("rev-parse", "main").trim(), base);
});

test("starting a story that already has its branch commits on that branch", (t) => {
  const p = project(t);
  startStory(p);
  p.force("ready");
  p.factory("start", "1");
  assert.equal(checkedOut(p), STORY_BRANCH);
  assert.equal(lastCommit(p), "chore(backlog): SF-0001 planning");
  assert.equal(p.git("status", "--porcelain"), "");
});

test("a move to blocked is committed", (t) => {
  const p = project(t);
  reachInProgress(p);
  p.factory("transition", "1", "blocked", "--by", "Developer", "--note", "stuck");
  assert.equal(lastCommit(p), "chore(backlog): SF-0001 blocked");
});

test("the commit includes what the agents wrote into the story", (t) => {
  const p = project(t);
  reachInProgress(p);
  p.factory("transition", "1", "review", "--by", "Developer");
  p.fill("Review", "**Verdict:** approved");
  p.factory("transition", "1", "qa", "--by", "Reviewer");
  const committed = p.git("show", `HEAD:${STORY_FILE}`);
  assert.match(committed, /^status: qa$/m);
  assert.match(committed, /\*\*Verdict:\*\* approved/);
  assert.equal(p.git("status", "--porcelain"), "");
});

test("a refused transition commits nothing", (t) => {
  const p = project(t);
  startStory(p);
  const before = head(p);
  const log = section(p.story(), "Log");
  assert.throws(() => p.factory("transition", "1", "in-progress", "--by", "Architect"), /no task/);
  assert.equal(head(p), before);
  assert.equal(p.story().meta.status, "planning");
  assert.equal(section(p.story(), "Log"), log);
  assert.equal(p.git("status", "--porcelain"), "");
});

test("a move commits only the story file of the moved story", (t) => {
  const p = project(t);
  p.write("other.txt", "x");
  p.factory("new", "--type", "bug", "--title", "Oops");
  p.factory("transition", "1", "refinement", "--by", "Product Owner");
  assert.equal(p.git("show", "--name-only", "--format=", "HEAD").trim(), STORY_FILE);
  const changes = p.git("status", "--porcelain", "--untracked-files=all");
  assert.match(changes, /^\?\? other\.txt$/m);
  assert.match(changes, /^\?\? backlog\/stories\/SF-0002-oops\.md$/m);
});

/** The refusal of a move whose commit git refused with "hook says no". */
function failedCommit(status: string, branch: string): (error: Error) => boolean {
  return (error) => {
    assert.match(error.message, new RegExp(`^SF-0001 is now in "${status}"`));
    assert.match(error.message, /git commit failed: hook says no/);
    assert.ok(
      error.message.includes(
        `Fix the cause on branch "${branch}", then run "factory save SF-0001"`,
      ),
      error.message,
    );
    return true;
  };
}

test("a failed commit is reported and save commits the move later", (t) => {
  const p = project(t);
  const allowCommits = refuseCommits(p, "hook says no");
  const before = head(p);
  assert.throws(
    () => p.factory("transition", "1", "refinement", "--by", "Product Owner"),
    failedCommit("refinement", "main"),
  );
  assert.equal(p.story().meta.status, "refinement");
  assert.match(p.git("status", "--porcelain"), new RegExp(STORY_FILE));
  assert.equal(head(p), before);

  allowCommits();
  p.factory("save", "1");
  assert.equal(lastCommit(p), "chore(backlog): SF-0001 refinement");
  assert.equal(p.git("status", "--porcelain"), "");
});

test("a failed commit on start is reported and save commits it on the story branch", (t) => {
  const p = project(t);
  makeReady(p);
  p.force("awaiting-approval");
  p.factory("approve", "1");
  const allowCommits = refuseCommits(p, "hook says no");
  assert.throws(() => p.factory("start", "1"), failedCommit("planning", STORY_BRANCH));
  assert.equal(checkedOut(p), STORY_BRANCH);
  assert.equal(p.story().meta.status, "planning");
  assert.match(p.git("status", "--porcelain"), new RegExp(STORY_FILE));

  allowCommits();
  assert.equal(
    p.factory("save", "1"),
    `Committed on ${STORY_BRANCH}: chore(backlog): SF-0001 planning`,
  );
});

test("unpushed base commits are reported", (t) => {
  const p = project(t);
  assert.throws(() => p.factory("base-pushed"), /does not exist on origin/);
  p.git("update-ref", "refs/remotes/origin/main", "main");
  assert.equal(p.factory("base-pushed"), '"main" is pushed.');
  p.git("commit", "--quiet", "--allow-empty", "-m", "x");
  assert.throws(() => p.factory("base-pushed"), /1 unpushed/);
});

test("the list shows started stories with their real state", (t) => {
  const p = project(t);
  startStory(p);
  p.git("switch", "--quiet", "main");
  assert.equal(p.git("status", "--porcelain"), "");
  assert.equal(p.story().meta.status, "ready");
  assert.match(
    p.factory("list"),
    /^planning \(1\)\n {2}SF-0001 {2}P3 {2}user-story {2}Greet the user$/,
  );
  assert.equal(JSON.parse(p.factory("list", "--json"))[0].status, "planning");
});

/** SF-0001 user-story draft, SF-0002 bug draft, SF-0003 bug ready, SF-0004 tech-story blocked. */
function filterBacklog(t: TestContext): Project {
  const p = project(t);
  p.factory("new", "--type", "bug", "--title", "Crash on start");
  p.factory("new", "--type", "bug", "--title", "Wrong colour");
  p.factory("new", "--type", "tech-story", "--title", "Faster build");
  p.force("ready", "SF-0003");
  p.force("blocked", "SF-0004");
  p.git("add", "-A");
  p.git("commit", "--quiet", "-m", "backlog");
  return p;
}

const listed = (output: string) => output.match(/SF-\d{4}/g) ?? [];

test("the list filters by status and type", (t) => {
  const p = filterBacklog(t);
  const list = (...args: string[]) => p.factory("list", ...args);

  assert.equal(
    list("--status", "draft"),
    "draft (2)\n" +
      "  SF-0001  P3  user-story  Greet the user\n" +
      "  SF-0002  P3  bug         Crash on start",
  );
  assert.equal(
    list("--type", "bug"),
    "draft (1)\n" +
      "  SF-0002  P3  bug         Crash on start\n" +
      "ready (1)\n" +
      "  SF-0003  P3  bug         Wrong colour",
  );
  assert.deepEqual(listed(list("--status", "draft", "--type", "bug")), ["SF-0002"]);
  for (const [args, ids] of [
    [
      ["--status", "draft", "--status", "blocked"],
      ["SF-0001", "SF-0002", "SF-0004"],
    ],
    [
      ["--type", "user-story", "--type", "tech-story"],
      ["SF-0001", "SF-0004"],
    ],
    [
      ["--status", "draft", "--status", "ready", "--type", "bug"],
      ["SF-0002", "SF-0003"],
    ],
    [[], ["SF-0001", "SF-0002", "SF-0003", "SF-0004"]],
  ] as const) {
    assert.deepEqual(listed(list(...args)), ids, args.join(" "));
  }

  const json = JSON.parse(list("--status", "draft", "--type", "bug", "--json"));
  assert.deepEqual(
    json.map((row: { id: string }) => row.id),
    ["SF-0002"],
  );
  assert.equal(list("--status", "done"), "No story matches.");
  assert.deepEqual(JSON.parse(list("--status", "done", "--json")), []);
});

test("the list filters a started story by its real status", (t) => {
  const p = filterBacklog(t);
  p.factory("start", "3");
  p.git("switch", "--quiet", "main");
  assert.equal(p.git("status", "--porcelain"), "");
  assert.equal(p.story("SF-0003").meta.status, "ready");
  assert.deepEqual(listed(p.factory("list", "--status", "planning")), ["SF-0003"]);
  assert.deepEqual(listed(p.factory("list", "--status", "ready")), []);
});

test("an empty backlog stays empty under a filter", (t) => {
  const p = project(t);
  rmSync(p.story().file);
  assert.equal(p.factory("list"), "The backlog is empty.");
  assert.equal(p.factory("list", "--status", "done"), "The backlog is empty.");
});

test("help shows the list filters", (t) => {
  const p = project(t);
  const line = p
    .factory("help")
    .split("\n")
    .find((text) => text.trim().startsWith("list "));
  assert.match(line ?? "", /--status <status>.*--type <type>/);
});

test("stories get consecutive ids and init keeps existing files", (t) => {
  const p = project(t);
  assert.match(
    p.factory("new", "--type", "bug", "--title", "Oops"),
    /^SF-0002 backlog\/stories\/SF-0002-oops\.md$/,
  );
  assert.match(p.factory("init"), /left unchanged/);
  assert.ok(existsSync(join(p.dir, "backlog", "README.md")));
  p.git("switch", "--quiet", "--create", "other");
  assert.throws(() => p.factory("new", "--type", "bug", "--title", "x"), /created on "main"/);
});

test("a broken configuration is refused", (t) => {
  const p = project(t);
  p.write("factory.config.json", "{");
  assert.throws(() => p.factory("list"), /not valid JSON/);
  p.write("factory.config.json", "[]");
  assert.throws(() => p.factory("list"), /JSON object/);
  p.write("factory.config.json", JSON.stringify({ ...NODE, principles: "SOLID" }));
  assert.throws(() => p.factory("list"), /"principles" must be a list of strings/);
});

test("bad input is refused", (t) => {
  const p = project(t);
  for (const [args, message] of [
    [["nope"], /Unknown command/],
    [["show", "9"], /SF-0009 not found/],
    [["show", "XY-1"], /not a story id/],
    [["new", "--type", "epic", "--title", "x"], /--type must be/],
    [["new", "--type", "bug"], /--title is missing/],
    [["new", "--wat"], /Unknown option/],
    [["set", "1", "status", "done"], /Field must be/],
    [["set", "1", "priority", "0"], /positive/],
    [["set", "1", "pr", "nope"], /https/],
    [["expect", "1", "ready"], /is in state "draft"/],
    [["transition", "1", "refinement"], /Missing --by/],
    [["check", "1"], /"dor" or "dod"/],
    [["list", "--status", "drafts"], allowed("--status", STATES, "drafts")],
    [["list", "--status", "Draft"], allowed("--status", STATES, "Draft")],
    [["list", "--status", ""], allowed("--status", STATES, "")],
    [["list", "--status="], allowed("--status", STATES, "")],
    [["list", "--type", "epic"], allowed("--type", TYPES, "epic")],
    [["list", "--status", "draft", "--status", "drafts"], allowed("--status", STATES, "drafts")],
    [["list", "bug"], /"bug"\. Filter with --status <status> and --type <type>/],
    [["list", "draft", "--json"], /"draft"\. Filter with --status <status> and --type <type>/],
    [
      ["list", "--status", "blocked", "awaiting-merge"],
      /"awaiting-merge"\. Filter with --status <status> and --type <type>/,
    ],
  ] as const) {
    assert.throws(() => p.factory(...args), message, args.join(" "));
  }
});
