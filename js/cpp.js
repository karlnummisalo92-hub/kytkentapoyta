// cpp.js - turns Arduino code (the part of C++ that sketches commonly use) into JavaScript for the simulator.
// The result is built only from the parsed program, never from the user's text as such. "$" in it is the runtime in sim.js.
// Every function is a generator: it yields the time (in microseconds) when it wants to go on, so delay() does not stop the page.

export class CodeError extends Error { constructor(text, line) { super(line ? `Rivi ${line}: ${text}` : text); this.line = line || 0; } }
const fail = (text, line) => { throw new CodeError(text, line); };

// ---- text -> tokens ----
const OPS = /(?:<<=|>>=|->|\+\+|--|<<|>>|<=|>=|==|!=|&&|\|\||[-+*/%&|^]=|::|[-+*/%&|^~!<>=?:;,.(){}[\]])/y;
const NUM = /(0[xX][\da-fA-F]+|0[bB][01]+|(?:\d+\.\d*|\.\d+|\d+)(?:[eE][-+]?\d+)?)([uUlLfF]*)/y;
const ESC = { n: 10, t: 9, r: 13, 0: 0, "\\": 92, "'": 39, '"': 34, a: 7, b: 8 };
const unescape = s => s.replace(/\\(x[\da-fA-F]{1,2}|[0-7]{1,3}|.)/g, (_, c) => String.fromCharCode(c[0] === "x" ? parseInt(c.slice(1), 16) : /^[0-7]/.test(c) ? parseInt(c, 8) : ESC[c] ?? c.charCodeAt(0)));

function lexLine(s, line, out) {
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    const at = re => { re.lastIndex = i; return re.exec(s); };
    let m;
    if ((m = at(/[A-Za-z_]\w*/y))) out.push(/^B[01]{1,8}$/.test(m[0]) ? { k: "num", v: parseInt(m[0].slice(1), 2), line, suf: "" } : { k: "id", v: m[0], line });
    else if (/[\d.]/.test(c) && (m = at(NUM))) {
      const t = m[1], real = !/^0[xXbB]/.test(t) && /[.eE]/.test(t);
      out.push({ k: "num", v: /^0\d+$/.test(t) ? parseInt(t, 8) : Number(t), line, real: real || (/f/i.test(m[2]) && !/^0x/i.test(t)), hex: /^0[xXbB]/.test(t), suf: m[2].toLowerCase() });
    }
    else if ((m = at(/"((?:\\.|[^"\\])*)"/y))) out.push({ k: "str", v: unescape(m[1]), line });
    else if ((m = at(/'((?:\\(?:x[\da-fA-F]+|[0-7]+|.)|[^'\\]))'/y))) out.push({ k: "chr", v: unescape(m[1]).charCodeAt(0), line });
    else if ((m = at(OPS))) out.push({ k: "op", v: m[0], line });
    else fail(c === '"' || c === "'" ? "lainausmerkki jää auki." : `merkki "${c}" ei kuulu koodiin.`, line);
    i += m[0].length;
  }
  return out;
}

function lex(src, defined) {
  src = src.replace(/\r\n?/g, "\n").replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, s => s[0] === "/" ? " " + s.replace(/[^\n]/g, "") : s);
  const macros = new Map(defined.map(d => [d, { body: [] }])), includes = [], toks = [], stack = [], lines = src.split("\n");
  const on = () => stack.every(s => s.on);
  const test = (toks, line) => {
    const s = toks.map((t, i) => t.v === "defined" ? "" : t.k === "id" ? (toks[i - 1]?.v === "defined" || (toks[i - 1]?.v === "(" && toks[i - 2]?.v === "defined") ? +macros.has(t.v) : macros.get(t.v)?.body[0]?.v ?? 0) : t.v).join(" ");
    if (!/^[\d\s()!<>=&|+*/%.-]*$/.test(s)) fail("simulaattori ei ymmärrä tätä #if-ehtoa.", line);
    try { return !!Function(`return (${s || 0})`)(); } catch (e) { fail("simulaattori ei ymmärrä tätä #if-ehtoa.", line); }
  };
  for (let n = 0; n < lines.length; n++) {
    const line = n + 1;
    let s = lines[n];
    while (/\\\s*$/.test(s) && n + 1 < lines.length) s = s.replace(/\\\s*$/, " ") + lines[++n];
    const m = s.match(/^\s*#\s*(\w+)\s*(.*)$/);
    if (!m) { if (on()) lexLine(s, line, toks); continue; }
    const [, d, rest] = m;
    if (d === "ifdef" || d === "ifndef" || d === "if") { const yes = on() && (d === "if" ? test(lexLine(rest, line, []), line) : macros.has(rest.trim()) === (d === "ifdef")); stack.push({ on: yes, done: yes }); }
    else if (d === "else" || d === "elif") { const t = stack.at(-1) || fail("#else ilman #if-riviä.", line); stack.pop(); const yes = !t.done && on() && (d === "else" || test(lexLine(rest, line, []), line)); stack.push({ on: yes, done: t.done || yes }); }
    else if (d === "endif") stack.pop();
    else if (!on()) continue;
    else if (d === "include") includes.push({ name: rest.replace(/[<>"\s]/g, ""), line });
    else if (d === "define") {
      const q = rest.match(/^(\w+)(\(([^)]*)\))?\s*(.*)$/) || fail("#define-rivi on viallinen.", line);
      macros.set(q[1], { params: q[2] ? q[3].split(",").map(x => x.trim()).filter(Boolean) : null, body: lexLine(q[4], line, []) });
    }
    else if (d === "undef") macros.delete(rest.trim());
  }
  let size = 0;
  const op = (t, v) => t?.k === "op" && t.v === v;
  const expand = (list, hide) => {
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const t = list[i], m = t.k === "id" && !hide.has(t.v) && macros.get(t.v);
      if (++size > 300000) fail("koodi on liian suuri simulaattorille.", t.line);
      if (!m || (m.params && !op(list[i + 1], "("))) { out.push(t); continue; }
      let body = m.body;
      if (m.params) {
        const args = [[]];
        let deep = 0;
        for (i += 2; i < list.length && (deep || !op(list[i], ")")); i++) {
          if (op(list[i], ",") && !deep) { args.push([]); continue; }
          if (op(list[i], "(")) deep++; else if (op(list[i], ")")) deep--;
          args.at(-1).push(list[i]);
        }
        body = body.flatMap(b => b.k === "id" && m.params.includes(b.v) ? args[m.params.indexOf(b.v)] || [] : [b]);
      }
      out.push(...expand(body.map(b => ({ ...b, line: t.line })), new Set([...hide, t.v])));
    }
    return out;
  };
  return { includes, toks: [...expand(toks, new Set()), { k: "end", v: "koodin loppu", line: lines.length }] };
}

// ---- tokens -> tree ----
const QUAL = new Set(["const", "static", "volatile", "constexpr", "inline", "extern", "register", "PROGMEM", "IRAM_ATTR", "ICACHE_RAM_ATTR"]);
const PLAIN = { void: "void", bool: "bool", boolean: "bool", char: "char", byte: "uint8", float: "float", double: "float", uint8_t: "uint8", int8_t: "int8", uint16_t: "uint16", int16_t: "int16", uint32_t: "uint32", int32_t: "int32", uint64_t: "int64", int64_t: "int64", word: "uint16", String: "String", auto: "auto" };
const PREC = { "||": 1, "&&": 2, "|": 3, "^": 4, "&": 5, "==": 6, "!=": 6, "<": 7, ">": 7, "<=": 7, ">=": 7, "<<": 8, ">>": 8, "+": 9, "-": 9, "*": 10, "/": 10, "%": 10 };
const ASSIGN = new Set(["=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<=", ">>="]);

function parse(toks, INT, UINT, libs) {
  let i = 0;
  const types = new Map(Object.entries(PLAIN)), structs = new Map(), enums = [], funcs = [], globals = [];
  for (const l of Object.keys(libs)) types.set(l, libs[l].is || { l });
  for (let n = 0; n + 2 < toks.length; n++) if (toks[n].k === "id" && toks[n + 1].v === "::" && toks[n + 1].k === "op" && Object.hasOwn(libs, `${toks[n].v}__${toks[n + 2].v}`)) toks.splice(n, 3, { ...toks[n], v: `${toks[n].v}__${toks[n + 2].v}` }); // a type inside a class
  toks.forEach((t, n) => { if (t.v === "struct" && toks[n + 1]?.k === "id") types.set(toks[n + 1].v, { s: toks[n + 1].v }); if (t.v === "enum") { const q = toks[n + 1].v === "class" ? toks[n + 2] : toks[n + 1]; if (q.k === "id") types.set(q.v, INT); } });
  const cur = () => toks[i], sym = t => t.k === "op" || t.k === "id", is = (v, n = 0) => { const t = toks[Math.min(i + n, toks.length - 1)]; return sym(t) && t.v === v; };
  const eat = v => is(v) && (i++, true);
  const need = v => { if (!eat(v)) fail(v === ";" ? "rivin lopusta puuttuu puolipiste ;" : `tästä puuttuu ${v} (löytyi "${cur().v}").`, v === ";" && i ? toks[i - 1].line : cur().line); };
  const name = () => cur().k === "id" ? toks[i++].v : fail(`tässä pitäisi olla nimi, mutta löytyi "${cur().v}".`, cur().line);
  const typeAt = (n = 0) => { const t = toks[Math.min(i + n, toks.length - 1)]; return t.k === "id" && (types.has(t.v) || QUAL.has(t.v) || /^(int|long|short|unsigned|signed|size_t|struct)$/.test(t.v)) && !is("::", n + 1); };

  function spec() {
    const q = {};
    let sign = "", long = 0, base = null, any = false;
    for (;;) {
      const t = cur();
      if (t.k !== "id") break;
      if (QUAL.has(t.v)) q[t.v] = true;
      else if (t.v === "unsigned" || t.v === "signed") { sign = t.v; any = true; }
      else if (t.v === "long") { long++; any = true; }
      else if (t.v === "struct" && !any) { /* struct Name x; */ }
      else if (t.v === "int" || t.v === "short" || t.v === "size_t") { if (t.v === "short") base = "int16"; if (t.v === "size_t") sign = "unsigned"; any = true; }
      else if (types.has(t.v) && !base && !long && (!any || t.v === "char")) { base = types.get(t.v); any = true; }
      else break;
      i++;
    }
    if (!any) fail(`"${cur().v}" ei ole tyyppi.`, cur().line);
    let t = base || (long > 1 ? "int64" : long ? "int32" : INT);
    if (sign === "unsigned") t = { int16: "uint16", int32: "uint32", char: "uint8", int64: "int64" }[t] || UINT;
    if (sign === "signed" && t === "char") t = "int8";
    return { t, const: !!(q.const || q.constexpr), static: !!q.static };
  }
  function declarator(s) {
    let t = s.t, ref = false, line = cur().line;
    while (is("*") || is("&") || is("const")) { if (eat("*")) t = t === "char" ? "cstr" : { p: t }; else if (eat("&")) ref = true; else i++; }
    const n = name(), dims = [];
    while (eat("[")) { dims.push(is("]") ? null : expr()); need("]"); }
    for (const d of dims.reverse()) t = { a: t, n: d };
    return { name: n, t, ref, line, const: s.const, static: s.static };
  }
  function initTail(d) {
    if (eat("=")) d.init = is("{") ? list() : assign();
    else if (is("{")) d.init = list();
    else if (eat("(")) d.args = args(")");
    return d;
  }
  function list() { const line = cur().line; need("{"); return { k: "list", items: args("}"), line }; }
  function args(end) { const out = []; if (eat(end)) return out; do { if (is(end)) break; out.push(is("{") ? list() : assign()); } while (eat(",")); need(end); return out; }
  function vars(s) {
    const out = [];
    do {
      const d = declarator(s);
      if (is("(") && (is(")", 1) || typeAt(1))) { let k = i; while (toks[k].k !== "end" && !(toks[k].k === "op" && toks[k].v === ")")) k++; if (toks[k + 1]?.v === "{") fail(`funktion "${d.name}" yläpuolelta puuttuu aaltosulku }.`, d.line); }
      out.push(initTail(d));
    } while (eat(","));
    need(";");
    return out;
  }

  function top() {
    if (eat(";")) return;
    if (is("class") || is("template") || is("namespace")) fail(`simulaattori ei tue rakennetta "${cur().v}".`, cur().line);
    if (eat("using")) { while (!eat(";")) i++; return; }
    if (eat("typedef")) { if (is("struct") || is("enum")) fail('kirjoita "struct Nimi { ... };" ilman typedef-sanaa.', cur().line); const s = spec(), d = declarator(s); types.set(d.name, d.t); return need(";"); }
    if (is("enum")) return enumDef();
    if (is("struct") && (is("{", 2) || is("{", 1))) return structDef();
    if (!typeAt()) fail(cur().k === "id" ? `"${cur().v}" ei ole tyyppi, jonka simulaattori tuntee.` : `"${cur().v}" on väärässä paikassa. Tarkista edellisen kohdan aaltosulkeet.`, cur().line);
    const s = spec();
    if (eat(";")) return;
    const d = declarator(s);
    if (is("(") && (is(")", 1) || typeAt(1))) {
      i++;
      const params = [];
      if (is("void") && is(")", 1)) i++;
      if (!eat(")")) { do { const q = declarator(spec()); if (eat("=")) q.def = assign(); params.push(q); } while (eat(",")); need(")"); }
      const f = { name: d.name, t: d.t, params, line: d.line };
      if (!eat(";")) f.body = block();
      funcs.push(f);
      return;
    }
    globals.push(initTail(d));
    while (eat(",")) globals.push(initTail(declarator(s)));
    need(";");
  }
  function enumDef() {
    i++;
    const cls = eat("class"), n = cur().k === "id" ? name() : "", items = [];
    if (eat(":")) spec();
    need("{");
    while (!eat("}")) { const line = cur().line, x = { name: name(), line }; if (eat("=")) x.v = assign(); items.push(x); if (!eat(",") && !is("}")) need("}"); }
    enums.push({ cls: cls ? n : "", name: n, items });
    if (!is(";")) globals.push(initTail(declarator({ t: INT })));
    need(";");
  }
  function structDef() {
    i++;
    const n = name(), fields = [];
    need("{");
    while (!eat("}")) {
      const s = spec(), d = declarator(s);
      if (is("(")) fail("simulaattori ei tue funktioita struct-rakenteen sisällä.", d.line);
      fields.push(initTail(d));
      while (eat(",")) fields.push(initTail(declarator(s)));
      need(";");
    }
    structs.set(n, fields);
    if (!is(";")) globals.push(...vars({ t: { s: n } })); else i++;
  }

  // statements
  function block() { const line = cur().line, b = []; need("{"); while (!eat("}")) { if (cur().k === "end") fail("aaltosulku { jää auki.", line); b.push(stmt()); } return { k: "block", b, line }; }
  function stmt() {
    const line = cur().line, S = (k, o) => ({ k, line, ...o });
    if (is("{")) return block();
    if (eat(";")) return S("empty");
    if (eat("if")) { eat("constexpr"); need("("); const c = expr(); need(")"); const a = stmt(); return S("if", { c, a, b: eat("else") ? stmt() : null }); }
    if (eat("while")) { need("("); const c = expr(); need(")"); return S("while", { c, a: stmt() }); }
    if (eat("do")) { const a = stmt(); if (!eat("while")) fail("do-silmukasta puuttuu while.", cur().line); need("("); const c = expr(); need(")"); need(";"); return S("do", { c, a }); }
    if (eat("for")) {
      need("(");
      let init = null;
      if (!eat(";")) {
        if (typeAt()) {
          const s = spec(), d = declarator(s);
          if (eat(":")) { const e = expr(); need(")"); return S("each", { d, e, a: stmt() }); }
          const v = [initTail(d)];
          while (eat(",")) v.push(initTail(declarator(s)));
          need(";"); init = S("decl", { vars: v });
        } else { init = S("expr", { e: expr() }); need(";"); }
      }
      const c = is(";") ? null : expr(); need(";");
      const n = is(")") ? null : expr(); need(")");
      return S("for", { init, c, n, a: stmt() });
    }
    if (eat("switch")) {
      need("("); const e = expr(); need(")"); need("{");
      const cases = [];
      while (!eat("}")) {
        if (eat("case")) { const v = cond(); need(":"); cases.push({ v, b: [] }); }
        else if (eat("default")) { need(":"); cases.push({ v: null, b: [] }); }
        else { if (!cases.length || cur().k === "end") fail("switch-rakenteessa pitää olla ensin case.", cur().line); cases.at(-1).b.push(stmt()); }
      }
      return S("switch", { e, cases });
    }
    if (eat("return")) { const e = is(";") ? null : is("{") ? list() : expr(); need(";"); return S("return", { e }); }
    if (eat("break")) { need(";"); return S("break"); }
    if (eat("continue")) { need(";"); return S("continue"); }
    const every = cur().v.match?.(/^EVERY_N_(MILLIS|MILLISECONDS|SECONDS)$/); // FastLED's timer
    if (every && is("(", 1)) { i += 2; const e = expr(); need(")"); return S("every", { e, by: every[1] === "SECONDS" ? 1e6 : 1e3, a: stmt() }); }
    if (is("goto")) fail("simulaattori ei tue goto-hyppyä.", line);
    if (typeAt() && !is("(", 1) && !is(".", 1)) return S("decl", { vars: vars(spec()) });
    const e = expr();
    need(";");
    return S("expr", { e });
  }

  // expressions
  function expr() { let e = assign(); while (is(",")) { const line = toks[i++].line; e = { k: "comma", a: e, b: assign(), line }; } return e; }
  function assign() { const a = cond(), t = cur(); if (t.k !== "op" || !ASSIGN.has(t.v)) return a; i++; return { k: "assign", op: t.v.slice(0, -1), a, b: is("{") ? list() : assign(), line: t.line }; }
  function cond() { const c = binary(1), line = cur().line; if (!eat("?")) return c; const a = assign(); need(":"); return { k: "cond", c, a, b: assign(), line }; }
  function binary(min) { let a = unary(); for (;;) { const t = cur(), p = t.k === "op" && PREC[t.v]; if (!p || p < min) return a; i++; a = { k: "bin", op: t.v, a, b: binary(p + 1), line: t.line }; } }
  function unary() {
    const t = cur(), line = t.line;
    if (t.k === "op" && /^([-+!~*&]|\+\+|--)$/.test(t.v)) { i++; const e = unary(); return t.v === "++" || t.v === "--" ? { k: "inc", op: t.v[0], e, pre: true, line } : { k: "un", op: t.v, e, line }; }
    if (is("sizeof")) { i++; const p = eat("("); const e = p && typeAt() ? { k: "size", t: spec().t, line } : { k: "size", e: p ? expr() : unary(), line }; if (p) need(")"); return e; }
    if (is("(") && typeAt(1)) { // (type) value
      const back = i++, s = spec();
      let q = s.t;
      while (eat("*")) q = q === "char" ? "cstr" : { p: q };
      if (eat(")")) return { k: "cast", t: q, e: unary(), line };
      i = back;
    }
    return postfix();
  }
  function postfix() {
    let e = primary();
    for (;;) {
      const line = cur().line;
      if (eat("(")) e = { k: "call", f: e, args: args(")"), line };
      else if (eat("[")) { e = { k: "idx", a: e, i: expr(), line }; need("]"); }
      else if (is(".") || is("->")) {
        i++;
        e = { k: "mem", o: e, name: name(), line };
        if (e.name === "addLeds" && eat("<")) { const t = []; do t.push(binary(9)); while (eat(",")); need(">"); e.tpl = t; }
      }
      else if (is("++") || is("--")) e = { k: "inc", op: toks[i++].v[0], e, line };
      else return e;
    }
  }
  function primary() {
    const t = cur(), line = t.line;
    if (t.k === "num") { i++; return { ...t }; }
    if (t.k === "chr") { i++; return { ...t }; }
    if (t.k === "str") { let v = ""; while (cur().k === "str") v += toks[i++].v; return { k: "str", v, line }; }
    if (eat("(")) { const e = expr(); need(")"); return e; }
    if (t.k === "id") {
      if (/^(static|reinterpret|const)_cast$/.test(t.v)) { i++; need("<"); let q = spec().t; while (eat("*")) q = q === "char" ? "cstr" : { p: q }; need(">"); need("("); const e = expr(); need(")"); return { k: "cast", t: q, e, line }; }
      if (t.v === "new" || t.v === "delete") fail(`simulaattori ei tue sanaa "${t.v}".`, line);
      if (typeAt()) { const q = spec().t; if (is("{")) return { k: "make", t: q, args: list().items, line }; need("("); return { k: "make", t: q, args: args(")"), line }; }
      i++;
      if (eat("::")) return { k: "scope", s: t.v, name: name(), line };
      return { k: "id", v: t.v, line };
    }
    fail(t.k === "end" ? "koodi loppuu kesken. Tarkista aaltosulkeet." : `"${t.v}" on väärässä paikassa.`, line);
  }

  while (cur().k !== "end") top();
  return { structs, enums, funcs, globals };
}

// ---- tree -> JavaScript ----
const RANK = { bool: 0, char: 1, int8: 1, uint8: 1, int16: 2, uint16: 3, int32: 4, uint32: 5, int64: 6, float: 7 };
const SIZE = { bool: 1, char: 1, int8: 1, uint8: 1, int16: 2, uint16: 2, int32: 4, uint32: 4, int64: 8, float: 4 };
const WRAP = { bool: c => `(${c}?1:0)`, char: c => `((${c})<<24>>24)`, int8: c => `((${c})<<24>>24)`, uint8: c => `((${c})&255)`, int16: c => `((${c})<<16>>16)`, uint16: c => `((${c})&65535)`, int32: c => `((${c})|0)`, uint32: c => `((${c})>>>0)`, int64: c => `Math.trunc(${c})`, float: c => `Math.fround(${c})` };
const num = t => t in RANK, text = t => t === "String" || t === "cstr" || (t?.a === "char");
const own = (o, k) => o && Object.hasOwn(o, k) ? o[k] : undefined; // a sketch may use names like "constructor"
const FI = t => typeof t === "string" ? t : t.a ? "taulukko" : t.l || t.s || "osoitin";

// board: { int: 2 or 4 bytes, constants, defines }, libs: { Class: { m: { method: returnType }, f: fields, k: constants, make: "from" } }, fns: { name: returnType, "*name": waits }
export function compile(source, board, libs, fns, objects, headers) {
  const INT = board.int === 2 ? "int16" : "int32", UINT = board.int === 2 ? "uint16" : "uint32";
  const { includes, toks } = lex(source, board.defines);
  for (const h of includes) if (!headers.has(h.name.replace(/\.h$/, "").toLowerCase())) fail(`simulaattori ei tunne kirjastoa ${h.name}.`, h.line);
  const tree = parse(toks, INT, UINT, libs);
  const R = t => t === "int" ? INT : t; // return types in the tables
  const statics = [];
  let scopes = [new Map()], fnType = "void", serial = 0;
  const find = n => { for (let k = scopes.length - 1; k >= 0; k--) if (scopes[k].has(n)) return scopes[k].get(n); return null; };
  const declare = (n, v, line) => { if (scopes.at(-1).has(n)) fail(`nimi "${n}" on jo käytössä.`, line); scopes.at(-1).set(n, v); return v; };

  const consts = new Map(Object.entries(board.constants));
  const funcs = new Map();
  for (const f of tree.funcs) { const id = f.name + "/" + f.params.length; if (!f.body && funcs.has(id)) continue; if (f.body && funcs.get(id)?.body) fail(`funktio "${f.name}" on määritelty kahdesti.`, f.line); const old = funcs.get(id); if (old) f.params.forEach((p, n) => { p.def ||= old.params[n].def; }); funcs.set(id, f); }
  const overloads = n => [...funcs.values()].filter(f => f.name === n);
  const js = f => `f_${f.name}_${f.params.length}`;

  const common = (a, b) => { const t = RANK[a] >= RANK[b] ? a : b; return RANK[t] < RANK[INT] ? INT : t; };
  const impure = e => !!e && typeof e === "object" && (["call", "assign", "inc"].includes(e.k) || Object.values(e).some(v => Array.isArray(v) ? v.some(impure) : v && typeof v === "object" && v.k ? impure(v) : false));
  const str = v => JSON.stringify(v).replace(/[\u2028\u2029]/g, "");

  function to(t, e, line) { // e = { c, t } as type t
    if (t.s && e.t.s === t.s) return `$.copy(${e.c})`;
    if (e.t === t && !t.l) return e.c;
    if (num(t)) {
      if (num(e.t)) return e.lit !== undefined && t !== "float" && WRAP[t] && Function(`return ${WRAP[t](e.lit)}`)() === e.lit ? e.c : RANK[e.t] === 7 && t !== "float" && t !== "bool" ? WRAP[t](`Math.trunc(${e.c})`) : WRAP[t](e.c);
      if (t === "bool" && (e.t?.l || e.t?.p)) return `(${e.c}${libs[e.t.l]?.bool ? "." + libs[e.t.l].bool : ""}?1:0)`;
      fail(`tähän tarvitaan luku, mutta arvo on ${FI(e.t)}.`, line);
    }
    if (t === "String") return text(e.t) ? (e.t.a ? `$.str(${e.c})` : e.c) : num(e.t) ? `$.fmt(${e.c},"${e.t}")` : fail("tätä ei voi muuttaa tekstiksi.", line);
    if (t === "cstr" && (text(e.t) || e.lit === 0)) return e.t === "String" ? fail('tähän tarvitaan .c_str().', line) : e.c;
    if (t.a && e.t.a) return e.c;
    if (t.p) { if (e.lit === 0) return "null"; if (e.t.p || e.t.a) return e.c; }
    if (t.l && e.t.l === t.l) return libs[t.l].make ? `$.copy(${e.c})` : e.c;
    if (t.l && libs[t.l].make && (num(e.t) || e.t.l)) return `$.lib.${t.l}.from(${e.c})`;
    fail(`arvo on ${FI(e.t)}, mutta tähän tarvitaan ${FI(t)}.`, line);
  }
  function def(t, line) {
    if (num(t)) return "0";
    if (t === "String" || t === "cstr") return '""';
    if (t.a) return t.n ? `$.fill([],${to(INT, ex(t.n), line)},()=>${def(t.a, line)})` : fail("taulukolta puuttuu koko.", line);
    if (t.s) return `S_${t.s}()`;
    if (t.l) return `new $.lib.${t.l}($)`;
    return "null";
  }
  function init(t, e, line) { // an initial value, also { ... }
    if (e.k !== "list") {
      if (t.a === "char" && e.k === "str") return `$.chars(${str(e.v)}${t.n ? "," + ex(t.n).c : ""})`;
      return to(t, ex(e), line);
    }
    if (t.a) { const items = e.items.map(q => init(t.a, q, line)); return t.n ? `$.fill([${items}],${ex(t.n).c},()=>${def(t.a, line)})` : `[${items}]`; }
    if (t.s) { const f = tree.structs.get(t.s); if (e.items.length > f.length) fail("arvoja on enemmän kuin kenttiä.", line); return `Object.assign(S_${t.s}(),{${e.items.map((q, n) => `m_${f[n].name}:${init(f[n].t, q, line)}`)}})`; }
    if (t.l) return `new $.lib.${t.l}($${e.items.map(q => "," + arg(q)).join("")})`;
    return e.items.length ? init(t, e.items[0], line) : def(t, line);
  }
  const arg = e => { const v = ex(e); return v.t?.a === "char" ? `$.str(${v.c})` : v.c; };
  const box = (v, line) => { if (!v.lv || /yield/.test(v.c)) fail("tähän tarvitaan muuttuja.", line); return v.ref || `{get v(){return ${v.c}},set v(_){${v.c}=_}}`; };

  function variable(d, where) { // a declaration -> JavaScript
    if (d.t === "auto") { if (!d.init) fail("auto-muuttuja tarvitsee alkuarvon.", d.line); d.t = ex(d.init).t; }
    if (d.t === "void") fail("muuttuja ei voi olla void.", d.line);
    let c;
    if (d.ref) { const v = ex(d.init || fail("viittaus tarvitsee alkuarvon.", d.line)); c = num(d.t) || d.t === "String" ? box(v, d.line) : v.c; }
    else if (d.args && d.t.l) c = `new $.lib.${d.t.l}($${d.args.map(a => "," + arg(a)).join("")})`;
    else if (d.args) c = d.args.length === 1 ? init(d.t, d.args[0], d.line) : fail("alkuarvo on väärässä muodossa.", d.line);
    else c = d.init ? init(d.t, d.init, d.line) : def(d.t, d.line);
    const boxed = d.ref && (num(d.t) || d.t === "String"), id = `v_${d.name}` + (d.static && where ? "_" + ++serial : "");
    const known = d.const && num(d.t) && d.init?.k === "num" ? d.init.v : undefined;
    declare(d.name, { c: boxed ? id + ".v" : id, t: d.t, lv: true, ref: boxed ? id : undefined, const: d.const, known }, d.line);
    if (d.static && where) { statics.push(`let ${id}=${def(d.t, d.line)},${id}_on=0;`); return `if(!${id}_on){${id}_on=1;${id}=${c};}`; }
    return `let ${id}=${c};`;
  }

  // ---- expressions: returns { c: code, t: type, lv: can be assigned, lit: known number }
  function ex(e) {
    const L = e.line;
    switch (e.k) {
      case "num": {
        let t = "float";
        if (!e.real) { const u = e.suf.includes("u"), l = e.suf.includes("l"), max = INT === "int16" ? 32767 : 2147483647; t = !l && e.v <= max ? (u ? UINT : INT) : !l && (u || e.hex) && e.v <= max * 2 + 1 ? UINT : e.v <= 2147483647 && !u ? "int32" : e.v <= 4294967295 ? "uint32" : "int64"; }
        return { c: String(e.v), t, lit: e.v };
      }
      case "chr": return { c: String(e.v), t: "char", lit: e.v };
      case "str": return { c: str(e.v), t: "cstr" };
      case "id": {
        const v = find(e.v);
        if (v) return { ...v };
        if (e.v === "true" || e.v === "false") return { c: e.v === "true" ? "1" : "0", t: "bool", lit: +(e.v === "true") };
        if (e.v === "NULL" || e.v === "nullptr") return { c: "0", t: INT, lit: 0 };
        if (consts.has(e.v)) { const n = consts.get(e.v); return { c: String(n), t: Number.isInteger(n) ? (Math.abs(n) > 32767 ? "uint32" : INT) : "float", lit: n }; }
        if (e.v === "__DATE__" || e.v === "__TIME__") { const d = new Date().toString(); return { c: str(e.v === "__DATE__" ? d.slice(4, 7) + " " + String(Number(d.slice(8, 10))).padStart(2) + d.slice(10, 15) : d.slice(16, 24)), t: "cstr" }; }
        if (overloads(e.v).length) return { c: js(overloads(e.v)[0]), t: "fn" };
        if (objects.has(e.v)) return { c: `$.obj.${e.v}`, t: { l: objects.get(e.v) } };
        fail(`nimeä "${e.v}" ei ole määritelty.`, L);
      }
      case "scope": {
        const en = tree.enums.find(q => q.cls === e.s || q.name === e.s), lib = own(libs, e.s), k = lib?.k;
        if (en?.items.some(q => q.name === e.name)) return { c: `e_${en.name}_${e.name}`, t: INT };
        if (own(k, e.name) !== undefined) return { c: String(k[e.name]), t: "uint32", lit: k[e.name] };
        if (own(lib?.s, e.name)) return { c: `$.lib.${e.s}.${e.name}`, t: "fn", ret: lib.s[e.name] };
        fail(`nimeä "${e.s}::${e.name}" ei ole määritelty.`, L);
      }
      case "comma": { const a = ex(e.a), b = ex(e.b); return { c: `(${a.c},${b.c})`, t: b.t }; }
      case "cond": {
        const c = to("bool", ex(e.c), L), a = ex(e.a), b = ex(e.b), t = num(a.t) && num(b.t) ? (a.t === b.t ? a.t : common(a.t, b.t)) : text(a.t) && text(b.t) ? (a.t === b.t ? a.t : "String") : a.t;
        return { c: `(${c}?${to(t, a, L)}:${to(t, b, L)})`, t };
      }
      case "size": { const size = t => num(t) ? SIZE[t] : t.s ? tree.structs.get(t.s).reduce((s, f) => s + size(f.t), 0) : t.a ? fail("sizeof ei toimi tässä.", L) : 2; if (e.t) return { c: String(size(e.t)), t: UINT }; const v = ex(e.e); return { c: v.t.a ? `$.size(${v.c})*${size(base(v.t))}` : String(size(v.t)), t: UINT }; }
      case "cast": { const v = ex(e.e); return e.t.p || e.t === "cstr" ? { ...v, lv: false } : { c: to(e.t, v, L), t: e.t }; }
      case "make": {
        if (e.t.l) return { c: `new $.lib.${e.t.l}($${e.args.map(a => "," + arg(a)).join("")})`, t: e.t };
        if (e.t.s) return { c: init(e.t, { k: "list", items: e.args }, L), t: e.t };
        if (e.t === "String" && e.args.length) { const v = ex(e.args[0]); return { c: e.args[1] ? `$.fmt(${v.c},"${v.t}",${ex(e.args[1]).c}).toLowerCase()` : to("String", v, L), t: "String" }; }
        return { c: e.args.length ? to(e.t, ex(e.args[0]), L) : def(e.t, L), t: e.t };
      }
      case "un": return unary(e);
      case "inc": {
        const v = ex(e.e);
        if (!v.lv || !num(v.t)) fail(`${e.op}${e.op} tarvitsee lukumuuttujan.`, L);
        if (v.const) fail("vakiota ei voi muuttaa.", L);
        if (impure(e.e)) fail("simulaattori ei tue näin tiivistä lauseketta. Jaa se kahdelle riville.", L);
        const back = e.op === "+" ? "-" : "+", step = `${v.c}=${WRAP[v.t](`${v.c}${e.op}1`)}`;
        return { c: e.pre ? `(${step})` : `(${step},${WRAP[v.t](`${v.c}${back}1`)})`, t: v.t };
      }
      case "bin": return binary(e.op, ex(e.a), ex(e.b), L);
      case "assign": return assign(e);
      case "idx": {
        const a = ex(e.a), n = to("int32", ex(e.i), L);
        if (a.t === "String" || a.t === "cstr") return { c: `$.char(${a.c},${n})`, t: "char" };
        if (!a.t.a && !a.t.p) fail("hakasulkeet toimivat vain taulukolla.", L);
        return { c: `${a.c}[$.ix(${a.c},${n})]`, t: a.t.a || a.t.p, lv: true, const: a.const };
      }
      case "mem": {
        const o = ex(e.o), t = o.t.p && typeof o.t.p === "object" ? o.t.p : o.t;
        if (t.s) { const f = tree.structs.get(t.s).find(q => q.name === e.name) || fail(`rakenteella ${t.s} ei ole kenttää "${e.name}".`, L); return { c: `${o.c}.m_${f.name}`, t: f.t, lv: true, const: o.const }; }
        if (t.l && own(libs[t.l].f, e.name)) return { c: `${o.c}.${e.name}`, t: libs[t.l].f[e.name], lv: true };
        fail(`kohtaa ".${e.name}" ei tunneta.`, L);
      }
      case "call": return call(e);
      case "list": fail("aaltosulkeet eivät käy tähän.", L);
    }
    fail("simulaattori ei ymmärrä tätä kohtaa.", L);
  }
  const base = t => t.a ? base(t.a) : t;

  function unary(e) {
    const L = e.line, v = ex(e.e);
    if (e.op === "&") return v.t.a || v.t.s || v.t.l || v.t === "fn" ? { c: v.c, t: v.t.a ? v.t : v.t === "fn" ? "fn" : { p: v.t } } : { c: box(v, L), t: { p: v.t } };
    if (e.op === "*") { if (v.t.a) return { c: `${v.c}[0]`, t: v.t.a, lv: true }; if (!v.t.p) fail("* tarvitsee osoittimen.", L); return typeof v.t.p === "object" ? { c: v.c, t: v.t.p, lv: true } : { c: `${v.c}.v`, t: v.t.p, lv: true, ref: v.c }; }
    if (e.op === "!") return { c: `(${to("bool", v, L)}?0:1)`, t: "bool" };
    if (!num(v.t)) fail(`merkki ${e.op} tarvitsee luvun.`, L);
    const t = common(v.t, INT);
    if (e.op === "-") return { c: v.lit !== undefined ? `(-${v.c})` : WRAP[t](`-${v.c}`), t, lit: v.lit === undefined || t[0] === "u" ? undefined : -v.lit };
    return e.op === "~" ? { c: WRAP[t](`~${v.c}`), t } : { c: v.c, t };
  }

  function binary(op, a, b, L) {
    if (op === "&&" || op === "||") return { c: `(${to("bool", a, L)}${op}${to("bool", b, L)}?1:0)`, t: "bool" };
    if (text(a.t) || text(b.t)) {
      if (op === "+") { if (a.t !== "String" && b.t !== "String") fail('tekstejä voi yhdistää vain, kun toinen on String, esimerkiksi String("a") + 1.', L); return { c: `(${to("String", a, L)}+${to("String", b, L)})`, t: "String" }; }
      if (PREC[op] === 6 || PREC[op] === 7) { if (b.lit === 0) return { c: `(${a.c}${op}""?1:0)`, t: "bool" }; return { c: `(${to("String", a, L)}${op === "==" ? "===" : op === "!=" ? "!==" : op}${to("String", b, L)}?1:0)`, t: "bool" }; }
      fail(`merkki ${op} ei toimi tekstillä.`, L);
    }
    if (!num(a.t) || !num(b.t)) { if (a.t.p || b.t.p) return { c: `(${a.lit === 0 ? "null" : a.c}${op}${b.lit === 0 ? "null" : b.c}?1:0)`, t: "bool" }; fail(`merkki ${op} tarvitsee luvut.`, L); }
    if (op === "<<" || op === ">>") { const t = common(a.t, INT); return { c: WRAP[t](`${to(t, a, L)}${op === ">>" && t[0] === "u" ? ">>>" : op}${b.c}`), t }; }
    const t = common(a.t, b.t), x = to(t, a, L), y = to(t, b, L);
    if (PREC[op] === 6 || PREC[op] === 7) return { c: `(${x}${op}${y}?1:0)`, t: "bool" };
    if (t === "float" && /[%&|^]/.test(op)) fail(`merkki ${op} toimii vain kokonaisluvuilla.`, L);
    if (op === "/") return { c: t === "float" ? `Math.fround(${x}/${y})` : WRAP[t](`$.div(${x},${y})`), t };
    if (op === "%") return { c: `$.mod(${x},${y})`, t };
    if (op === "*" && (t === "int32" || t === "uint32")) return { c: t === "int32" ? `Math.imul(${x},${y})` : `(Math.imul(${x},${y})>>>0)`, t };
    const lit = a.lit !== undefined && b.lit !== undefined && /[-+*]/.test(op) && t !== "float" ? Function(`return ${WRAP[t](`${a.lit}${op}(${b.lit})`)}`)() : undefined;
    return { c: lit !== undefined ? `(${lit})` : WRAP[t](`${x}${op}${y}`), t, lit };
  }

  function assign(e) {
    const L = e.line, a = ex(e.a);
    if (!a.lv) fail("tähän ei voi sijoittaa arvoa.", L);
    if (a.const) fail("vakiota ei voi muuttaa.", L);
    if (a.t.a) fail("koko taulukkoon ei voi sijoittaa kerralla.", L);
    if (!e.op) {
      const v = init(a.t, e.b, L);
      return a.t.s || (a.t.l && libs[a.t.l].make) ? { c: `Object.assign(${a.c},${v})`, t: a.t } : { c: `(${a.c}=${v})`, t: a.t, lv: false };
    }
    if (impure(e.a)) fail("simulaattori ei tue näin tiivistä lauseketta. Jaa se kahdelle riville.", L);
    if (a.t.l) { const f = libs[a.t.l].op?.[e.op] || fail("tämä laskutoimitus ei toimi tässä.", L); return { c: `${a.c}.${f}(${ex(e.b).c})`, t: a.t }; }
    return { c: `(${a.c}=${to(a.t, binary(e.op, a, ex(e.b), L), L)})`, t: a.t };
  }

  function call(e) {
    const L = e.line, f = e.f;
    if (f.k === "mem") return method(e, ex(f.o), f);
    if (f.k === "scope") { const s = ex(f); return { c: `${s.c}(${e.args.map(arg)})`, t: R(s.ret) }; }
    if (f.k !== "id") fail("tätä ei voi kutsua.", L);
    const n = f.v, A = e.args, mine = overloads(n);
    if (mine.length && !find(n)) {
      const g = mine.find(q => A.length <= q.params.length && q.params.slice(A.length).every(p => p.def)) || fail(`funktio "${n}" tarvitsee ${mine[0].params.length} arvoa, mutta saa ${A.length}.`, L);
      if (!g.body) fail(`funktiolta "${n}" puuttuu sisältö.`, g.line);
      return { c: `(yield* ${js(g)}(${g.params.map((p, k) => { const v = ex(A[k] || p.def); return p.ref && (num(p.t) || p.t === "String") ? (v.lv ? box(v, L) : `{v:${to(p.t, v, L)}}`) : p.ref || p.t.a || p.t.p ? (p.t.p && typeof p.t.p === "string" && !v.t.p && !v.t.a ? fail("tähän tarvitaan osoitin.", L) : v.c) : to(p.t, v, L); })}))`, t: g.t };
    }
    const count = k => { if (A.length !== k) fail(`${n} tarvitsee ${k} arvoa, mutta saa ${A.length}.`, L); };
    const N = k => { const v = ex(A[k]); return num(v.t) ? v : fail(`${n} tarvitsee luvun.`, L); };
    switch (n) { // these depend on the types, or change their first value
      case "min": case "max": { count(2); const a = N(0), b = N(1), t = common(a.t, b.t); return { c: `Math.${n}(${to(t, a, L)},${to(t, b, L)})`, t }; }
      case "abs": { count(1); const a = N(0), t = common(a.t, INT); return { c: `Math.abs(${a.c})`, t }; }
      case "constrain": { count(3); const v = [N(0), N(1), N(2)], t = v.map(q => q.t).reduce(common); return { c: `Math.min(Math.max(${to(t, v[0], L)},${to(t, v[1], L)}),${to(t, v[2], L)})`, t }; }
      case "sq": { count(1); return binary("*", N(0), N(0), L); }
      case "bitRead": count(2); return { c: `((${N(0).c}>>>${N(1).c})&1)`, t: INT };
      case "bit": count(1); return { c: `((1<<${N(0).c})>>>0)`, t: "uint32" };
      case "lowByte": count(1); return { c: `(${N(0).c}&255)`, t: "uint8" };
      case "highByte": count(1); return { c: `((${N(0).c}>>8)&255)`, t: "uint8" };
      case "bitSet": case "bitClear": case "bitWrite": {
        count(n === "bitWrite" ? 3 : 2);
        const v = N(0), b = N(1).c, set = `${v.c}|(1<<${b})`, clear = `${v.c}&~(1<<${b})`;
        if (!v.lv || v.const) fail(`${n} tarvitsee muuttujan.`, L);
        return { c: `(${v.c}=${WRAP[v.t](n === "bitSet" ? set : n === "bitClear" ? clear : `${N(2).c}?${set}:${clear}`)})`, t: v.t };
      }
      case "F": case "PSTR": case "makeKeymap": count(1); return ex(A[0]);
      case "sprintf": case "snprintf": { const at = n === "sprintf" ? 1 : 2, b = ex(A[0]); if (b.t.a !== "char") fail(`${n} tarvitsee char-taulukon.`, L); return { c: `$.sprintf(${b.c},${at === 2 ? ex(A[1]).c : "1e9"},${A.slice(at).map(arg)})`, t: INT }; }
    }
    const wait = own(fns, "*" + n), ret = wait || own(fns, n);
    if (!ret) fail(objects.has(n) || find(n) ? `"${n}" ei ole funktio.` : `simulaattori ei tunne funktiota "${n}".`, L);
    const c = `$.${n}(${A.map(arg)})`;
    return { c: wait ? `(yield* ${c})` : c, t: R(ret) };
  }

  const TEXT = { length: UINT, charAt: "char", indexOf: INT, lastIndexOf: INT, substring: "String", toInt: "int32", toFloat: "float", equals: "bool", equalsIgnoreCase: "bool", startsWith: "bool", endsWith: "bool", isEmpty: "bool", c_str: "cstr", trim: 1, toUpperCase: 1, toLowerCase: 1, replace: 1, remove: 1, concat: 1, setCharAt: 1, reserve: "void" };
  function method(e, o, f) {
    const L = e.line, n = f.name;
    if (o.t === "String") {
      const t = own(TEXT, n) || fail(`Stringillä ei ole toimintoa "${n}".`, L), a = e.args.map(q => { const v = ex(q); return n === "concat" || v.t === "char" ? to("String", v, L) : v.t?.a ? `$.str(${v.c})` : v.c; }), c = `$.S.${n}(${[o.c, ...a]})`;
      if (t !== 1) return { c, t };
      if (!o.lv) fail(`"${n}" tarvitsee muuttujan.`, L);
      return { c: `(${o.c}=${c})`, t: "void" };
    }
    const cls = o.t.l || o.t.p?.l, m = cls && libs[cls].m;
    if (!m) fail(`"${n}" ei toimi tässä.`, L);
    if (n === "print" || n === "println") { const v = e.args.length ? ex(e.args[0]) : null; return { c: `${o.c}.print(${v ? `$.fmt(${v.t?.a === "char" ? `$.str(${v.c})` : v.c},"${typeof v.t === "string" ? v.t : "cstr"}"${e.args[1] ? "," + ex(e.args[1]).c : ""})` : '""'}${n === "println" ? '+"\\n"' : ""})`, t: UINT }; }
    const wait = own(m, "*" + n), ret = wait || own(m, n);
    if (!ret) fail(`simulaattori ei tunne toimintoa ${cls}.${n}.`, L);
    const c = `${o.c}.${n}(${[...(f.tpl ? [ex(f.tpl[1] || fail("addLeds tarvitsee pinnin.", L)).c] : []), ...e.args.map(arg)]})`;
    return { c: wait ? `(yield* ${c})` : c, t: R(ret) };
  }

  // ---- statements ----
  const tick = line => `$.line=${line};if(($.t+=1)>=$.stop)yield $.t;`;
  const inner = f => { scopes.push(new Map()); const c = f(); scopes.pop(); return c; };
  const test = (e, L) => to("bool", ex(e), L);
  function st(s) {
    const L = s.line;
    switch (s.k) {
      case "block": return `{${inner(() => s.b.map(st).join(""))}}`;
      case "empty": return ";";
      case "expr": return tick(L) + ex(s.e).c + ";";
      case "decl": return tick(L) + s.vars.map(v => variable(v, true)).join("");
      case "if": return `${tick(L)}if(${test(s.c, L)}){${inner(() => st(s.a))}}${s.b ? `else{${inner(() => st(s.b))}}` : ""}`;
      case "while": return `while(${test(s.c, L)}){${tick(L)}${inner(() => st(s.a))}}`;
      case "do": return `do{${tick(L)}${inner(() => st(s.a))}}while(${test(s.c, L)});`;
      case "for": return `{${inner(() => `${s.init ? st(s.init) : ""}for(;${s.c ? test(s.c, L) : ""};${s.n ? ex(s.n).c : ""}){${tick(L)}${inner(() => st(s.a))}}`)}}`;
      case "each": { const a = ex(s.e); if (!a.t.a) fail("silmukka tarvitsee taulukon.", L); const id = "k" + ++serial; if (s.d.t === "auto") s.d.t = a.t.a; return `for(let ${id}=0;${id}<${a.c}.length;${id}++){${tick(L)}${inner(() => { const it = { c: `${a.c}[${id}]`, t: a.t.a, lv: true }; if (s.d.ref) { declare(s.d.name, it, L); return st(s.a); } declare(s.d.name, { c: `v_${s.d.name}`, t: s.d.t, lv: true, const: s.d.const }, L); return `let v_${s.d.name}=${to(s.d.t, it, L)};${st(s.a)}`; })}}`; }
      case "every": { const id = "k" + ++serial; statics.push(`let ${id}=0;`); return `${tick(L)}if($.t-${id}>=${ex(s.e).c}*${s.by}){${id}=$.t;${inner(() => st(s.a))}}`; }
      case "switch": return `${tick(L)}switch(${to("int32", ex(s.e), L)}){${inner(() => s.cases.map(c => `${c.v ? `case ${to("int32", ex(c.v), L)}` : "default"}:${c.b.map(st).join("")}`).join(""))}}`;
      case "return": if (!s.e) return "return;"; if (fnType === "void") fail("void-funktio ei voi palauttaa arvoa.", L); return `${tick(L)}return ${init(fnType, s.e, L)};`;
      case "break": case "continue": return s.k + ";";
    }
  }

  // ---- the whole program ----
  const out = [];
  for (const en of tree.enums) {
    let last = "-1";
    for (const q of en.items) { const id = `e_${en.name}_${q.name}`; out.push(`const ${id}=${q.v ? to("int32", ex(q.v), q.line) : `${last}+1`};`); if (!en.cls) declare(q.name, { c: id, t: INT }, q.line); last = id; }
  }
  for (const [n, fields] of tree.structs) out.push(`const S_${n}=()=>({${fields.map(f => `m_${f.name}:${f.init ? init(f.t, f.init, f.line) : def(f.t, f.line)}`)}});`);
  const vars = tree.globals.map(d => `$.line=${d.line};` + variable(d, false));
  const body = [];
  for (const f of funcs.values()) {
    if (!f.body) continue;
    scopes = [scopes[0], new Map()]; fnType = f.t;
    for (const p of f.params) { const b = p.ref && (num(p.t) || p.t === "String"); declare(p.name, { c: `v_${p.name}` + (b ? ".v" : ""), t: p.t, lv: true, ref: b ? `v_${p.name}` : undefined, const: p.const && !p.t.p }, f.line); }
    body.push(`function* ${js(f)}(${f.params.map(p => "v_" + p.name)}){${st(f.body)}${f.t !== "void" ? `return ${def(f.t, f.line)};` : ""}}`);
  }
  for (const n of ["setup", "loop"]) if (!funcs.get(n + "/0")?.body) fail(`koodista puuttuu funktio void ${n}().`);
  const code = `"use strict";${out.join("")}${statics.join("")}${vars.join("")}${body.join("")}return{setup:f_setup_0,loop:f_loop_0};`;
  const Gen = Object.getPrototypeOf(function* () {}).constructor;
  return new Gen("$", code);
}
