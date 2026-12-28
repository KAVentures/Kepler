import { expect, it } from "vite-plus/test";
import { exportLatex } from "./latexExport";
import { linkCitations } from "./latexFile";
import { emptyDraft } from "./manuscriptWorkflow";
import { parseLibrary } from "./referenceExchange";

const bib = parseLibrary(
  "@article{li, title={Sleep loss}, doi={10.1/A}}\n@misc{other, title={Second paper}}",
  "2026-01-01",
).records;

it("reuses a paper that is already in the library and keeps its number", () => {
  const [record] = parseLibrary("@article{mine, title={Sleep loss}, doi={10.1/a}}", "2026").records;
  const shelf = {
    next: 8,
    items: [{ id: "a", ref: 7, title: "Sleep loss", text: "Kept", record }],
  };
  const linked = linkCitations(String.raw`\begin{document}\cite{li,other}`, bib, shelf as never);
  expect(linked).toMatchObject({ added: 1, unknown: [] });
  expect(linked.text).toContain(String.raw`\cite{[S7],[S8]}`);
  expect(linked.sources[0]).toMatchObject({ id: "a", text: "Kept", record: { key: "li" } });
  expect(linked.shelf.items[0]!.record!.key).toBe("mine");
});

it("adds records for sources cited in Kepler without touching the author's file", () => {
  const body = String.raw`\documentclass{article}\begin{document}
Known \citep{[S1]}. New claim [S2].
% \bibliography{old}
\bibliography{refs}
\end{document}`;
  const { tex, bib: added } = exportLatex({
    ...emptyDraft,
    body,
    sources: [
      { id: "a", ref: 1, title: "", text: "", record: bib[0]! },
      { id: "b", ref: 2, title: "Typed 50% note", text: "" },
      { id: "c", ref: 3, title: "Not cited", text: "" },
    ],
  });
  expect(tex).toBe(
    body
      .replace("[S1]", "li")
      .replace("[S2]", String.raw`\cite{kepler2}`)
      .replace("{refs}", "{refs,kepler-sources}"),
  );
  expect(added).toBe("@misc{kepler2,\n  title = {Typed 50\\% note}\n}\n");
});
