import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { STATES, TRANSITIONS } from "../plugin/cli/model.ts";
import { section } from "../plugin/cli/story.ts";
import { GHERKIN, makeReady, NODE, project, reachQa, startStory } from "./helpers.ts";

test("a story runs from draft to done", (t) => {
  const p = project(t);
  const status = () => p.story().meta.status;

  p.factory("transition", "SF-0001", "refinement", "--by", "Product Owner");
  makeReady(p);
  p.factory("transition", "sf-1", "awaiting-approval", "--by", "Architect");
  p.factory("save", "1");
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
  p.factory("save", "1");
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
  startStory(p);
  p.fill("Plan", "- [x] T1: Greet");
  p.factory("transition", "1", "in-progress", "--by", "X");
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

test("Definition of Done checks scenarios, criteria, commands and the pull request", (t) => {
  const p = project(t, {
    commands: { test: 'node -e "process.exit(3)"', lint: null },
    definitionOfDone: ["Docs updated"],
  });
  reachQa(p);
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
  p.factory("save", "1");
  p.git("switch", "--quiet", "main");
  assert.equal(p.story().meta.status, "ready");
  assert.match(
    p.factory("list"),
    /^planning \(1\)\n {2}SF-0001 {2}P3 {2}user-story {2}Greet the user$/,
  );
  assert.equal(JSON.parse(p.factory("list", "--json"))[0].status, "planning");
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
  ] as const) {
    assert.throws(() => p.factory(...args), message, args.join(" "));
  }
});
