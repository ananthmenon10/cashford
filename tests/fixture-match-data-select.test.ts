// Reads of cashford.fixture_match_data must name their columns. A `select("*")` on this table
// was the cause of the Sept 2026 Supabase egress overage: each row carries large ESPN payloads.
//
// This scan walks the TypeScript parse tree (same approach as tests/phase3/copy-scan-ast.ts), so
// it does not care about quote style or line breaks. It flags any `.select(...)` call whose chain
// starts at `.from("fixture_match_data")` and that either has no argument (PostgREST treats a bare
// `.select()` as `*`) or passes a literal whose column list contains `*`.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "..");
const SCAN_DIRS = ["app", "components", "lib", "scripts"];
const SCAN_EXT = /\.(ts|tsx|mts|js|mjs)$/;
const TABLE = "fixture_match_data";

// Known uses, as "<file>:<line>". Each entry needs a reason. Remove an entry once the code names
// its columns; the test fails if an entry no longer matches anything, so the list cannot go stale.
const ALLOWLIST: Record<string, string> = {
  // Page-load read on the match detail page (one row per view, not a poller). Left as is until
  // the owner decides whether to name the columns here.
  "lib/match-detail-load.ts:238": "page-load read awaiting the owner's decision",
};

function literalString(node: ts.Node): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) {
    return node.head.text + node.templateSpans.map((s) => s.literal.text).join("");
  }
  return null;
}

function unwrap(node: ts.Expression): ts.Expression {
  let e = node;
  while (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isNonNullExpression(e)) {
    e = e.expression;
  }
  return e;
}

// Walks down a call chain like `admin.from("x").select("*")` from the `.select` call towards its
// root, and returns the table name passed to the nearest `.from(...)` if it is a literal.
function tableOfChain(call: ts.CallExpression): string | null {
  let e: ts.Expression = unwrap(call.expression);
  while (true) {
    if (ts.isPropertyAccessExpression(e)) {
      e = unwrap(e.expression);
      continue;
    }
    if (ts.isCallExpression(e)) {
      const callee = unwrap(e.expression);
      if (ts.isPropertyAccessExpression(callee) && callee.name.text === "from") {
        const arg = e.arguments[0];
        return arg ? literalString(unwrap(arg)) : null;
      }
      e = callee;
      continue;
    }
    return null;
  }
}

function selectsAll(call: ts.CallExpression): boolean {
  const arg = call.arguments[0];
  if (!arg) return true;
  const text = literalString(unwrap(arg));
  if (text === null) return false; // a named constant such as MATCH_DATA_CACHE_COLUMNS
  return text.split(",").some((col) => col.trim() === "*");
}

export function wildcardSelects(src: string, fileName: string): number[] {
  const kind = fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(fileName, src, ts.ScriptTarget.Latest, true, kind);
  const lines: number[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node)) {
      const callee = unwrap(node.expression);
      if (
        ts.isPropertyAccessExpression(callee) &&
        callee.name.text === "select" &&
        tableOfChain(node) === TABLE &&
        selectsAll(node)
      ) {
        // Report the line of the `.from(` call, which is where a reader would look.
        const pos = callee.name.getStart(sf);
        const fromText = src.lastIndexOf(".from(", pos);
        const at = fromText >= 0 ? fromText : pos;
        lines.push(sf.getLineAndCharacterOfPosition(at).line + 1);
      }
    }
    node.forEachChild(visit);
  };
  visit(sf);
  return lines;
}

function listFiles(dir: string): string[] {
  const abs = path.join(ROOT, dir);
  let entries: string[];
  try {
    entries = readdirSync(abs);
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const name of entries) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const rel = path.join(dir, name);
    if (statSync(path.join(ROOT, rel)).isDirectory()) out.push(...listFiles(rel));
    else if (SCAN_EXT.test(name)) out.push(rel);
  }
  return out;
}

describe("wildcardSelects finds wildcard reads of fixture_match_data", () => {
  const hit = (src: string) => wildcardSelects(src, "x.ts");

  it("flags double, single and backtick quotes", () => {
    expect(hit(`a.from("fixture_match_data").select("*")`)).toEqual([1]);
    expect(hit(`a.from('fixture_match_data').select('*')`)).toEqual([1]);
    expect(hit("a.from(`fixture_match_data`).select(`*`)")).toEqual([1]);
  });

  it("flags a bare select() with no argument", () => {
    expect(hit(`a.from("fixture_match_data").select()`)).toEqual([1]);
  });

  it("flags a chain split across lines, with spaces inside the quotes", () => {
    const src = ["const r = await admin", '  .from("fixture_match_data")', '  .select( " * " )'].join("\n");
    expect(hit(src)).toEqual([2]);
  });

  it("flags * mixed into a column list", () => {
    expect(hit(`a.from("fixture_match_data").select("fixture_id, *")`)).toEqual([1]);
  });

  it("flags select() after a write, which returns every column", () => {
    expect(hit(`a.from("fixture_match_data").upsert(p).select()`)).toEqual([1]);
  });

  it("allows named columns, a named constant, and other tables", () => {
    expect(hit(`a.from("fixture_match_data").select("fixture_id, frozen_at")`)).toEqual([]);
    expect(hit(`a.from("fixture_match_data").select(COLUMNS)`)).toEqual([]);
    expect(hit(`a.from("fixture_insights").select("*")`)).toEqual([]);
    expect(hit(`a.from("fixture_match_data").upsert(p)`)).toEqual([]);
  });
});

describe("app code names its columns when it reads fixture_match_data", () => {
  const found: string[] = [];
  for (const dir of SCAN_DIRS) {
    for (const rel of listFiles(dir)) {
      const src = readFileSync(path.join(ROOT, rel), "utf8");
      if (!src.includes(TABLE)) continue;
      for (const line of wildcardSelects(src, rel)) found.push(`${rel.split(path.sep).join("/")}:${line}`);
    }
  }

  it("has no wildcard reads outside the allowlist", () => {
    expect(found.filter((loc) => !(loc in ALLOWLIST))).toEqual([]);
  });

  it("has no stale allowlist entries", () => {
    expect(Object.keys(ALLOWLIST).filter((loc) => !found.includes(loc))).toEqual([]);
  });
});
