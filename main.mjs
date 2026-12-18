import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

// Flatten a JSON array of objects (the only file in /input) into dotted-column
// CSV in /output. Nested plain objects become dotted columns; arrays stay as
// compact JSON; null/missing are empty cells; columns sort in JS default
// string order; a field is quoted exactly when it holds , " LF or CR, with
// inner quotes doubled; every line ends with one LF.
//
// Speed notes (least CPU wins, so the hot paths avoid repeated work):
// - JSON.parse decodes the input (escapes, unicode) in native code.
// - Column paths live in a trie keyed by each path segment, so a dotted name
//   is built once per distinct path instead of once per row, and each trie
//   node carries its sorted column index, so placing a cell needs no hash
//   lookup of the full dotted name. Children maps have no prototype, so keys
//   like "__proto__" and "constructor" are ordinary entries, and a node's
//   children map is only created if some row actually nests under it.
// - Cells are CSV-escaped once, while flattening; numbers, booleans and null
//   are known to need no quoting and skip the scan entirely.
// - Rows render by insertion-sorting their (few) entries by column index and
//   joining the gaps with cached comma runs, instead of materialising an
//   array of mostly-empty cells per row. A row with so many entries that
//   insertion sort would cost more than a filled array falls back to
//   fill+join for that row.

const NEEDS_QUOTE = /[",\n\r]/;

function quote(s) {
  if (!NEEDS_QUOTE.test(s)) return s;
  return '"' + (s.indexOf('"') < 0 ? s : s.replaceAll('"', '""')) + '"';
}

const name = readdirSync('/input')[0];
const rows = JSON.parse(readFileSync('/input/' + name, 'utf8'));

// Trie node: c = children by segment (null until needed), f = full dotted
// name, i = -1 while the path has never been a leaf, then its column index.
const root = { c: Object.create(null), f: '', i: -1 };
const cols = []; // canonical leaf nodes, first-seen order until sorted below
// A dotted key ({"a.b": 1}) and the nested path ({"a": {"b": 2}}) are
// different trie nodes but the same column: the first leaf node seen for a
// full name is canonical, later nodes for that name alias to it.
const registry = Object.create(null);
const aliases = []; // flat [aliasNode, canonicalNode, ...], resolved later
const rowKeys = new Array(rows.length); // per row: leaf nodes
const rowCells = new Array(rows.length); // per row: escaped cell text

function register(child) {
  const canonical = registry[child.f];
  if (canonical === undefined) {
    registry[child.f] = child;
    cols.push(child);
  } else {
    aliases.push(child, canonical);
  }
  child.i = -2;
}

function walk(obj, node, keys, cells) {
  let children = node.c;
  if (children === null) children = node.c = Object.create(null);
  for (const k in obj) {
    let child = children[k];
    if (child === undefined) {
      child = children[k] = {
        c: null,
        f: node.f ? node.f + '.' + k : k,
        i: -1,
      };
    }
    const v = obj[k];
    const t = typeof v;
    if (t === 'object') {
      if (v === null) {
        keys.push(child);
        cells.push('');
        if (child.i === -1) register(child);
      } else if (Array.isArray(v)) {
        keys.push(child);
        cells.push(quote(JSON.stringify(v)));
        if (child.i === -1) register(child);
      } else {
        walk(v, child, keys, cells);
      }
    } else {
      keys.push(child);
      cells.push(t === 'string' ? quote(v) : '' + v);
      if (child.i === -1) register(child);
    }
  }
}

for (let r = 0; r < rows.length; r++) {
  const keys = [];
  const cells = [];
  walk(rows[r], root, keys, cells);
  rowKeys[r] = keys;
  rowCells[r] = cells;
}

// Default JS string order (UTF-16 code units) on the full dotted names.
cols.sort((a, b) => (a.f < b.f ? -1 : 1));
const nCols = cols.length;
const header = new Array(nCols);
for (let i = 0; i < nCols; i++) {
  cols[i].i = i;
  header[i] = quote(cols[i].f);
}
for (let i = 0; i < aliases.length; i += 2) aliases[i].i = aliases[i + 1].i;

let out;
if (nCols === 0) {
  out = '\n'.repeat(rows.length + 1);
} else {
  out = header.join(',') + '\n';
  const commas = new Array(nCols + 1);
  commas[0] = '';
  let line = null; // reused filled array, only for dense rows
  for (let r = 0; r < rows.length; r++) {
    const keys = rowKeys[r];
    const cells = rowCells[r];
    const m = keys.length;
    if (m * m > nCols * 16) {
      if (line === null) line = new Array(nCols);
      line.fill('');
      for (let j = 0; j < m; j++) line[keys[j].i] = cells[j];
      out += line.join(',') + '\n';
      continue;
    }
    for (let a = 1; a < m; a++) {
      const k = keys[a];
      const c = cells[a];
      const ki = k.i;
      let b = a - 1;
      while (b >= 0 && keys[b].i > ki) {
        keys[b + 1] = keys[b];
        cells[b + 1] = cells[b];
        b--;
      }
      keys[b + 1] = k;
      cells[b + 1] = c;
    }
    if (m === 0) {
      const g = nCols - 1;
      out += (commas[g] ?? (commas[g] = ','.repeat(g))) + '\n';
      continue;
    }
    let s = (commas[keys[0].i] ?? (commas[keys[0].i] = ','.repeat(keys[0].i))) + cells[0];
    for (let j = 1; j < m; j++) {
      const g = keys[j].i - keys[j - 1].i;
      s += (commas[g] ?? (commas[g] = ','.repeat(g))) + cells[j];
    }
    const tail = nCols - 1 - keys[m - 1].i;
    out += s + (commas[tail] ?? (commas[tail] = ','.repeat(tail))) + '\n';
  }
}

const outName = name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out';
writeFileSync('/output/' + outName, out);
