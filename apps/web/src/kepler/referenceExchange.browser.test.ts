import { it, expect } from "vite-plus/test";
import {
  parseLibrary,
  appendReferences,
  possibleDuplicates,
  asBib,
  asRis,
  asCsl,
} from "./referenceExchange";
const ris = [
  "TY  - JOUR",
  "TI  - Two groups",
  "AU  - Doe, Jane",
  "AU  - Lee, Sam",
  "PY  - 2025",
  "DO  - https://doi.org/10.1000/ABC",
  "AB  - Measured outcomes",
  "  over time.",
  "ER  -",
  "TY  - BOOK",
  "TI  - Trial design",
  "ER  -",
].join("\r\n");
const bib =
  '@article{key, title={Two {nested} groups}, author="Lee, Sam and Doe, J.", year=2025, doi={10.1000/ABC},journal={Evidence},pages={5--9}}';
it("previews local RIS and literal BibTeX without converting metadata into evidence", () => {
  const items = parseLibrary(ris, "now").records;
  expect(items[0]).toMatchObject({
    authors: ["Doe, Jane", "Lee, Sam"],
    abstract: "Measured outcomes over time.",
    doi: "10.1000/ABC",
  });
  expect(items[1]?.abstract).toBe("");
  expect(parseLibrary(bib, "now").records[0]).toMatchObject({
    authors: ["Lee, Sam", "Doe, J."],
    title: "Two {nested} groups",
    pages: "5--9",
    journal: "Evidence",
  });
});
it("flags duplicates across files without changing earlier references", () => {
  const first = parseLibrary(ris, "now").records;
  const shelf = appendReferences({ items: [], next: 13 }, first, () => "test");
  const later = parseLibrary(bib.replace("ABC", "abc"), "now").records;
  expect(possibleDuplicates(shelf, later)).toEqual([true]);
  expect(possibleDuplicates({ items: [], next: 1 }, [...first, ...later])).toEqual([
    false,
    false,
    true,
  ]);
  const next = appendReferences(shelf, later, () => "new");
  expect(next.items.map((i) => i.ref)).toEqual([13, 14, 15]);
  expect(next.next).toBe(16);
  expect(shelf.next).toBe(15);
  expect(next.items[1]?.text).toBe("");
});
it("round-trips basic bibliographic data and ignores unrelated local/private CSL fields", () => {
  const input = JSON.stringify([
    {
      title: "Outcomes",
      author: [{ given: "J", family: "Doe" }],
      URL: "file:///home/private",
      note: "private note",
      issued: { "date-parts": [[2024]] },
    },
    { id: 2 },
  ]);
  const { records, skipped } = parseLibrary(input, "now");
  expect(skipped).toBe(1);
  expect(records[0]).toMatchObject({
    title: "Outcomes",
    authors: ["Doe, J"],
    date: "2024",
    url: "",
  });
  for (const format of [asBib, asRis, asCsl]) {
    const output = format(records);
    expect(output).not.toContain("private");
    expect(parseLibrary(output, "later").records[0]).toMatchObject({
      title: "Outcomes",
      authors: ["Doe, J"],
      date: "2024",
    });
  }
});
it("rejects incomplete or unsupported imports and escapes export fields", () => {
  for (const bad of [
    "TY  - GEN\nTI  - incomplete",
    "@article{x,title=macro}",
    "@article{x,title={bad}",
    "[invalid",
    "@string{x={test}}",
    "[]",
  ])
    expect(() => parseLibrary(bad, "now")).toThrow();
  const records = parseLibrary('[{"title":"Special & 20%"}]', "now").records;
  expect(asBib(records)).toContain("Special \\& 20\\%");
  expect(asRis([{ ...records[0]!, title: "Line one\nER  - fake" }])).not.toContain("\nER  - fake");
});
