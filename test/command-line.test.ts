import assert from "node:assert/strict";
import { test } from "node:test";
import { splitCommandLine } from "../plugin/cli/guard/command-line.ts";
import { shellCommands } from "../plugin/cli/guard/shell-commands.ts";

const bash = (line: string) => splitCommandLine(line, "bash");
const powershell = (line: string) => splitCommandLine(line, "powershell");

test("a command line splits into simple commands at every separator", () => {
  const words = bash("a 1 && b 2 || c; d | e & f\ng").map((segment) => segment.words);
  assert.deepEqual(words, [["a", "1"], ["b", "2"], ["c"], ["d"], ["e"], ["f"], ["g"]]);
});

test("quotes, escapes and comments are data", () => {
  assert.deepEqual(bash(`echo "a; b" 'c && d' e\\ f # g > h`), [
    { words: ["echo", "a; b", "c && d", "e f"], outputs: [] },
  ]);
  assert.deepEqual(bash('rm "C:\\Users\\me\\x.md" "say \\"hi\\""')[0]?.words, [
    "rm",
    "C:\\Users\\me\\x.md",
    'say "hi"',
  ]);
  assert.deepEqual(
    bash("echo $'it\\'s' && git push").map((segment) => segment.words),
    [
      ["echo", "it\\'s"],
      ["git", "push"],
    ],
  );
  assert.deepEqual(powershell("Remove-Item 'it''s' \"a`\"b\" C:\\x")[0]?.words, [
    "Remove-Item",
    "it's",
    'a"b',
    "C:\\x",
  ]);
});

test("redirections name their output files, but not file descriptors", () => {
  const outputs = (line: string) => bash(line).flatMap((segment) => segment.outputs);
  assert.deepEqual(outputs("ls 2>&1 > out.txt >> log.txt >|x &>all 2> err"), [
    "out.txt",
    "log.txt",
    "x",
    "all",
    "err",
  ]);
  assert.deepEqual(outputs("cmd > /dev/null 2>&1 <in.txt >&2"), ["/dev/null"]);
  assert.deepEqual(bash("cat <in.txt")[0]?.words, ["cat"]);
  assert.deepEqual(splitCommandLine("dir *> $null 2>&1", "powershell")[0]?.outputs, ["$null"]);
});

test("heredoc bodies and here-strings are data", () => {
  const heredoc = bash("cat <<'EOF' > out.md\nrm x; git push\nEOF\necho done");
  assert.deepEqual(heredoc, [
    { words: ["cat"], outputs: ["out.md"] },
    { words: ["echo", "done"], outputs: [] },
  ]);
  assert.deepEqual(bash("cat <<-END\n\trm x\n\tEND\nls").at(-1)?.words, ["ls"]);
  assert.deepEqual(bash("cat <<< 'rm x'"), [{ words: ["cat"], outputs: [] }]);
  const hereString = powershell("Set-Content a.txt @'\nrm x; git push\n'@\nls");
  assert.deepEqual(hereString.at(-1)?.words, ["ls"]);
  assert.equal(hereString.length, 2);
});

test("commands inside substitutions and subshells are commands of their own", () => {
  const words = (line: string) => bash(line).map((segment) => segment.words);
  assert.deepEqual(words('echo "$(rm a)" $(rm b) `rm c`'), [
    ["rm", "a"],
    ["rm", "b"],
    ["rm", "c"],
    ["echo", "$(rm a)", "$(rm b)", "`rm c`"],
  ]);
  assert.deepEqual(words("(cd x && rm y) | cat"), [["cd", "x"], ["rm", "y"], ["cat"]]);
  assert.deepEqual(
    powershell("(Get-Content a) | Set-Content b").map((segment) => segment.words),
    [
      ["Get-Content", "a"],
      ["Set-Content", "b"],
    ],
  );
});

test("commands know their program, directory and git subcommand", () => {
  const [cd, git, remove] = shellCommands(
    "cd sub && LANG=C sudo git -C inner -c core.x=1 --no-pager push && /bin/RM.exe x",
    "bash",
    "/project",
  );
  assert.equal(cd?.name, "cd");
  assert.deepEqual({ name: git?.name, args: git?.args }, { name: "git", args: ["push"] });
  assert.match(git?.cwd ?? "", /project[\\/]sub[\\/]inner$/);
  assert.equal(remove?.name, "rm");
  assert.match(remove?.cwd ?? "", /project[\\/]sub$/);
});

test("every way of changing the directory moves the commands after it", () => {
  const directories = (line: string, shell: "bash" | "powershell") =>
    shellCommands(line, shell, "/project").map((command) => command.cwd);
  assert.match(directories("pushd sub && rm x", "bash")[1] ?? "", /project[\\/]sub$/);
  for (const change of ["Set-Location sub", "sl -Path sub", "chdir sub", "cd -LiteralPath sub"]) {
    const [, next] = directories(`${change}; Remove-Item x`, "powershell");
    assert.match(next ?? "", /project[\\/]sub$/, change);
  }
});

test("git's global options with a value are not taken for the subcommand", () => {
  const [git] = shellCommands("git --git-dir .git --work-tree . push origin main", "bash", "/p");
  assert.deepEqual(git?.args, ["push", "origin", "main"]);
});

test("PowerShell path parameters with a colon are read like separate words", () => {
  const [command] = shellCommands("Set-Content -Path:a.md -Force:$true x", "powershell", "/p");
  assert.deepEqual(command?.args, ["-Path", "a.md", "-Force:$true", "x"]);
});
