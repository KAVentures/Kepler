import { diffArrays } from "diff";

export type TextPiece = {
  before: string;
  after: string;
  /** Counts the changes from 0. Unchanged text has none. */
  change?: number;
};

const limits = { maxEditLength: 4000, timeout: 500 };
// Citations, decimals and percentages stay whole. Chinese and Japanese have no spaces between words.
const wordPattern =
  /\[S\d[^\]\n]*\]|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|\d+(?:[.,]\d+)*%?|[\p{L}\p{M}\p{N}_]+|\s+|[^]/gu;
const lines = (text: string) => text.match(/[^\n]*\n|[^\n]+$/gu) ?? [];

function compare(before: string[], after: string[]) {
  const found = diffArrays(before, after, limits);
  if (!found) return null;
  const pieces: TextPiece[] = [];
  for (const { value, added, removed } of found) {
    const text = value.join("");
    const last = pieces.at(-1);
    if (!added && !removed) pieces.push({ before: text, after: text });
    else if (last && last.before !== last.after) {
      if (added) last.after += text;
      else last.before += text;
    } else pieces.push({ before: added ? "" : text, after: added ? text : "" });
  }
  return pieces;
}

/** Splits two texts into what they share and each change. Null when they differ too much to list. */
export function textChanges(before: string, after: string): TextPiece[] | null {
  const pieces: TextPiece[] = [];
  let change = 0;
  const add = (piece: TextPiece) => {
    if (piece.before === piece.after) {
      if (piece.before) pieces.push(piece);
      return;
    }
    const gap = pieces.at(-1);
    const last = pieces.at(-2);
    // "20 mg" to "35 kg" is one decision, not two with a space between.
    if (gap && last?.change !== undefined && /^[^\S\n]+$/u.test(gap.before)) {
      pieces.pop();
      last.before += gap.before + piece.before;
      last.after += gap.after + piece.after;
    } else pieces.push({ ...piece, change: change++ });
  };
  const blocks = compare(lines(before), lines(after));
  if (!blocks) return null;
  for (const block of blocks) {
    if (block.before === block.after || !block.before || !block.after) add(block);
    else {
      const words = compare(
        block.before.match(wordPattern) ?? [],
        block.after.match(wordPattern) ?? [],
      );
      if (!words) return null;
      words.forEach(add);
    }
  }
  return pieces;
}

/** The text with every change used except those left out. */
export const chosenText = (pieces: readonly TextPiece[], leftOut: ReadonlySet<number>) =>
  pieces
    .map(({ before, after, change }) =>
      change !== undefined && leftOut.has(change) ? before : after,
    )
    .join("");

/** Changes with the paragraph around them. `skipped` marks unchanged paragraphs left out before one. */
export function changedPassages(pieces: readonly TextPiece[]) {
  const passages: { skipped: boolean; pieces: TextPiece[] }[] = [];
  let current: TextPiece[] = [];
  let skipped = false;
  const finish = () => {
    if (current.some((piece) => piece.change !== undefined)) {
      passages.push({ skipped, pieces: current });
      skipped = false;
    } else if (current.some((piece) => piece.after.trim())) skipped = true;
    current = [];
  };
  for (const piece of pieces) {
    if (piece.change !== undefined) current.push(piece);
    else
      for (const line of lines(piece.after)) {
        current.push({ before: line, after: line });
        if (line.endsWith("\n")) finish();
      }
  }
  finish();
  return passages;
}
