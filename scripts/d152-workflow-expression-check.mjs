#!/usr/bin/env node
// D152: review public CI workflow dispatch expressions before GitHub mirror.
// A literal backslash before GitHub's expression prefix can leave jobs queued.
// No API calls, filesystem mutation, secrets or external network use.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
export const escapedPrefix = "\\" + "$" + "{{";
export function lintWorkflowExpressions(fileName, source) {
  if (typeof source !== "string" || !fileName.endsWith(".yml")) return ["unsupported-workflow-input"];
  const issues=[];
  for (const [i, line] of source.split(/\r?\n/u).entries()) {
    // Metadata only; shell heredoc strings are not evaluated by GitHub.
    const field=/^\s*(group|runs-on):\s*(.*?)\s*$/u.exec(line);
    if (!field) continue;
    if (field[2].includes(escapedPrefix)) issues.push("escaped-expression:" + field[1] + ":line-" + (i + 1));
    if (field[1]==="runs-on" && !field[2]) issues.push("empty-runner:line-" + (i + 1));
  }
  return issues;
}
// Workflows with one name share the concurrency group built from github.workflow and
// cancel each other. GitHub compares groups without letter case; an unnamed workflow
// goes by its file path, which is unique.
export function workflowName(source) {
  const value=/^name:[ \t]*(.*?)\s*$/mu.exec(source)?.[1] ?? "";
  const quoted=/^(["'])(.*?)\1\s*(?:#.*)?$/u.exec(value);
  return (quoted ? quoted[2] : value.replace(/\s+#.*$/u,"")).toLowerCase();
}
export function scanWorkflowDirectory(dir) {
  const result=[], names=new Map();
  const files=readdirSync(dir).filter(f=>/\.ya?ml$/u.test(f)).sort();
  for (const file of files) {
    const source=readFileSync(join(dir,file),"utf8");
    const fileType=file.endsWith(".yaml")?file.replace(/\.yaml$/u,".yml"):file;
    for (const reason of lintWorkflowExpressions(fileType,source)) result.push({file,reason});
    const name=workflowName(source);
    if (names.has(name)) result.push({file,reason:"duplicate-name:"+names.get(name)});
    else if (name) names.set(name,file);
  }
  return {fileCount:files.length,errors:result};
}
// Weak "&&" guards: errexit ignores a failure of any command in an AND list except the
// last one, so "test A && test B" followed by more commands does not stop on a false A.
// The list is safe only where its status is still checked: the last statement of a script,
// subshell or function (also through a final if/case/brace), or before "|| handler".
// Also refused: a "! test" whose result nothing reads, and "set +e" (directly or by calling
// a function that leaves errexit off) with commands after it and no later "set -e".
// Known limits, not detected: "a && b || true"; anything inside "{ ...; } || handler" or in
// a function called from a condition (errexit is off there); "local x=$(a && b)" and other
// substitutions whose status the command hides; eval, sh -c and script files that are
// only written, unless a heredoc starts with a shell shebang; a Windows default shell that
// comes from a matrix.
function scanShell(src) {
  const tokens = [], subs = [], heredocs = [];
  let i = 0, line = 0;
  const pending = [];
  const nl = () => { line++; };
  function quoted(end, escapes) {
    while (i < src.length && src[i] !== end) {
      if (escapes && src[i] === "\\") i++;
      else if (end === '"' && src[i] === "$" && src[i + 1] === "(") { substitution(); continue; }
      if (src[i] === "\n") nl();
      i++;
    }
    i++;
  }
  // At "$(" or "<(" / ">(": skip to the matching ")" and remember the inner script.
  function substitution() {
    const arithmetic = src[i + 2] === "(";
    i += 2;
    const from = i, at = line;
    let depth = 1;
    while (i < src.length && depth) {
      const c = src[i];
      if (c === "\\") { i += 2; continue; }
      if (c === "'") { i++; quoted("'", false); continue; }
      if (c === '"') { i++; quoted('"', true); continue; }
      if (c === "(") depth++;
      else if (c === ")") depth--;
      else if (c === "\n") nl();
      i++;
    }
    if (!arithmetic) subs.push({ text: src.slice(from, i - 1), line: at });
  }
  function word() {
    const from = i;
    while (i < src.length && !/[\s;&|()<>]/u.test(src[i])) {
      const c = src[i];
      if (c === "\\") { if (src[i + 1] === "\n") nl(); i += 2; }
      else if (c === "'") { i++; quoted("'", false); }
      else if (c === '"') { i++; quoted('"', true); }
      else if (c === "$" && src[i + 1] === "'") { i += 2; quoted("'", true); }
      else if (c === "$" && src[i + 1] === "(") substitution();
      else if (c === "$" && src[i + 1] === "{") {
        let depth = 0;
        do { if (src[i] === "{") depth++; else if (src[i] === "}") depth--; else if (src[i] === "\n") nl(); i++; }
        while (i < src.length && depth);
      } else i++;
    }
    return src.slice(from, i);
  }
  const push = (type, value) => tokens.push({ type, value, line });
  while (i < src.length) {
    const c = src[i], two = src.slice(i, i + 2);
    if (c === " " || c === "\t" || c === "\r") i++;
    else if (two === "\\\n") { i += 2; nl(); }
    else if (c === "#") { while (i < src.length && src[i] !== "\n") i++; }
    else if (c === "\n") {
      push("op", "\n"); i++; nl();
      for (const doc of pending.splice(0)) {
        const body = [], at = line;
        while (i < src.length) {
          let end = src.indexOf("\n", i);
          if (end < 0) end = src.length;
          const text = src.slice(i, end);
          i = end + 1; nl();
          if ((doc.tabs ? text.replace(/^\t+/u, "") : text) === doc.end) break;
          body.push(text);
        }
        // A heredoc that is itself a shell script (a written wrapper) is scanned too.
        if (/^#!.*\b(?:ba)?sh\b/u.test(body[0] ?? "")) heredocs.push({ text: body.join("\n"), line: at });
      }
    } else if (src.slice(i, i + 3) === "<<<") { i += 3; push("redirect", "<<<"); }
    else if (two === "<<") {
      i += 2;
      const tabs = src[i] === "-";
      if (tabs) i++;
      while (src[i] === " ") i++;
      pending.push({ end: word().replace(/["'\\]/gu, ""), tabs });
    } else if ((c === "<" || c === ">") && src[i + 1] === "(") substitution();
    else if (two === "((" && /^(?:\n|;|&&|\|\||then|do|else|\{|!)?$/u.test(tokens.at(-1)?.value ?? "")) {
      let depth = 0;
      do { if (src[i] === "(") depth++; else if (src[i] === ")") depth--; i++; } while (i < src.length && depth);
      push("word", "((arithmetic))");
    } else if (two === "&&" || two === "||" || two === ";;") { push("op", two); i += 2; }
    else if (c === "<" || c === ">" || two === "&>") {
      const m = /^(?:&>>?|[<>]{1,2}(?:&|\|)?)/u.exec(src.slice(i));
      i += m[0].length; push("redirect", m[0]);
    } else if (";&|()".includes(c)) { push("op", c); i++; }
    else if (src.slice(i, i + 2) === "[[" && /\s/u.test(src[i + 2] ?? "")) {
      i += 2;
      while (i < src.length && !(src.slice(i, i + 2) === "]]" && /\s/u.test(src[i - 1]))) {
        if (/[\s;&|()<>]/u.test(src[i])) { if (src[i] === "\n") nl(); i++; } else word();
      }
      i += 2; push("word", "[[test]]");
    } else push("word", word());
  }
  return { tokens, nested: subs.concat(heredocs) };
}

// Lines where errexit is turned off and commands then run without it being restored.
function errexitLeaks(program) {
  const leaving = new Set();
  function scan(statements) {
    let off = null, ran = false;
    const run = node => {
      if (node.kind === "function") {
        const inner = scan([{ parts: [{ commands: [node.body] }] }]);
        if (inner.off !== null) leaving.add(node.name);
      } else if (node.kind === "group") each(node.body);
      else if (node.kind === "if") { node.conditions.forEach(each); node.branches.forEach(each); }
      else if (node.kind === "case") node.branches.forEach(each);
      else if (node.kind === "loop") { each(node.condition); each(node.body); }
      else if (node.kind === "simple") {
        const [name, ...args] = node.words;
        const flags = name === "set" ? args.join(" ") : "";
        if (/(?:^| )(?:\+[A-Za-z]*e|\+o errexit)/u.test(flags)) { off = node.line; ran = false; }
        else if (/(?:^| )(?:-[A-Za-z]*e|-[A-Za-z]*o errexit)/u.test(flags)) off = null;
        else if (leaving.has(name)) { off = node.line; ran = false; }
        else if (name !== "exit" && name !== "return") ran = true;
      }
    };
    const each = list => { for (const s of list) for (const part of s.parts) part.commands.forEach(run); };
    each(statements);
    return { off, ran };
  }
  const { off, ran } = scan(program);
  return off !== null && ran ? [off] : [];
}

export function findWeakChains(source) {
  const { tokens, nested } = scanShell(source);
  const found = [];
  let p = 0;
  const at = v => tokens[p]?.value === v;
  const skipNewlines = () => { while (at("\n")) p++; };
  const expect = v => { skipNewlines(); if (!at(v)) throw Error("shell-parse:expected " + v + " line " + ((tokens[p]?.line ?? -1) + 1)); p++; };

  function list(stops) {
    const statements = [];
    for (;;) {
      while (at("\n") || at(";")) p++;
      if (p >= tokens.length || stops.includes(tokens[p].value)) return statements;
      statements.push(andOr());
    }
  }
  function andOr() {
    const line = tokens[p].line, parts = [pipeline()], ops = [];
    while (at("&&") || at("||")) { ops.push(tokens[p++].value); skipNewlines(); parts.push(pipeline()); }
    const background = at("&");
    if (background) p++;
    return { line, parts, ops, background };
  }
  function pipeline() {
    let negated = false;
    while (at("!") || at("time")) { negated ||= at("!"); p++; }
    const commands = [command()];
    while (at("|")) { p++; if (at("&")) p++; skipNewlines(); commands.push(command()); }
    return { negated, commands };
  }
  function redirects() { while (tokens[p]?.type === "redirect") p += 2; }
  function command() {
    const t = tokens[p];
    if (!t) throw Error("shell-parse:unexpected end");
    let node;
    if (t.value === "(") { p++; node = { kind: "subshell", body: list([")"]) }; expect(")"); }
    else if (t.value === "{") { p++; node = { kind: "group", body: list(["}"]) }; expect("}"); }
    else if (t.value === "if") {
      const conditions = [], branches = [];
      do { p++; conditions.push(list(["then"])); expect("then"); branches.push(list(["elif", "else", "fi"])); } while (at("elif"));
      if (at("else")) { p++; branches.push(list(["fi"])); }
      expect("fi"); node = { kind: "if", conditions, branches };
    } else if (t.value === "while" || t.value === "until") {
      p++; const condition = list(["do"]); expect("do");
      node = { kind: "loop", condition, body: list(["done"]) }; expect("done");
    } else if (t.value === "for" || t.value === "select") {
      while (p < tokens.length && !at("do")) p++;
      expect("do"); node = { kind: "loop", condition: [], body: list(["done"]) }; expect("done");
    } else if (t.value === "case") {
      p += 2; expect("in");
      const arms = [];
      for (;;) {
        skipNewlines();
        if (at("esac")) break;
        while (p < tokens.length && !at(")")) p++;
        expect(")"); arms.push(list([";;", "esac"]));
        if (at(";;")) p++;
      }
      p++; node = { kind: "case", branches: arms };
    } else if (tokens[p + 1]?.value === "(" && tokens[p + 2]?.value === ")") {
      p += 3; skipNewlines(); node = { kind: "function", name: t.value, body: command() };
    } else {
      let words = 0;
      const start = p;
      while (p < tokens.length && (tokens[p].type !== "op" || (at("(") && /=$/u.test(tokens[p - 1].value)))) {
        if (at("(")) { while (p < tokens.length && !at(")")) p++; p++; }
        else if (tokens[p].type === "redirect") p += 2;
        else p++;
        words++;
      }
      if (!words) throw Error("shell-parse:unexpected " + t.value + " line " + (t.line + 1));
      return { kind: "simple", line: t.line + 1, words: tokens.slice(start, p).map(x => x.value) };
    }
    redirects();
    return node;
  }

  // checked: the status of this list still reaches errexit or the script's exit status.
  function walk(statements, checked) {
    statements.forEach((s, index) => {
      const tail = checked && index === statements.length - 1;
      // A failure left of the final "&&" is ignored; a final "||" has a handler.
      if (s.ops.at(-1) === "&&" && !s.background && !tail) found.push(s.line + 1);
      const only = s.parts[0];
      if (!s.ops.length && only.negated && !tail && ["test", "[", "[[test]]"].includes(only.commands[0].words?.[0]))
        found.push(s.line + 1);
      s.parts.forEach((part, n) => {
        const decided = n < s.parts.length - 1 || part.negated;
        if (!decided) for (const c of part.commands) visit(c, tail);
      });
    });
  }
  function visit(node, tail) {
    if (node.kind === "subshell") walk(node.body, true);
    else if (node.kind === "group") walk(node.body, tail);
    else if (node.kind === "function") {
      if (node.body.kind === "group" || node.body.kind === "subshell") walk(node.body.body, true);
      else visit(node.body, true);
    } else if (node.kind === "if" || node.kind === "case") for (const b of node.branches) walk(b, tail);
    else if (node.kind === "loop") walk(node.body, false);
  }
  const program = list([]);
  walk(program, true);
  if (p < tokens.length) throw Error("shell-parse:unexpected " + tokens[p].value + " line " + (tokens[p].line + 1));
  found.push(...errexitLeaks(program));
  for (const inner of nested) for (const n of findWeakChains(inner.text)) found.push(inner.line + n);
  return found.sort((a, b) => a - b);
}

// The shell of a step without its own: job defaults, workflow defaults, then Windows' pwsh.
function inheritedShell(lines, at) {
  let from = at;
  while (from >= 0 && !/^  [A-Za-z0-9_-]+:\s*(?:#.*)?$/u.test(lines[from])) from--;
  let to = at + 1;
  while (to < lines.length && !/^ {0,2}[A-Za-z0-9_-]+:/u.test(lines[to])) to++;
  const job = lines.slice(Math.max(from, 0), to).join("\n");
  const jobShell = /^    defaults:\s*\n\s+run:\s*\n(?:\s+(?!shell)[\w-]+:.*\n)*\s+shell:\s*['"]?([\w-]+)/mu.exec(job)?.[1];
  const workflowShell = /^defaults:\s*\n\s+run:\s*\n(?:\s+(?!shell)[\w-]+:.*\n)*\s+shell:\s*['"]?([\w-]+)/mu.exec(lines.join("\n"))?.[1];
  return jobShell ?? workflowShell ?? (/^    runs-on:\s*['"]?windows/mu.test(job) ? "pwsh" : undefined);
}

// Every "run:" script of a workflow, with the line it starts on. PowerShell steps are not shell.
export function workflowRunScripts(source) {
  const lines = source.split(/\r?\n/u), scripts = [];
  const indent = l => l.length - l.trimStart().length;
  for (let i = 0; i < lines.length; i++) {
    const m = /^(\s*(?:- +)?)run:(?:\s+(.*))?$/u.exec(lines[i]);
    if (!m) continue;
    const column = m[1].length, value = (m[2] ?? "").trim();
    let from = i;
    while (from > 0 && !(indent(lines[from]) < column && lines[from].trimStart().startsWith("- ")) &&
      !lines[from].slice(0, column).endsWith("- ")) from--;
    let to = i + 1;
    while (to < lines.length && (!lines[to].trim() || indent(lines[to]) >= column)) to++;
    const step = lines.slice(from, to);
    const own = step.map(l => new RegExp("^(?: {" + column + "}| {" + Math.max(column - 2, 0) + "}- )shell:\\s*['\"]?([^\\s'\"]+)", "u").exec(l)?.[1]).find(Boolean);
    const shell = own ?? inheritedShell(lines, i);
    let text = value, line = i;
    if (/^[|>][+-]?\d*(?:\s+#.*)?$/u.test(value)) {
      const body = [];
      let j = i + 1;
      while (j < lines.length && (!lines[j].trim() || indent(lines[j]) > column)) body.push(lines[j++]);
      const margin = Math.min(...body.filter(l => l.trim()).map(indent));
      text = body.map(l => l.slice(margin)).join(value.startsWith(">") ? " " : "\n");
      line = i + 1;
      i = j - 1;
    } else if (/^'.*'$/u.test(value)) text = value.slice(1, -1).replaceAll("''", "'");
    else if (/^".*"$/u.test(value)) text = value.slice(1, -1).replace(/\\(["\\])/gu, "$1");
    if (!/^(?:pwsh|powershell|cmd|python)/u.test(shell ?? "")) scripts.push({ text, line });
  }
  return scripts;
}
export function lintShellChains(fileName, source) {
  try {
    const units = fileName.endsWith(".sh") ? [{ text: source, line: 0 }] : workflowRunScripts(source);
    // GitHub replaces ${{ ... }} before the shell reads the script.
    return units.flatMap(u => findWeakChains(u.text.replace(/\$\{\{.*?\}\}/gu, "X")).map(n => "weak-guard:line-" + (u.line + n)));
  } catch {
    return ["shell-parse"];
  }
}
export function scanShellGuards(workflowDir, scriptDir) {
  const result = [];
  for (const [dir, pattern] of [[workflowDir, /\.ya?ml$/u], [scriptDir, /\.sh$/u]]) {
    for (const file of readdirSync(dir).filter(f => pattern.test(f)).sort()) {
      for (const reason of lintShellChains(file, readFileSync(join(dir, file), "utf8"))) result.push({ file, reason });
    }
  }
  return result;
}
if (process.argv[1]?.endsWith("d152-workflow-expression-check.mjs")) {
  try {
    const folder=process.argv[2] || ".github/workflows";
    const result=scanWorkflowDirectory(folder);
    result.errors.push(...scanShellGuards(folder, process.argv[3] || "scripts"));
    for (const e of result.errors) console.error("D152_WORKFLOW_EXPR_REJECT "+e.file+" "+e.reason);
    if (result.errors.length) process.exitCode=1;
    else console.log("D152_WORKFLOW_EXPR_PASS workflow_count="+result.fileCount);
  } catch {
    console.error("D152_WORKFLOW_EXPR_REJECT scan-error");
    process.exitCode=1;
  }
}
