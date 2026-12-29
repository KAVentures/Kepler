/** What pdfLaTeX cannot read as it is. Other letters with accents it reads itself. */
const symbols: Readonly<Record<string, string>> = {
  ...Object.fromEntries(
    Object.entries({
      α: "alpha",
      β: "beta",
      γ: "gamma",
      δ: "delta",
      ε: "varepsilon",
      ζ: "zeta",
      η: "eta",
      θ: "theta",
      κ: "kappa",
      λ: "lambda",
      μ: "mu",
      µ: "mu",
      ν: "nu",
      ξ: "xi",
      π: "pi",
      ρ: "rho",
      σ: "sigma",
      τ: "tau",
      φ: "varphi",
      χ: "chi",
      ψ: "psi",
      ω: "omega",
      Γ: "Gamma",
      Δ: "Delta",
      Θ: "Theta",
      Λ: "Lambda",
      Π: "Pi",
      Σ: "Sigma",
      Φ: "Phi",
      Ψ: "Psi",
      Ω: "Omega",
      "≤": "leq",
      "≥": "geq",
      "≠": "neq",
      "≈": "approx",
      "±": "pm",
      "×": "times",
      "÷": "div",
      "·": "cdot",
      "∞": "infty",
      "→": "rightarrow",
      "←": "leftarrow",
      "↑": "uparrow",
      "↓": "downarrow",
      "√": "surd",
      "∑": "sum",
      "∈": "in",
      "°": "circ",
      "∼": "sim",
    }).map(([letter, name]) => [letter, `\\ensuremath{${letter === "°" ? "^" : ""}\\${name}}`]),
  ),
  "−": "\\ensuremath{-}",
  "²": "\\textsuperscript{2}",
  "³": "\\textsuperscript{3}",
  "\u00a0": "~",
  "\u2009": "\\,",
  "\u202f": "\\,",
  "\u2011": "-",
  "\u200b": "",
  "\\": "\\textbackslash{}",
  "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
  "<": "\\textless{}",
  ">": "\\textgreater{}",
};
/** For text that is LaTeX already, such as the records of the references. */
export const latexSymbols = (text: string) =>
  text.replaceAll(/[^\p{ASCII}]/gu, (letter) => symbols[letter] ?? letter);
const plain = (text: string) =>
  text
    .replaceAll(/\s*\n\s*/gu, " ")
    .replaceAll(/[&%$#_{}]|[^\w\s.,;:()[\]'"!?/=+*|@`-]/gu, (letter) =>
      /[&%$#_{}]/u.test(letter) ? "\\" + letter : (symbols[letter] ?? letter),
    );

const wraps: Readonly<Record<string, string>> = {
  STRONG: "textbf",
  B: "textbf",
  EM: "emph",
  I: "emph",
  SUP: "textsuperscript",
  SUB: "textsubscript",
  CODE: "texttt",
};
const levels = ["section", "subsection", "subsubsection", "paragraph", "subparagraph"];

/** Turns the HTML of a manuscript into the text of a LaTeX document. */
export function latexFromHtml(root: Element, title: string) {
  const headings = [...root.querySelectorAll("h1,h2,h3,h4,h5,h6")];
  const [first] = headings;
  const same = (text: string) => text.trim().toLowerCase();
  // A paper often starts with its title as a heading, which LaTeX sets apart from the sections.
  const titled =
    first !== undefined &&
    first === root.firstElementChild &&
    (first.tagName === "H1" || same(first.textContent) === same(title));
  const top = Math.min(
    ...headings.slice(titled ? 1 : 0).map(({ tagName }) => Number(tagName[1])),
    6,
  );
  const footnote = (node: Element) => {
    const link = node.querySelector("a[data-footnote-ref]")?.getAttribute("href");
    const note = link && root.querySelector(`[id="${CSS.escape(link.slice(1))}"]`);
    return note ? `\\footnote{${inside(note).trim()}}` : null;
  };
  const inside = (node: Node) => [...node.childNodes].map(inline).join("");
  const inline = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return plain(node.textContent ?? "");
    if (!(node instanceof Element)) return "";
    if (node.tagName === "SUP") {
      const note = footnote(node);
      if (note !== null) return note;
    }
    if (node.hasAttribute("data-footnote-backref")) return "";
    if (node.tagName === "BR") return "\\\\ ";
    if (node.tagName === "IMG") return picture(node);
    const text = inside(node);
    const link = node.tagName === "A" && node.getAttribute("href");
    if (link && /^https?:/u.test(link))
      return `\\href{${link.replaceAll(/[%#{}\\]/gu, "\\$&")}}{${text}}`;
    const wrap = wraps[node.tagName];
    return wrap && text.trim() ? `\\${wrap}{${text}}` : text;
  };
  const picture = (node: Element) => {
    const path = node.getAttribute("src") ?? "";
    // LaTeX has no way to read other kinds, and one of them would stop the whole paper, so it stays a remark.
    return /\.(?:png|jpe?g|pdf)$/iu.test(path)
      ? `\\begin{center}\\includegraphics[width=0.9\\linewidth]{${path}}\\end{center}`
      : `\n% \\includegraphics{${path}}\n`;
  };
  const table = (node: HTMLTableElement) => {
    const rows = [...node.rows];
    /** For each column, how many more rows a cell above reaches into. */
    const taken: number[] = [];
    let width = 0;
    const lines = rows.map((row) => {
      const cells: string[] = [];
      const reached = (column: number) => {
        if (!taken[column]) return false;
        taken[column]--;
        cells.push("");
        return true;
      };
      let column = 0;
      for (const cell of row.cells) {
        while (reached(column)) column++;
        const { colSpan, rowSpan } = cell;
        const parts = cell.querySelectorAll(":scope > p");
        const text = (parts.length ? [...parts].map(inside).join(" ") : inside(cell)).trim();
        const tall = rowSpan > 1 ? `\\multirow{${rowSpan}}{*}{${text}}` : text;
        cells.push(colSpan > 1 ? `\\multicolumn{${colSpan}}{l}{${tall}}` : tall);
        for (let i = 0; i < colSpan; i++) taken[column + i] = rowSpan - 1;
        column += colSpan;
      }
      while (column < taken.length) {
        if (!reached(column)) break;
        column++;
      }
      width = Math.max(width, column);
      return cells.join(" & ") + " \\\\";
    });
    if (!width) return "";
    // Long cells wrap, and all columns together fit the page.
    const column = `p{\\dimexpr ${(1 / width).toFixed(3)}\\linewidth-2\\tabcolsep\\relax}`;
    return [
      "\\begin{center}",
      `\\begin{tabular}{*{${width}}{${column}}}`,
      "\\toprule",
      lines[0],
      ...(lines.length > 1 ? ["\\midrule", ...lines.slice(1)] : []),
      "\\bottomrule",
      "\\end{tabular}",
      "\\end{center}",
    ].join("\n");
  };
  const block = (node: Element): string => {
    if (node.matches("section[data-footnotes], .footnotes")) return "";
    const heading = /^H([1-6])$/u.exec(node.tagName);
    if (heading) {
      if (titled && node === first) return "";
      const level = Math.min(Number(heading[1]) - top, levels.length - 1);
      return `\\${levels[Math.max(0, level)]}{${inside(node)
        .replace(/^\s*\d+(?:\.\d+)*\.?\s+/u, "")
        .trim()}}`;
    }
    if (node instanceof HTMLTableElement) return table(node);
    if (node.tagName === "UL" || node.tagName === "OL") {
      const name = node.tagName === "UL" ? "itemize" : "enumerate";
      const items = [...node.children].map((item) => "\\item " + blocks(item));
      return [`\\begin{${name}}`, ...items, `\\end{${name}}`].join("\n");
    }
    if (node.tagName === "BLOCKQUOTE") return `\\begin{quote}\n${blocks(node)}\n\\end{quote}`;
    if (node.tagName === "PRE")
      return `\\begin{verbatim}\n${node.textContent.trimEnd()}\n\\end{verbatim}`;
    if (node.tagName === "HR") return "\\bigskip\\hrule\\bigskip";
    return node.tagName === "DIV" ? blocks(node) : inside(node).trim();
  };
  const blocks = (parent: Element): string => {
    const found: string[] = [];
    let words = "";
    const flush = () => {
      if (words.trim()) found.push(words.trim());
      words = "";
    };
    for (const child of parent.childNodes)
      if (
        child instanceof Element &&
        /^(?:H[1-6]|P|DIV|TABLE|UL|OL|BLOCKQUOTE|PRE|HR|SECTION)$/u.test(child.tagName)
      ) {
        flush();
        found.push(block(child));
      } else words += inline(child);
    flush();
    return found.filter(Boolean).join("\n\n");
  };
  const name = titled ? inside(first).trim() : plain(title);
  return `\\documentclass[11pt]{article}
\\usepackage{iftex}
\\ifPDFTeX\\usepackage[T1]{fontenc}\\else\\usepackage{fontspec}\\fi
\\usepackage[margin=2.5cm]{geometry}
\\usepackage{amsmath,booktabs,graphicx,multirow}
\\usepackage[hidelinks]{hyperref}
${name ? `\n\\title{${name}}\n\\author{}\n\\date{}\n` : ""}
\\begin{document}
${name ? "\\maketitle\n" : ""}
${blocks(root)}

\\end{document}
`;
}
