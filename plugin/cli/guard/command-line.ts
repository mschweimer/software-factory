export type Shell = "bash" | "powershell";

/** One simple command of a command line: its words, quotes removed, and its output files. */
export interface Segment {
  words: string[];
  outputs: string[];
}

/**
 * Splits a Bash or PowerShell command line into simple commands. Quoted text and heredoc
 * bodies stay data. Commands inside $(...), backticks and parentheses run as well, so they
 * become segments of their own, ahead of the command that contains them.
 */
export function splitCommandLine(line: string, shell: Shell): Segment[] {
  return new Lexer(line.replaceAll("\r\n", "\n"), shell, 0).read(false);
}

/** Longest first, so that "&&" is not taken for "&" or ">>" for ">". */
const OPERATORS = [
  "&>>",
  "&>",
  "&&",
  "||",
  "|&",
  ";",
  "|",
  "&",
  "<<<",
  "<<-",
  "<<",
  ">>",
  ">|",
  ">&",
  ">",
  "<",
];
const SEPARATORS = new Set(["&&", "||", "|&", ";", "|", "&"]);
const OUTPUTS = new Set(["&>>", "&>", ">>", ">|", ">&", ">"]);
const HEREDOCS = new Set(["<<", "<<-"]);

/** What the next word of the line is for. */
type WordRole = "argument" | "output" | "input" | "heredoc";

class Lexer {
  position: number;
  private readonly text: string;
  private readonly shell: Shell;
  private readonly segments: Segment[] = [];
  private words: string[] = [];
  private outputs: string[] = [];
  private word: string | null = null;
  private role: WordRole = "argument";
  private heredocs: string[] = [];

  constructor(text: string, shell: Shell, position: number) {
    this.text = text;
    this.shell = shell;
    this.position = position;
  }

  /** Reads to the end of the text, or with `closing` to the ")" that ends a substitution. */
  read(closing: boolean): Segment[] {
    while (this.position < this.text.length) {
      if (closing && this.text[this.position] === ")") {
        this.position++;
        break;
      }
      this.step();
    }
    this.endWord();
    this.endSegment();
    return this.segments;
  }

  private step(): void {
    const char = this.text[this.position] as string;
    const rest = this.text.slice(this.position);
    if (char === "\n") this.newline();
    else if (char === " " || char === "\t") this.blank();
    else if (char === "#" && this.word === null) this.comment();
    else if (this.shell === "bash" && rest.startsWith("$'")) this.append(this.ansiCQuoted());
    else if (char === "'") this.append(this.singleQuoted());
    else if (char === '"') this.append(this.doubleQuoted());
    else if (char === this.escapeChar()) this.escaped();
    else if (rest.startsWith("$(")) this.append(this.substitution(2));
    else if (char === "`") this.backticks();
    else if (char === "(") this.subshell();
    else if (char === ")") this.separator(1);
    else if (this.shell === "powershell" && /^@['"]\n/.test(rest)) this.hereString();
    else this.operatorOrChar(rest);
  }

  private operatorOrChar(rest: string): void {
    const operator = OPERATORS.find((candidate) => rest.startsWith(candidate));
    if (!operator) {
      this.append(rest[0] as string);
      this.position++;
    } else if (SEPARATORS.has(operator)) {
      this.separator(operator.length);
    } else {
      this.redirection(operator, rest);
    }
  }

  private escapeChar(): string {
    return this.shell === "bash" ? "\\" : "`";
  }

  private append(text: string): void {
    this.word = (this.word ?? "") + text;
  }

  private blank(): void {
    this.endWord();
    this.position++;
  }

  private newline(): void {
    this.endWord();
    this.endSegment();
    this.position++;
    for (const delimiter of this.heredocs) this.skipHeredoc(delimiter);
    this.heredocs = [];
  }

  private separator(length: number): void {
    this.endWord();
    this.endSegment();
    this.position += length;
  }

  private comment(): void {
    const end = this.text.indexOf("\n", this.position);
    this.position = end === -1 ? this.text.length : end;
  }

  private singleQuoted(): string {
    let content = "";
    for (;;) {
      const end = this.text.indexOf("'", this.position + 1);
      const stop = end === -1 ? this.text.length : end;
      content += this.text.slice(this.position + 1, stop);
      this.position = stop + 1;
      // PowerShell writes a quote inside single quotes as two quotes.
      if (this.shell === "bash" || this.text[this.position] !== "'") return content;
      content += "'";
    }
  }

  /** Bash's $'...' ends at the first quote that no backslash escapes; escapes stay as written. */
  private ansiCQuoted(): string {
    let content = "";
    this.position += 2;
    while (this.position < this.text.length && this.text[this.position] !== "'") {
      const length = this.text[this.position] === "\\" ? 2 : 1;
      content += this.text.slice(this.position, this.position + length);
      this.position += length;
    }
    this.position++;
    return content;
  }

  private doubleQuoted(): string {
    let content = "";
    this.position++;
    while (this.position < this.text.length && this.text[this.position] !== '"') {
      const char = this.text[this.position] as string;
      if (char === this.escapeChar()) {
        content += this.escapedInDoubleQuotes(this.text[this.position + 1] ?? "");
        this.position += 2;
      } else if (this.text.startsWith("$(", this.position)) {
        content += this.substitution(2);
      } else {
        content += char;
        this.position++;
      }
    }
    this.position++;
    return content;
  }

  /** Bash keeps a backslash in double quotes unless it escapes one of a few characters. */
  private escapedInDoubleQuotes(next: string): string {
    if (this.shell === "powershell" || '$`"\\\n'.includes(next)) return next;
    return `\\${next}`;
  }

  private escaped(): void {
    const next = this.text[this.position + 1];
    if (next !== "\n") this.append(next ?? "");
    this.position += 2;
  }

  /** Reads $(...) from its opening, keeps its commands, and returns its text as data. */
  private substitution(opening: number): string {
    const start = this.position;
    this.position = this.nested(start + opening);
    return this.text.slice(start, this.position);
  }

  private subshell(): void {
    this.endWord();
    this.endSegment();
    this.position = this.nested(this.position + 1);
  }

  /** Lexes up to the matching ")" and returns the position after it. */
  private nested(start: number): number {
    const inner = new Lexer(this.text, this.shell, start);
    this.segments.push(...inner.read(true));
    return inner.position;
  }

  /** Only Bash gets here: in PowerShell the backtick is the escape character. */
  private backticks(): void {
    const end = this.text.indexOf("`", this.position + 1);
    const stop = end === -1 ? this.text.length : end;
    const inner = this.text.slice(this.position + 1, stop);
    this.segments.push(...new Lexer(inner, this.shell, 0).read(false));
    this.append(this.text.slice(this.position, stop + 1));
    this.position = stop + 1;
  }

  /** PowerShell here-strings, @'...'@ and @"..."@, are data up to their closing line. */
  private hereString(): void {
    const quote = this.text[this.position + 1] as string;
    const end = this.text.indexOf(`\n${quote}@`, this.position);
    const stop = end === -1 ? this.text.length : end + 3;
    this.append(this.text.slice(this.position, stop));
    this.position = stop;
  }

  private redirection(operator: string, rest: string): void {
    // A file descriptor in front ("2>") belongs to the operator, not to the arguments.
    if (this.word !== null && /^(\d+|\*)$/.test(this.word)) this.word = null;
    this.endWord();
    const duplicate = operator === ">&" ? /^>&(\d+|-)/.exec(rest) : null;
    if (duplicate) {
      this.position += duplicate[0].length;
      return;
    }
    this.position += operator.length;
    if (OUTPUTS.has(operator)) this.role = "output";
    else if (HEREDOCS.has(operator)) this.role = "heredoc";
    else this.role = "input";
  }

  private skipHeredoc(delimiter: string): void {
    while (this.position < this.text.length) {
      const end = this.text.indexOf("\n", this.position);
      const stop = end === -1 ? this.text.length : end;
      const line = this.text.slice(this.position, stop);
      this.position = stop + 1;
      if (line.replace(/^\t+/, "") === delimiter) return;
    }
  }

  private endWord(): void {
    if (this.word === null) return;
    if (this.role === "argument") this.words.push(this.word);
    else if (this.role === "output") this.outputs.push(this.word);
    else if (this.role === "heredoc") this.heredocs.push(this.word);
    this.word = null;
    this.role = "argument";
  }

  private endSegment(): void {
    if (this.words.length > 0 || this.outputs.length > 0) {
      this.segments.push({ words: this.words, outputs: this.outputs });
    }
    this.words = [];
    this.outputs = [];
    this.role = "argument";
  }
}
