import { expect, it } from "vite-plus/test";
import { indexPaper, matchingPages, packPages, unpackPages } from "./paperText.ts";

it("finds the pages that hold every word", () => {
  const paper = indexPaper("a", "Paper", ["First result", "Second result 42", ""]);
  expect(matchingPages(paper, "RESULT")).toEqual([0, 1]);
  expect(matchingPages(paper, "second result 42")).toEqual([1]);
  expect(matchingPages(paper, "first second")).toEqual([]);
  expect(matchingPages(paper, " ")).toEqual([0, 1, 2]);
});

it("splits a long paper into files that fit and puts every page back in order", () => {
  const pages = ["é".repeat(40), "", 'He said "no"\n', "研究".repeat(10), "last"];
  const files = packPages(pages, 100)!;
  expect(files.length).toBeGreaterThan(1);
  for (const file of files) expect(new TextEncoder().encode(file).length).toBeLessThanOrEqual(100);
  expect(unpackPages(files, 5)).toEqual(pages);
  expect(unpackPages(files.slice(1), 5)).toBeNull();
  expect(unpackPages([files[0]!, null], 5)).toBeNull();
  expect(packPages(["x".repeat(100)], 100)).toBeNull();
});
