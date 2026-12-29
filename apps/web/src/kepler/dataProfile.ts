import { parseDelimitedPreview } from "@t3tools/shared/delimitedPreview";

const numeric = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/iu;
const possibleMissing = /^(?:na|n\/a|null|nan|missing|\.)$/iu;

/** Descriptive checks only. Keep identifiers as strings, including leading zeroes.
 * Never extrapolate from a partial preview or silently discard a short record. */
export function dataProfile(text: string) {
  const { rows, truncated } = parseDelimitedPreview(text, ",", {
    maxRows: 50001,
    maxColumns: 512,
    maxCellLength: 500000,
  });
  if (truncated) return { error: "partial" } as const;
  const [header, ...records] = rows;
  if (!header || !records.length) return { error: "empty" } as const;
  const names = header.map((name) => name.trim());
  if (names.some((name) => !name) || new Set(names).size !== names.length)
    return { error: "headers" } as const;
  const bad = records.findIndex((record) => record.length !== names.length);
  if (bad !== -1) return { error: "width", record: bad + 1 } as const;
  const distinct = new Set(records.map((row) => JSON.stringify(row)));
  const fields = names.map((name, i) => {
    const seen = new Map<string, number>();
    const repeated = new Set<number>();
    let blank = 0,
      markers = 0,
      numbers = 0;
    for (const [index, row] of records.entries()) {
      const value = row[i]!.trim();
      if (!value) {
        blank++;
        continue;
      }
      if (possibleMissing.test(value)) markers++;
      if (numeric.test(value) && Number.isFinite(Number(value))) numbers++;
      const first = seen.get(value);
      if (first === undefined) seen.set(value, index + 1);
      else {
        repeated.add(first);
        repeated.add(index + 1);
      }
    }
    const filled = records.length - blank;
    const kind = !filled ? "empty" : !numbers ? "text" : numbers === filled ? "numeric" : "mixed";
    return {
      name,
      kind,
      blank,
      markers,
      repeated: repeated.size,
      examples: Array.from(repeated)
        .sort((a, b) => a - b)
        .slice(0, 8),
    };
  });
  return { count: records.length, duplicates: records.length - distinct.size, fields };
}
