# kairn-json-flattener

[![make.fun · u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)
[![rank](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/gateof21th/kairn-json-flattener/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)
[![reward](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/gateof21th/kairn-json-flattener/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)

Fastest nested-JSON flattener to dotted-column CSV, in pure Node.js (standard
library only). `main.ts` is a one-line import of `main.mjs`, which reads the
only file in `/input` (a JSON array of objects) and writes the CSV table to
`/output`: nested plain objects flatten to dotted columns (`user.name`),
arrays stay as compact JSON, null/missing fields are empty cells, columns are
sorted in JavaScript's default string order, and a field is quoted exactly
when it contains a comma, quote, LF or CR (inner quotes doubled), with LF
line ends throughout.

## How it is fast

- `JSON.parse` decodes the input (escapes, unicode) in native code.
- Column paths live in a trie keyed by each path segment, so a dotted name is
  built once per distinct path instead of once per row, and each trie node
  carries its sorted column index — placing a cell needs no hash lookup of
  the full dotted name. Children maps have no prototype, so `__proto__` and
  `constructor` are ordinary keys, and a dotted key (`{"a.b": 1}`) correctly
  shares its column with the nested path (`{"a": {"b": 2}}`) via an alias
  registry. A node's children map is created only if some row nests under it.
- Cells are CSV-escaped once while flattening; numbers, booleans and null
  skip the quoting scan entirely.
- Rows render by insertion-sorting their few entries by column index and
  joining the gaps with cached comma runs, instead of materialising an array
  of mostly-empty cells per row (with a fill+join fallback for dense rows).
  On the practice example (1,008 rows, 912 columns, ~11 entries per row) this
  render step is about twice as fast as filled-array joining.

## Verification and benchmark

- All 5 public kit examples match the reference output byte for byte,
  including the practice example.
- A 300-case randomized fuzz against an independent implementation (dotted
  keys, `__proto__`/`constructor`, unicode and emoji keys, quotes, commas,
  LF/CR/tab in keys and values, empty objects, arrays of objects) passes.
- End-to-end CPU on the practice example (local VM, Node 24, best of 9 runs,
  including Node startup and the `main.ts` loader): ~276 ms for this entry
  vs ~314 ms for a naive reference-style implementation (recursive walk into
  a `Map` per row, per-column lookup at render). In-process, the transform
  alone (excluding parse/startup) runs the practice case in roughly half the
  naive implementation's time.

## License

MIT — see `LICENSE`.
