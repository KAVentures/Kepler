import { expect, it } from "vite-plus/test";
import { exportLatex } from "./latexExport";
import { latexFromHtml } from "./latexFromHtml";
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

it("turns a manuscript that was never LaTeX into a document that compiles", () => {
  const { body } = new DOMParser().parseFromString(
    `<h1>Naps &amp; memory</h1><p>We saw <em>50%</em> at α ≤ 0.05 [S1]<sup><a href="#fn1" data-footnote-ref>1</a></sup>.</p>
<h2>2.1 Results</h2><ul><li>one</li><li><p>two_b</p></li></ul>
<table><tr><td rowspan="2"><p>a</p></td><td>b</td></tr><tr><td>c</td></tr><tr><td colspan="2">d</td></tr></table>
<p><img src="figures/a.png"><img src="figures/b.emf"></p>
<section data-footnotes><ol><li id="fn1"><p>Two-sided. <a data-footnote-backref href="#x">back</a></p></li></ol></section>`,
    "text/html",
  );
  const { tex, bib: records } = exportLatex(
    {
      ...emptyDraft,
      body: latexFromHtml(body, ""),
      sources: [{ id: "a", ref: 1, title: "", text: "", record: bib[0]! }],
    },
    "all",
  );
  for (const part of [
    String.raw`\title{Naps \& memory}`,
    String.raw`\emph{50\%} at \ensuremath{\alpha} \ensuremath{\leq} 0.05 \cite{li}\footnote{Two-sided.}.`,
    String.raw`\section{Results}`,
    String.raw`\item two\_b`,
    String.raw`\multirow{2}{*}{a} & b \\` +
      "\n\\midrule\n & c \\\\\n" +
      String.raw`\multicolumn{2}{l}{d} \\`,
    String.raw`\includegraphics[width=0.9\linewidth]{figures/a.png}`,
    String.raw`% \includegraphics{figures/b.emf}`,
    String.raw`\bibliography{kepler-sources}`,
  ])
    expect(tex).toContain(part);
  expect(records).toContain("{li,\n  title = {Sleep loss}");
});
