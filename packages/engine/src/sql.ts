/**
 * Deterministic BigQuery subset parser.
 * Production seam: SQLGlot lineage(), dialect bigquery. If the AST is a Command
 * (procedural SQL), fail closed the same way this module quarantines EXECUTE IMMEDIATE.
 */
import { isThreePart, tableName } from "./identity";
import type { JoinEquality, PhysicalColumn } from "./types";

export type SchemaCatalog = Record<string, string[]>;

export interface OutputColumn {
  name: string;
  inputs: PhysicalColumn[];
  expression: string;
  transformation: "identity" | "expression";
}

export interface ParsedQuery {
  inputs: string[];
  outputs: OutputColumn[];
  joins: JoinEquality[];
  unresolved: string[];
}

export interface SqlStatement {
  kind: "ctas" | "insert" | "view";
  target?: string;
  query: ParsedQuery;
  sql: string;
}

export interface ScriptException {
  reason: string;
  hints: string[];
  sql: string;
}

export interface ScriptResult {
  statements: SqlStatement[];
  exceptions: ScriptException[];
}

const KEYWORDS = new Set(
  `select from where group by order limit qualify having inner left right full cross join on as and or not case when then else end with distinct cast safe_cast over partition rows range between in is null true false interval date timestamp datetime time string int64 float64 numeric bool boolean array struct unnest using lateral union all except intersect create or replace table view procedure begin declare set execute immediate insert into values if elseif loop while return call recursive partition cluster options`.split(
    /\s+/,
  ),
);

export function parseBigQueryScript(sql: string, schema: SchemaCatalog): ScriptResult {
  const cleaned = stripSqlComments(sql).trim();
  if (!cleaned) return { statements: [], exceptions: [{ reason: "Empty script.", hints: [], sql: "" }] };
  const chunks = partitionScript(cleaned);
  const statements: SqlStatement[] = [];
  const exceptions: ScriptException[] = [];
  for (const chunk of chunks) {
    if (chunk.kind === "procedure") {
      exceptions.push(procedureException(chunk.text));
      continue;
    }
    const parsed = parseSqlChunk(chunk.text, schema);
    if (parsed.exception) exceptions.push(parsed.exception);
    if (parsed.statement) statements.push(parsed.statement);
  }
  return { statements, exceptions };
}

export function stripSqlComments(sql: string): string {
  let out = "";
  let i = 0;
  type Mode = "code" | "sq" | "dq" | "bt" | "line" | "block";
  let mode: Mode = "code";
  while (i < sql.length) {
    const c = sql[i];
    const n = sql[i + 1];
    if (mode === "code") {
      if (c === "-" && n === "-") {
        mode = "line";
        i += 2;
        continue;
      }
      if (c === "/" && n === "*") {
        mode = "block";
        i += 2;
        continue;
      }
      if (c === "'") mode = "sq";
      else if (c === '"') mode = "dq";
      else if (c === "`") mode = "bt";
      out += c;
      i++;
      continue;
    }
    if (mode === "line") {
      if (c === "\n") {
        mode = "code";
        out += c;
      }
      i++;
      continue;
    }
    if (mode === "block") {
      if (c === "*" && n === "/") {
        mode = "code";
        i += 2;
        out += " ";
        continue;
      }
      if (c === "\n") out += "\n";
      i++;
      continue;
    }
    out += c;
    if (mode === "sq" && c === "'" && n === "'") {
      out += n;
      i += 2;
      continue;
    }
    if ((mode === "sq" && c === "'") || (mode === "dq" && c === '"') || (mode === "bt" && c === "`")) mode = "code";
    i++;
  }
  return out;
}

function procedureException(sql: string): ScriptException {
  const dynamic = /\bEXECUTE\s+IMMEDIATE\b/i.test(sql) || /\bCONCAT\s*\(/i.test(sql);
  return {
    reason: dynamic
      ? "Procedural script builds SQL at runtime (EXECUTE IMMEDIATE / CONCAT). Static parse cannot certify edges."
      : "CREATE PROCEDURE body is outside the deterministic subset. Split static statements or send the body to the exception path.",
    hints: backtickRefs(sql),
    sql: sql.trim(),
  };
}

function backtickRefs(sql: string): string[] {
  const found = new Set<string>();
  const re = /`([^`]+)`/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(sql))) {
    const name = tableName(match[1]);
    if (isThreePart(name)) found.add(name);
  }
  return [...found];
}

interface Chunk {
  kind: "sql" | "procedure";
  text: string;
}

function partitionScript(sql: string): Chunk[] {
  const chunks: Chunk[] = [];
  let i = 0;
  let start = 0;
  let paren = 0;
  let mode: "code" | "sq" | "dq" | "bt" = "code";
  while (i < sql.length) {
    const c = sql[i];
    const n = sql[i + 1];
    if (mode === "code") {
      if (c === "'") mode = "sq";
      else if (c === '"') mode = "dq";
      else if (c === "`") mode = "bt";
      else if (c === "(") paren++;
      else if (c === ")") paren = Math.max(0, paren - 1);
      else if (paren === 0 && startsWithWord(sql, i, "CREATE")) {
        const procAt = indexOfWord(sql.slice(i), "PROCEDURE");
        const createEnd = i + 80;
        if (procAt !== -1 && i + procAt < createEnd) {
          if (i > start && sql.slice(start, i).trim()) chunks.push({ kind: "sql", text: sql.slice(start, i).trim() });
          const end = consumeProcedure(sql, i);
          chunks.push({ kind: "procedure", text: sql.slice(i, end).trim() });
          i = end;
          start = end;
          continue;
        }
      } else if (c === ";" && paren === 0) {
        const text = sql.slice(start, i).trim();
        if (text) chunks.push({ kind: "sql", text });
        i++;
        start = i;
        continue;
      }
      i++;
      continue;
    }
    if (mode === "sq" && c === "'" && n === "'") {
      i += 2;
      continue;
    }
    if ((mode === "sq" && c === "'") || (mode === "dq" && c === '"') || (mode === "bt" && c === "`")) mode = "code";
    i++;
  }
  const tail = sql.slice(start).trim().replace(/;$/, "").trim();
  if (tail) chunks.push({ kind: "sql", text: tail });
  return chunks;
}

function consumeProcedure(sql: string, start: number): number {
  const begin = indexOfWord(sql.slice(start), "BEGIN");
  if (begin === -1) {
    const semi = sql.indexOf(";", start);
    return semi === -1 ? sql.length : semi + 1;
  }
  let i = start + begin + "BEGIN".length;
  let depth = 1;
  let mode: "code" | "sq" | "dq" | "bt" = "code";
  while (i < sql.length) {
    const c = sql[i];
    const n = sql[i + 1];
    if (mode === "code") {
      if (c === "'") mode = "sq";
      else if (c === '"') mode = "dq";
      else if (c === "`") mode = "bt";
      else if (startsWithWord(sql, i, "BEGIN")) {
        depth++;
        i += 5;
        continue;
      } else if (startsWithWord(sql, i, "END")) {
        depth--;
        i += 3;
        if (depth === 0) {
          while (i < sql.length && sql[i] !== ";") i++;
          return Math.min(sql.length, i + 1);
        }
        continue;
      }
      i++;
      continue;
    }
    if (mode === "sq" && c === "'" && n === "'") {
      i += 2;
      continue;
    }
    if ((mode === "sq" && c === "'") || (mode === "dq" && c === '"') || (mode === "bt" && c === "`")) mode = "code";
    i++;
  }
  return sql.length;
}

function parseSqlChunk(sql: string, schema: SchemaCatalog): { statement?: SqlStatement; exception?: ScriptException } {
  const trimmed = sql.trim().replace(/;$/, "").trim();
  if (!trimmed) return {};
  if (/\bEXECUTE\s+IMMEDIATE\b/i.test(trimmed)) {
    return { exception: procedureException(trimmed) };
  }
  if (hasTopKeyword(trimmed, "UNION")) {
    return { exception: { reason: "UNION is outside this subset. Use SQLGlot for set operations.", hints: backtickRefs(trimmed), sql: trimmed } };
  }
  const create = matchCreate(trimmed);
  if (create) {
    const query = parseQuery(create.query, schema);
    if (query.unresolved.length) {
      return { exception: { reason: query.unresolved.join(" "), hints: query.inputs, sql: trimmed } };
    }
    return { statement: { kind: create.kind, target: create.target, query, sql: trimmed } };
  }
  const insert = matchInsert(trimmed);
  if (insert) {
    const query = parseQuery(insert.query, schema);
    if (query.unresolved.length) {
      return { exception: { reason: query.unresolved.join(" "), hints: query.inputs, sql: trimmed } };
    }
    return { statement: { kind: "insert", target: insert.target, query, sql: trimmed } };
  }
  if (/^\s*(WITH|SELECT)\b/i.test(trimmed)) {
    const query = parseQuery(trimmed, schema);
    if (query.unresolved.length) {
      return { exception: { reason: query.unresolved.join(" "), hints: query.inputs, sql: trimmed } };
    }
    return { statement: { kind: "view", query, sql: trimmed } };
  }
  return {
    exception: {
      reason: "Statement is not a SELECT, CTAS, CREATE VIEW, or INSERT this parser can certify.",
      hints: backtickRefs(trimmed),
      sql: trimmed,
    },
  };
}

function matchCreate(sql: string): { kind: "ctas" | "view"; target: string; query: string } | null {
  if (!/^\s*CREATE\b/i.test(sql)) return null;
  const kind = /^\s*CREATE\s+(?:OR\s+REPLACE\s+)?VIEW\b/i.test(sql) ? "view" : /^\s*CREATE\s+(?:OR\s+REPLACE\s+)?TABLE\b/i.test(sql) ? "ctas" : null;
  if (!kind) return null;
  const nameAt = skipWords(sql, kind === "view" ? ["create", "or", "replace", "view", "if", "not", "exists"] : ["create", "or", "replace", "table", "if", "not", "exists"]);
  const ident = readIdent(sql, nameAt);
  if (!ident) return null;
  const target = tableName(ident.name);
  if (!isThreePart(target)) return null;
  const asAt = indexOfWord(sql.slice(ident.next), "AS");
  if (asAt === -1) return null;
  const query = sql.slice(ident.next + asAt + 2).trim();
  return { kind, target, query };
}

function matchInsert(sql: string): { target: string; query: string } | null {
  if (!/^\s*INSERT\s+INTO\b/i.test(sql)) return null;
  const nameAt = skipWords(sql, ["insert", "into"]);
  const ident = readIdent(sql, nameAt);
  if (!ident) return null;
  const target = tableName(ident.name);
  if (!isThreePart(target)) return null;
  let i = ident.next;
  if (sql[i] === "(") {
    const end = matchParen(sql, i);
    if (end === -1) return null;
    i = end + 1;
  }
  const rest = sql.slice(i).trim();
  const selectAt = indexOfWord(rest, "SELECT");
  const withAt = indexOfWord(rest, "WITH");
  const at = selectAt === -1 ? withAt : withAt === -1 ? selectAt : Math.min(selectAt, withAt);
  if (at === -1) return null;
  return { target, query: rest.slice(at).trim() };
}

interface Cte {
  name: string;
  outputs: OutputColumn[];
}

function parseQuery(query: string, schema: SchemaCatalog): ParsedQuery {
  const { ctes, main } = splitWith(query);
  const analyzed: Cte[] = [];
  const cteNames = new Set(ctes.map((c) => c.name.toLowerCase()));
  for (const cte of ctes) {
    const body = parseSelectBody(cte.body, schema, analyzed, cteNames);
    if (body.unresolved.length) {
      return { inputs: body.inputs, outputs: [], joins: [], unresolved: body.unresolved.map((u) => `CTE ${cte.name}: ${u}`) };
    }
    analyzed.push({ name: cte.name.toLowerCase(), outputs: body.outputs });
  }
  return parseSelectBody(main, schema, analyzed, cteNames);
}

function splitWith(query: string): { ctes: { name: string; body: string }[]; main: string } {
  const start = skipSpace(query, 0);
  if (!startsWithWord(query, start, "WITH")) return { ctes: [], main: query.trim() };
  if (startsWithWord(query, skipSpace(query, start + 4), "RECURSIVE")) {
    return { ctes: [], main: query };
  }
  let i = skipSpace(query, start + 4);
  const ctes: { name: string; body: string }[] = [];
  while (i < query.length) {
    const ident = readIdent(query, i);
    if (!ident) break;
    i = skipSpace(query, ident.next);
    if (!startsWithWord(query, i, "AS")) break;
    i = skipSpace(query, i + 2);
    if (query[i] !== "(") break;
    const end = matchParen(query, i);
    if (end === -1) break;
    ctes.push({ name: tableName(ident.name), body: query.slice(i + 1, end) });
    i = skipSpace(query, end + 1);
    if (query[i] === ",") {
      i = skipSpace(query, i + 1);
      continue;
    }
    break;
  }
  return { ctes, main: query.slice(i).trim() };
}

function parseSelectBody(query: string, schema: SchemaCatalog, ctes: Cte[], cteNames: Set<string>): ParsedQuery {
  const text = query.trim();
  if (hasTopKeyword(text, "UNION")) {
    return { inputs: [], outputs: [], joins: [], unresolved: ["UNION is outside this subset."] };
  }
  const bounds = selectFromBounds(text);
  if (!bounds) return { inputs: [], outputs: [], joins: [], unresolved: ["No top-level SELECT … FROM."] };
  const items = splitCsv(text.slice(bounds.select, bounds.fromKeyword)).map((s) => s.trim()).filter(Boolean);
  const fromClause = text.slice(bounds.fromEnd, bounds.fromStop);
  const factors = parseFromItems(fromClause);
  if (!factors.length) return { inputs: [], outputs: [], joins: [], unresolved: ["FROM clause did not yield a table or CTE."] };

  interface Binding {
    alias: string;
    kind: "table" | "cte";
    table?: string;
    cte?: string;
  }
  const bindings: Binding[] = [];
  const unresolved: string[] = [];
  for (const factor of factors) {
    const source = tableName(factor.source);
    if (source.includes(".")) {
      if (!isThreePart(source)) unresolved.push(`Table ${source} is not project.dataset.table.`);
      else if (!schema[source]) unresolved.push(`No catalog entry for ${source}. Refusing to invent columns.`);
      else bindings.push({ alias: (factor.alias || source.split(".")[2]).toLowerCase(), kind: "table", table: source });
    } else if (cteNames.has(source) || ctes.some((c) => c.name === source)) {
      bindings.push({ alias: (factor.alias || source).toLowerCase(), kind: "cte", cte: source });
    } else {
      unresolved.push(`Unqualified name ${source} is not a CTE. Three-part names are required for physical tables.`);
    }
  }
  if (unresolved.length) return { inputs: [], outputs: [], joins: [], unresolved };

  const inputs = [...new Set(bindings.filter((b) => b.table).map((b) => b.table as string))];
  for (const binding of bindings.filter((b) => b.cte)) {
    const cte = ctes.find((c) => c.name === binding.cte);
    for (const output of cte?.outputs ?? []) {
      for (const input of output.inputs) {
        if (!inputs.includes(input.table)) inputs.push(input.table);
      }
    }
  }

  if (items.some((item) => item === "*" || /^\*\s*$/.test(item))) {
    if (bindings.length !== 1) {
      return { inputs, outputs: [], joins: [], unresolved: ["Bare SELECT * across multiple inputs is ambiguous. Name the columns."] };
    }
    const only = bindings[0];
    const cols = only.kind === "table" ? schema[only.table as string] : (ctes.find((c) => c.name === only.cte)?.outputs.map((o) => o.name) ?? []);
    items.splice(0, items.length, ...cols.map((c) => `${only.alias}.${c}`));
  }

  const outputs: OutputColumn[] = [];
  for (const item of items) {
    if (/\.\*$/.test(item.replace(/\s+/g, ""))) {
      const alias = item.replace(/\s+/g, "").slice(0, -2).toLowerCase();
      const binding = bindings.find((b) => b.alias === alias);
      if (!binding) {
        unresolved.push(`Unknown star alias ${alias}.`);
        continue;
      }
      const cols = binding.kind === "table" ? schema[binding.table as string] : (ctes.find((c) => c.name === binding.cte)?.outputs.map((o) => o.name) ?? []);
      for (const col of cols) outputs.push(resolveOutput(`${alias}.${col}`, col, bindings, ctes, schema, unresolved));
      continue;
    }
    const { expr, alias } = splitAlias(item);
    outputs.push(resolveOutput(expr, alias, bindings, ctes, schema, unresolved));
  }

  const joins: JoinEquality[] = [];
  for (const factor of factors) {
    if (!factor.on) continue;
    const eqs = factor.on.split(/\bAND\b/i);
    for (const eq of eqs) {
      const sides = eq.split("=");
      if (sides.length !== 2) continue;
      const left = singlePhysical(sides[0], bindings, ctes, schema);
      const right = singlePhysical(sides[1], bindings, ctes, schema);
      if (left && right) joins.push({ left, right });
    }
  }

  return { inputs, outputs, joins, unresolved };
}

function resolveOutput(
  expr: string,
  alias: string,
  bindings: { alias: string; kind: "table" | "cte"; table?: string; cte?: string }[],
  ctes: Cte[],
  schema: SchemaCatalog,
  unresolved: string[],
): OutputColumn {
  const refs = expressionRefs(expr);
  const physical: PhysicalColumn[] = [];
  for (const ref of refs) {
    const cols = resolveRef(ref, bindings, ctes, schema);
    if (!cols) unresolved.push(`Could not bind ${ref.qualifier ? `${ref.qualifier}.` : ""}${ref.column}.`);
    else physical.push(...cols);
  }
  const identity = refs.length === 1 && physical.length === 1 && new RegExp(`^(?:[A-Za-z_][\\w]*\\.)?${physical[0].column}$`, "i").test(expr.trim());
  return {
    name: alias.toLowerCase(),
    inputs: dedupeCols(physical),
    expression: expr.trim(),
    transformation: identity ? "identity" : "expression",
  };
}

function singlePhysical(
  expr: string,
  bindings: { alias: string; kind: "table" | "cte"; table?: string; cte?: string }[],
  ctes: Cte[],
  schema: SchemaCatalog,
): PhysicalColumn | null {
  const refs = expressionRefs(expr);
  if (refs.length !== 1) return null;
  const cols = resolveRef(refs[0], bindings, ctes, schema);
  if (!cols || cols.length !== 1) return null;
  return cols[0];
}

function resolveRef(
  ref: { qualifier?: string; column: string },
  bindings: { alias: string; kind: "table" | "cte"; table?: string; cte?: string }[],
  ctes: Cte[],
  schema: SchemaCatalog,
): PhysicalColumn[] | null {
  const column = ref.column.toLowerCase();
  const qualifier = ref.qualifier;
  const pool = qualifier ? bindings.filter((b) => b.alias === qualifier.toLowerCase()) : bindings;
  if (!pool.length) return null;
  if (!ref.qualifier && pool.length > 1) {
    const owners = pool.filter((b) => bindingHas(b, column, ctes, schema));
    if (owners.length !== 1) return null;
    return columnsFor(owners[0], column, ctes, schema);
  }
  if (pool.length !== 1) return null;
  return columnsFor(pool[0], column, ctes, schema);
}

function bindingHas(binding: { kind: "table" | "cte"; table?: string; cte?: string }, column: string, ctes: Cte[], schema: SchemaCatalog): boolean {
  if (binding.kind === "table") return (schema[binding.table as string] ?? []).includes(column);
  return (ctes.find((c) => c.name === binding.cte)?.outputs ?? []).some((o) => o.name === column);
}

function columnsFor(binding: { kind: "table" | "cte"; table?: string; cte?: string }, column: string, ctes: Cte[], schema: SchemaCatalog): PhysicalColumn[] | null {
  if (binding.kind === "table") {
    if (!(schema[binding.table as string] ?? []).includes(column)) return null;
    return [{ table: binding.table as string, column }];
  }
  const output = ctes.find((c) => c.name === binding.cte)?.outputs.find((o) => o.name === column);
  if (!output) return null;
  return output.inputs;
}

function expressionRefs(expr: string): { qualifier?: string; column: string }[] {
  const stripped = expr.replace(/'(?:''|[^'])*'/g, " ").replace(/"(?:\\"|[^"])*"/g, " ");
  const refs: { qualifier?: string; column: string }[] = [];
  const qualified = /([A-Za-z_][\w]*)\.([A-Za-z_][\w]*)/g;
  let match: RegExpExecArray | null;
  while ((match = qualified.exec(stripped))) {
    refs.push({ qualifier: match[1], column: match[2] });
  }
  const bareSource = stripped.replace(/([A-Za-z_][\w]*)\.([A-Za-z_][\w]*)/g, " ");
  const ident = /[A-Za-z_][\w]*/g;
  while ((match = ident.exec(bareSource))) {
    const word = match[1] ? match[0] : match[0];
    const name = match[0];
    if (KEYWORDS.has(name.toLowerCase())) continue;
    const after = bareSource.slice(match.index + name.length).trimStart();
    if (after.startsWith("(")) continue;
    if (word) refs.push({ column: name });
  }
  return refs;
}

function splitAlias(item: string): { expr: string; alias: string } {
  const asMatch = item.match(/^(.*)\s+\bAS\b\s+(`[^`]+`|[A-Za-z_][\w]*)$/i);
  if (asMatch) return { expr: asMatch[1].trim(), alias: tableName(asMatch[2]) };
  const dotted = item.trim().match(/^([A-Za-z_][\w]*)\.([A-Za-z_][\w]*)$/);
  if (dotted) return { expr: item.trim(), alias: dotted[2] };
  const trailing = item.match(/^(.*\S)\s+([A-Za-z_][\w]*)$/);
  if (trailing && !KEYWORDS.has(trailing[2].toLowerCase())) return { expr: trailing[1].trim(), alias: trailing[2] };
  const plain = item.trim().match(/^([A-Za-z_][\w]*)$/);
  if (plain) return { expr: item.trim(), alias: plain[1] };
  return { expr: item.trim(), alias: "unnamed" };
}

interface Factor {
  source: string;
  alias: string;
  on?: string;
}

function parseFromItems(fromClause: string): Factor[] {
  const parts = splitKeyword(fromClause, "JOIN");
  return parts
    .map((part) => {
      const text = part
        .trim()
        .replace(/^(?:INNER|LEFT|RIGHT|FULL|CROSS)(?:\s+OUTER)?\s+/i, "")
        .replace(/\s+(?:INNER|LEFT|RIGHT|FULL|CROSS)(?:\s+OUTER)?\s*$/i, "")
        .trim();
      const onAt = indexOfWord(text, "ON");
      const head = (onAt === -1 ? text : text.slice(0, onAt)).trim();
      const on = onAt === -1 ? undefined : text.slice(onAt + 2).trim();
      const parsed = parseFactorHead(head);
      return { ...parsed, on };
    })
    .filter((f) => f.source);
}

function parseFactorHead(head: string): { source: string; alias: string } {
  const ident = readIdent(head, 0);
  if (!ident) return { source: "", alias: "" };
  let i = skipSpace(head, ident.next);
  if (startsWithWord(head, i, "AS")) i = skipSpace(head, i + 2);
  const alias = readIdent(head, i);
  const aliasName = alias && !KEYWORDS.has(tableName(alias.name)) ? tableName(alias.name) : "";
  return { source: ident.name, alias: aliasName };
}

function selectFromBounds(sql: string): { select: number; fromKeyword: number; fromEnd: number; fromStop: number } | null {
  const selectAt = indexOfWord(sql, "SELECT");
  if (selectAt === -1) return null;
  let i = selectAt + 6;
  if (startsWithWord(sql, skipSpace(sql, i), "DISTINCT")) i = skipSpace(sql, skipSpace(sql, i) + 8);
  const fromAt = indexOfWord(sql.slice(i), "FROM");
  if (fromAt === -1) return null;
  const fromKeyword = i + fromAt;
  const fromEnd = fromKeyword + 4;
  const stopWord = ["WHERE", "GROUP", "QUALIFY", "ORDER", "LIMIT", "WINDOW", "UNION"].map((w) => indexOfWord(sql.slice(fromEnd), w)).filter((n) => n !== -1);
  const fromStop = stopWord.length ? fromEnd + Math.min(...stopWord) : sql.length;
  return { select: skipSpace(sql, i), fromKeyword, fromEnd: skipSpace(sql, fromEnd), fromStop };
}

function splitCsv(input: string): string[] {
  return splitKeyword(input, ",");
}

function splitKeyword(input: string, keyword: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let paren = 0;
  let mode: "code" | "sq" | "dq" | "bt" = "code";
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    const n = input[i + 1];
    if (mode === "code") {
      if (c === "'") mode = "sq";
      else if (c === '"') mode = "dq";
      else if (c === "`") mode = "bt";
      else if (c === "(") paren++;
      else if (c === ")") paren = Math.max(0, paren - 1);
      else if (paren === 0 && (keyword === "," ? c === "," : startsWithWord(input, i, keyword))) {
        parts.push(input.slice(start, i));
        i += keyword === "," ? 0 : keyword.length - 1;
        start = i + 1;
      }
      continue;
    }
    if (mode === "sq" && c === "'" && n === "'") {
      i++;
      continue;
    }
    if ((mode === "sq" && c === "'") || (mode === "dq" && c === '"') || (mode === "bt" && c === "`")) mode = "code";
  }
  parts.push(input.slice(start));
  return parts;
}

function hasTopKeyword(sql: string, keyword: string): boolean {
  return indexOfWord(sql, keyword) !== -1;
}

function indexOfWord(sql: string, keyword: string): number {
  let paren = 0;
  let mode: "code" | "sq" | "dq" | "bt" = "code";
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    const n = sql[i + 1];
    if (mode === "code") {
      if (c === "'") mode = "sq";
      else if (c === '"') mode = "dq";
      else if (c === "`") mode = "bt";
      else if (c === "(") paren++;
      else if (c === ")") paren = Math.max(0, paren - 1);
      else if (paren === 0 && startsWithWord(sql, i, keyword)) return i;
      continue;
    }
    if (mode === "sq" && c === "'" && n === "'") {
      i++;
      continue;
    }
    if ((mode === "sq" && c === "'") || (mode === "dq" && c === '"') || (mode === "bt" && c === "`")) mode = "code";
  }
  return -1;
}

function startsWithWord(sql: string, i: number, word: string): boolean {
  if (sql.slice(i, i + word.length).toUpperCase() !== word.toUpperCase()) return false;
  const prev = sql[i - 1];
  const next = sql[i + word.length];
  const boundary = (ch: string | undefined) => !ch || !/[A-Za-z0-9_]/.test(ch);
  return boundary(prev) && boundary(next);
}

function skipSpace(sql: string, i: number): number {
  while (i < sql.length && /\s/.test(sql[i])) i++;
  return i;
}

function skipWords(sql: string, optional: string[]): number {
  let i = skipSpace(sql, 0);
  const allowed = new Set(optional);
  while (i < sql.length) {
    const ident = readPlainWord(sql, i);
    if (!ident || !allowed.has(ident.word.toLowerCase())) break;
    i = skipSpace(sql, ident.next);
  }
  return i;
}

function readPlainWord(sql: string, i: number): { word: string; next: number } | null {
  const match = sql.slice(i).match(/^[A-Za-z_][\w]*/);
  if (!match) return null;
  return { word: match[0], next: i + match[0].length };
}

function readIdent(sql: string, i: number): { name: string; next: number } | null {
  i = skipSpace(sql, i);
  if (sql[i] === "`") {
    const end = sql.indexOf("`", i + 1);
    if (end === -1) return null;
    return { name: sql.slice(i + 1, end), next: end + 1 };
  }
  const match = sql.slice(i).match(/^[A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*/);
  if (!match) return null;
  return { name: match[0], next: i + match[0].length };
}

function matchParen(sql: string, open: number): number {
  let depth = 0;
  let mode: "code" | "sq" | "dq" | "bt" = "code";
  for (let i = open; i < sql.length; i++) {
    const c = sql[i];
    const n = sql[i + 1];
    if (mode === "code") {
      if (c === "'") mode = "sq";
      else if (c === '"') mode = "dq";
      else if (c === "`") mode = "bt";
      else if (c === "(") depth++;
      else if (c === ")") {
        depth--;
        if (depth === 0) return i;
      }
      continue;
    }
    if (mode === "sq" && c === "'" && n === "'") {
      i++;
      continue;
    }
    if ((mode === "sq" && c === "'") || (mode === "dq" && c === '"') || (mode === "bt" && c === "`")) mode = "code";
  }
  return -1;
}

function dedupeCols(cols: PhysicalColumn[]): PhysicalColumn[] {
  const seen = new Set<string>();
  const out: PhysicalColumn[] = [];
  for (const col of cols) {
    const key = `${col.table}.${col.column}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(col);
  }
  return out;
}
