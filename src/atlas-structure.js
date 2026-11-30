import { parse } from "./vendor/babel-parser.cjs";
import posix from "node:path/posix";

export const scriptPath = /\.(?:[cm]?[jt]sx?)$/i;
export function roleOf(path) {
  if (
    /(^|\/)(__tests__|test[s]?|spec[s]?|fixtures?)(\/|$)|[.-](spec|test)\./i.test(
      path,
    )
  )
    return "test";
  if (
    /(^|\/)(package\.json|pyproject\.toml|cargo\.toml|go\.mod|pom\.xml)$/i.test(
      path,
    )
  )
    return "manifest";
  if (/\.(mdx?|rst|txt)$/i.test(path) || /(^|\/)readme$/i.test(path))
    return "document";
  return "source";
}

function scriptStructure(path, source) {
  const plugins = [];
  if (/\.[cm]?tsx?$/i.test(path)) plugins.push("typescript");
  if (/\.[jt]sx?$/i.test(path)) plugins.push("jsx");
  const root = parse(source, {
    sourceType: "unambiguous",
    plugins,
    attachComment: false,
  });
  const symbols = [],
    refs = [],
    facts = [],
    stack = [root.program];
  const expr = (n) =>
    n ? source.slice(n.start, n.end).replace(/\s+/g, " ").slice(0, 170) : "";
  function outcome(n) {
    if (n?.type === "BlockStatement") n = n.body[0];
    if (n?.type === "ReturnStatement")
      return ["return", expr(n.argument) || "undefined"];
    if (n?.type === "ThrowStatement") return ["throw", expr(n.argument)];
    return null;
  }
  while (stack.length) {
    const n = stack.pop();
    if (
      n.type === "ImportDeclaration" ||
      (n.type.startsWith("Export") && n.source)
    ) {
      const names =
        n.specifiers?.map((s) => s.imported?.name || s.local?.name || "") || [];
      for (const name of names.length ? names : [""])
        refs.push([n.source.value, name, n.loc.start.line]);
    } else if (
      n.type === "CallExpression" &&
      (n.callee.name === "require" || n.callee.type === "Import")
    ) {
      const value = n.arguments[0]?.value;
      if (typeof value === "string") refs.push([value, "", n.loc.start.line]);
    }
    if (facts.length < 1500) {
      if (n.type === "CallExpression" && roleOf(path) === "test") {
        const fn = expr(n.callee),
          [arg, expected] = n.arguments;
        if (
          /^(?:assert\.(?:strictEqual|equal)|t\.(?:is|equal))$/.test(fn) &&
          arg &&
          [
            "StringLiteral",
            "NumericLiteral",
            "BooleanLiteral",
            "NullLiteral",
          ].includes(expected?.type)
        )
          facts.push([
            n.loc.start.line,
            "predict",
            expr(arg),
            JSON.stringify(expected.value ?? null),
          ]);
      }
      if (n.type === "IfStatement" && outcome(n.consequent))
        facts.push([
          n.loc.start.line,
          "if",
          expr(n.test),
          ...outcome(n.consequent),
        ]);
      else if (n.type === "ReturnStatement" && n.argument)
        facts.push([n.loc.start.line, "return", expr(n.argument)]);
      else if (n.type === "ForOfStatement")
        facts.push([n.loc.start.line, "each", expr(n.right), expr(n.left)]);
    }
    const name = n.id?.name || n.key?.name;
    if (name && /Declaration$|Declarator$|Method$/.test(n.type))
      symbols.push([name, n.loc.start.line, n.loc.end.line]);
    for (const child of Object.values(n)) {
      if (Array.isArray(child)) {
        for (const part of child) if (part?.type) stack.push(part);
      } else if (child?.type) stack.push(child);
    }
  }
  return {
    syntax: "babel",
    facts: facts.sort((a, b) => a[0] - b[0]),
    symbols: symbols.sort((a, b) => a[1] - b[1]).slice(0, 1000),
    refs: refs.slice(0, 1000),
  };
}

export function passages(file) {
  const lines = file.text.split("\n"),
    chunks = [];
  const anchors = new Map();
  for (const [name, start, end] of file.symbols || []) {
    if (end > start || !anchors.has(start)) anchors.set(start, name);
  }
  let start = 1,
    title = posix.basename(file.path),
    length = 0;
  function add(end) {
    const body = lines.slice(start - 1, end).join("\n");
    if (body.trim())
      chunks.push({ start, end, title, body: body.slice(0, 5500) });
  }
  for (let i = 1; i <= lines.length; i++) {
    const line = lines[i - 1];
    const heading =
      file.role === "document" && line.match(/^#{1,5}\s+(.{1,160})/);
    const label = heading?.[1] || anchors.get(i);
    if (
      i > start &&
      (i - start >= 32 ||
        length + line.length > 5000 ||
        (label && (heading || i - start >= 6)))
    ) {
      add(i - 1);
      start = i;
      length = 0;
    }
    if (label && i === start) title = label;
    length += line.length + 1;
  }
  add(lines.length);
  return chunks;
}

export function structure(file) {
  file.role = roleOf(file.path);
  if (scriptPath.test(file.path)) {
    try {
      Object.assign(file, scriptStructure(file.path, file.text));
    } catch {
      file.syntax = "text-fallback";
    }
  }
  file.syntax ||= "text";
  file.symbols ||= [];
  file.refs ||= [];
  if (posix.basename(file.path) === "package.json") {
    try {
      const pkg = JSON.parse(file.text);
      const bins =
        typeof pkg.bin === "string" ? [pkg.bin] : Object.values(pkg.bin || {});
      for (const entry of [pkg.main, ...bins].filter(
        (e) => typeof e === "string",
      )) {
        const line =
          file.text
            .split("\n")
            .findIndex((s) => s.includes(JSON.stringify(entry))) + 1;
        if (line)
          file.refs.push([
            entry.startsWith(".") ? entry : "./" + entry,
            "",
            line,
          ]);
      }
    } catch {
      file.syntax = "text-fallback";
    }
  }
  return file;
}

const suffixes = [
  "",
  ".js",
  ".ts",
  ".tsx",
  ".jsx",
  ".mjs",
  ".cjs",
  ".mts",
  ".cts",
  ".json",
  ".py",
  "/index.js",
  "/index.ts",
  "/index.tsx",
  "/index.jsx",
  "/__init__.py",
];
export function resolveRef(path, [specifier, symbol], paths) {
  const dir = posix.dirname(path);
  const bases = [];
  if (path.endsWith(".py")) {
    const dots = specifier.match(/^\.+/)?.[0].length || 0;
    const base = specifier.slice(dots).replaceAll(".", "/");
    const module = dots ? posix.join(dir, "../".repeat(dots - 1), base) : base;
    if (symbol && symbol !== "*") bases.push(posix.join(module, symbol));
    if (module) bases.push(module);
    if (!dots) bases.push("src/" + module);
  } else if (specifier.startsWith(".")) {
    const base = posix.normalize(posix.join(dir, specifier));
    bases.push(base);
    if (base.endsWith(".js")) bases.push(base.slice(0, -3));
  }
  for (const base of bases)
    for (const ext of suffixes) if (paths.has(base + ext)) return base + ext;
  return null;
}
