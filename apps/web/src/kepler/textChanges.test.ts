import { expect, it } from "vite-plus/test";
import { changedPassages, chosenText, textChanges } from "./textChanges";

const before =
  "## Results\n\nRecall rose by 20.5% (95% CI 3 to 9) after sleep [S1].\n\nSame paragraph.\n\nOld ending.\n";
const after =
  "## Results\n\nRecall rose by 10.5% (95% CI 3 to 9) after naps [S2, p. 4].\n\nSame paragraph.\n\nOld ending.\n\nAdded paragraph.\n";
const changes = (pieces: ReturnType<typeof textChanges>) =>
  pieces!.filter((piece) => piece.change !== undefined).map((piece) => [piece.before, piece.after]);

it("lists each edit once and gives back either text exactly", () => {
  const pieces = textChanges(before, after)!;
  expect(changes(pieces)).toEqual([
    ["20.5%", "10.5%"],
    ["sleep [S1]", "naps [S2, p. 4]"],
    ["", "\nAdded paragraph.\n"],
  ]);
  expect(chosenText(pieces, new Set())).toBe(after);
  expect(chosenText(pieces, new Set([0, 1, 2]))).toBe(before);
  expect(chosenText(pieces, new Set([0, 2]))).toBe(before.replace("sleep [S1]", "naps [S2, p. 4]"));
  expect(changedPassages(pieces).map((passage) => passage.skipped)).toEqual([true, true]);
});
it("splits Chinese and Japanese text into small edits", () => {
  expect(changes(textChanges("样本量为二十人。", "样本量为三十人。"))).toEqual([["二", "三"]]);
});
it("does not list the edits between two unrelated long texts", () => {
  const text = (seed: string) =>
    Array.from({ length: 6000 }, (_, i) => seed + String(i * 7)).join(" ");
  expect(textChanges(text("a"), text("b"))).toBeNull();
});
