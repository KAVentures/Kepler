import { expect, it } from "vite-plus/test";
import { revisedPaper } from "../../test/kepler/revisedPaper";
import { inspectWordImport, notesWithComments, wordFromMarkdown } from "./wordFile";
import { base64Bytes } from "../lib/base64";
it("extracts accepted and original tracked prose and open comments without changing the Word file", async () => {
  const paper = await revisedPaper();
  const copy = await paper.arrayBuffer();
  const view = await inspectWordImport(paper);
  expect(view.original).toContain("20% after sleep [S1]");
  expect(view.original).not.toContain("10%");
  expect(view.text).toContain("10% after sleep [S2]");
  expect(view.text).not.toContain("20%");
  expect(view.text + view.original).not.toContain("Private reviewer comment");
  const quote = "Recall improved by 10% after sleep [S2].";
  expect(view.comments).toEqual([
    {
      quote,
      notes: [
        { author: "Reviewer", text: "Private reviewer comment" },
        { author: "Coauthor", text: "I will look this up" },
      ],
    },
  ]);
  const notes = notesWithComments("Mine", view.comments!);
  expect(notes).toBe(
    `Mine\n\n“${quote}”\nReviewer: Private reviewer comment\nCoauthor: I will look this up`,
  );
  expect(notesWithComments(notes, view.comments!)).toBe(notes);
  expect(await paper.arrayBuffer()).toEqual(copy);
});
it("offers only one view when a Word document has no tracked text changes", async () => {
  const body = "## Results\n\nStudy [S5].\n\n| Arm | N |\n| --- | --- |\n| A | 15 |";
  const file = new File([base64Bytes(await wordFromMarkdown(body))], "Trial.docx");
  const view = await inspectWordImport(file);
  expect(view.original).toBeNull();
  expect(view.comments).toEqual([]);
  expect(view.text).toContain("Study [S5].");
  expect(view.text).toContain("15");
});
