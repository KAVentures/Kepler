import { describe, expect, it } from "vite-plus/test";
import {
  auditCitations,
  citationMarkers,
  citedKeys,
  compareNumbers,
  joinLatex,
  latexEquations,
  latexTitle,
  numberCitations,
  readableText,
  restoreCitations,
  uncitedClaims,
} from "./researchRoom.ts";

const main = String.raw`\documentclass{article}
\usepackage[margin=2.5cm]{geometry} % 2.5 is not a result
\title{Naps and \emph{recall}: a trial}
\begin{document}
\section{Introduction}
Naps improved recall by 41\% in adults
\citep[see][p.~4]{garcia2025,unknown}. % \cite{hidden}
Sleep loss reduces attention in 3 of 4 studies \textcites[2]{li}[5]{garcia2025}.
Caffeine increases alertness in most adults.
\input{sections/results}
\end{document}
Leftover 99.9 notes.`;
const results = String.raw`\section{Results}
Recall rose by 2.5 points (0.36--0.71).
\begin{equation}\label{eq:one} y = 7.77x \end{equation}
\begin{tabular}{ll} Naps & 3.41 \\ \end{tabular}`;
const files = new Map([
  ["paper/main.tex", main],
  ["paper/sections/results.tex", results],
]);

describe("LaTeX manuscripts", () => {
  it("returns the author's exact citations after numbering them", () => {
    const joined = joinLatex(files)!;
    expect(joined).toMatchObject({ main: "paper/main.tex", others: 0, missing: [] });
    expect(citedKeys(joined.text)).toEqual(["garcia2025", "unknown", "li"]);
    const body = numberCitations(
      joined.text,
      new Map([
        ["garcia2025", "S1"],
        ["li", "S12"],
      ]),
    );
    expect(body).toContain(String.raw`\citep[see][p.~4]{[S1],unknown}`);
    expect(body).toContain(String.raw`\textcites[2]{[S12]}[5]{[S1]}`);
    const keys = new Map([
      ["S1", "garcia2025"],
      ["S12", "li"],
    ]);
    expect(restoreCitations(body, keys)).toBe(joined.text);
    expect(restoreCitations("New claim [S1, S12]. Other [S9].", keys)).toBe(
      String.raw`New claim \cite{garcia2025,li}. Other [S9].`,
    );
    expect(latexTitle(joined.text)).toBe("Naps and recall : a trial");
  });

  it("checks the sentences and numbers of the document, at their place in the source", () => {
    const body = numberCitations(
      joinLatex(files)!.text,
      new Map([
        ["garcia2025", "S1"],
        ["li", "S2"],
      ]),
    );
    const readable = readableText(body);
    expect(readable).toHaveLength(body.length);
    for (const { id, offset } of citationMarkers(body))
      expect(body.slice(offset, offset + 4)).toBe(`[${id}]`);
    const [first] = auditCitations(body, [
      { title: "Garcia", ref: 1, text: "Naps improved recall by 14% in adults." },
    ]);
    expect(first).toMatchObject({ claim: "Naps improved recall by 41 % in adults" });
    expect(first!.issues).toEqual(["number"]);
    expect(uncitedClaims(body).map((claim) => claim.text)).toEqual([
      "Caffeine increases alertness in most adults.",
    ]);
    expect(compareNumbers(body, "2.5 0.36 3.41 0.41").missing.map((item) => item.text)).toEqual([
      "0.71",
    ]);
  });

  it("finds each equation with its line and the shorthands it needs", () => {
    const { equations, shorthands } = latexEquations(String.raw`\newcommand{\E}[1]{\mathbb{E}[#1]}
\DeclareMathOperator{\Var}{Var}
\begin{document}
We test $\E{x} < 5$ at a cost of \$5 and $\E{x} < 5$. % $hidden$
\begin{align}\label{a} \Var(x) &= 1 \end{align}
\end{document}`);
    expect(equations).toEqual([
      { tex: String.raw`\E{x} < 5`, display: false, line: 4 },
      { tex: String.raw`\begin{align} \Var(x) &= 1 \end{align}`, display: true, line: 5 },
    ]);
    expect(shorthands).toEqual([
      String.raw`\gdef\E#1{\mathbb{E}[#1]}`,
      String.raw`\gdef\Var{\operatorname{Var}}`,
    ]);
  });

  it("names a missing part and stops at files that include each other", () => {
    const joined = joinLatex(
      new Map([
        ["main.tex", String.raw`\begin{document}\input{a}\include{gone}\end{document}`],
        ["a.tex", String.raw`A \input{main}`],
      ]),
    )!;
    expect(joined.missing).toEqual(["main", "gone"]);
    expect(joinLatex(new Map([["part.tex", "Only a part"]]))).toBeNull();
  });
});
