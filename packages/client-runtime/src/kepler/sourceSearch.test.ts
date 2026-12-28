import { expect, it } from "vite-plus/test";
import { indexSources, searchSources } from "./sourceSearch.ts";

const record = {
  authors: ["L. García", "B. Ng"],
  platform: "CSL JSON",
  doi: "10.1234/Study.15",
  journal: "Sleep Research",
  identifier: "abc-004",
  url: "https://example.org/study",
  date: "2025",
  version: "v2",
};
const articles = [
  { id: "private-key", ref: 10, title: "Mention of [S1]", text: "No observed change." },
  { id: "a", ref: 1, title: "Recall after sleep", text: "A small\nchange.", record },
  { id: "z", ref: 852, title: "A small change.", text: "", record },
];
const index = indexSources(articles);
it("matches the permanent source number, never a partial number, array index or reference in prose", () => {
  expect(searchSources(index, "[S1]").map((row) => row.source)).toEqual([articles[1]]);
  expect(searchSources(index, "s10")[0]?.source).toBe(articles[0]);
  expect(searchSources(index, "S2")).toEqual([]);
  expect(searchSources(index, "S852 ng")[0]?.source).toBe(articles[2]);
});
it("matches across citation fields and excerpts without treating keyword matches as exact quotes", () => {
  expect(
    searchSources(index, "Garcia 2025 https://doi.org/10.1234/study.15 recall").map(
      (row) => row.label,
    ),
  ).toEqual(["S1"]);
  expect(searchSources(index, "RESEARCH abc-004").map((row) => row.label)).toEqual(["S1", "S852"]);
  expect(searchSources(index, "small change").map((row) => row.label)).toEqual(["S1", "S852"]);
  expect(searchSources(index, "", "A small change.")).toEqual([]);
  expect(searchSources(index, "", "a small\nchange.")).toEqual([]);
  expect(searchSources(index, "ng", "A small\nchange.").map((row) => row.label)).toEqual(["S1"]);
  expect(searchSources(index, "private-key")).toEqual([]);
});
