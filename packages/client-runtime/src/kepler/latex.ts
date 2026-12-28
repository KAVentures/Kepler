const blank = (text: string) => text.replaceAll(/[^\n]/gu, " ");
const citing =
  /(\\(?!nocite|setcitestyle|citestyle)[A-Za-z]*[cC]ite[A-Za-z]*\*?)((?:\s?(?:\[[^\]]*\]\s?){0,2}\{[^{}]*\})+)/gu;
const group = /(\s?(?:\[[^\]]*\]\s?){0,2}\{)([^{}]*)(\})/gu;
const numbered = /\[(S\d+(?:\s*[,;]\s*S\d+)*)\]/giu;

export const isLatex = (text: string) => /\\documentclass|\\begin\{document\}/u.test(text);

const commented = (text: string, at: number) =>
  /(?<!\\)%/u.test(text.slice(text.lastIndexOf("\n", at - 1) + 1, at));

/** Rewrites the keys of every citation command and leaves its name, options and layout alone. */
function mapCitations(text: string, change: (keys: string) => string) {
  return text.replaceAll(citing, (_, command: string, groups: string) => {
    let first = true;
    return (
      command +
      groups.replaceAll(group, (whole, open: string, keys: string, close: string) => {
        // Only \cites and its relatives take several groups. Braces after others are ordinary text.
        const use = first || /cites\*?$/iu.test(command);
        first = false;
        return use ? open + change(keys) + close : whole;
      })
    );
  });
}

/** Keys in the order the text first cites them, leaving out commented lines. */
export function citedKeys(text: string) {
  const keys = new Set<string>();
  mapCitations(text.replaceAll(/(?<!\\)%[^\n]*/gu, blank), (list) => {
    for (const key of list.split(",")) if (key.trim()) keys.add(key.trim());
    return list;
  });
  return [...keys];
}

/** \citep[p.~4]{smith} becomes \citep[p.~4]{[S3]}. Keys without a source stay as they are. */
export const numberCitations = (text: string, ids: ReadonlyMap<string, string>) =>
  mapCitations(text, (list) =>
    list.replaceAll(/[^,\s]+/gu, (key) => (ids.has(key) ? "[" + ids.get(key) + "]" : key)),
  );

/** The reverse of numberCitations. A marker typed outside a citation command becomes \cite{key}. */
export function restoreCitations(text: string, keys: ReadonlyMap<string, string>) {
  const swap = (list: string) => {
    const found = list
      .toUpperCase()
      .split(/\s*[,;]\s*/u)
      .map((id) => keys.get(id));
    return found.every((key) => key !== undefined) ? found.join(",") : null;
  };
  return mapCitations(text, (list) =>
    list.replaceAll(numbered, (whole, ids: string) => swap(ids) ?? whole),
  ).replaceAll(numbered, (whole, ids: string) => {
    const found = swap(ids);
    return found === null ? whole : "\\cite{" + found + "}";
  });
}

const parts = (path: string) => {
  const kept: string[] = [];
  for (const part of path.replaceAll("\\", "/").split("/"))
    if (part === "..") kept.pop();
    else if (part && part !== ".") kept.push(part);
  return kept;
};

/** One document from its main file and the files it inputs. Null without a main file. */
export function joinLatex(files: ReadonlyMap<string, string>, limit = 500_000) {
  const mains = [...files].filter(
    ([name, text]) => /\.tex$/iu.test(name) && /\\begin\{document\}/u.test(text),
  );
  const main = mains.find(([name]) => /(?:^|\/)main\.tex$/iu.test(name)) ?? mains[0];
  if (!main) return null;
  const folder = parts(main[0]).slice(0, -1);
  const byPath = new Map([...files].map(([name, text]) => [parts(name).join("/"), text]));
  const missing = new Set<string>();
  const open = (text: string, seen: readonly string[]): string =>
    text.replaceAll(
      /\\(?:input|include|subfile)\s*\{([^{}]+)\}/gu,
      (command, name: string, at: number) => {
        if (commented(text, at)) return command;
        const path = parts(folder.join("/") + "/" + name.trim()).join("/");
        const found = [path, path + ".tex", parts(name).at(-1)!, parts(name).at(-1)! + ".tex"].find(
          (candidate) => byPath.has(candidate),
        );
        if (found === undefined || seen.includes(found)) {
          missing.add(name.trim());
          return command;
        }
        const inside = open(byPath.get(found)!, [...seen, found]);
        if (inside.length > limit) throw new Error("LaTeX document too long");
        return inside;
      },
    );
  const text = open(main[1].replaceAll("\r\n", "\n"), [parts(main[0]).join("/")]);
  if (text.length > limit) throw new Error("LaTeX document too long");
  return { text, main: main[0], others: mains.length - 1, missing: [...missing] };
}

/** The text of \title{…}, with nested braces and simple formatting removed. */
export function latexTitle(text: string) {
  const start = /\\title\s*(?:\[[^\]]*\]\s*)?\{/u.exec(text);
  if (!start) return "";
  const from = start.index + start[0].length;
  let depth = 1;
  let at = from;
  for (; at < text.length && depth; at++) {
    if (text[at] === "\\") at++;
    else if (text[at] === "{") depth++;
    else if (text[at] === "}") depth--;
  }
  return text
    .slice(from, at - 1)
    .replaceAll(/\\thanks\{[^{}]*\}/gu, "")
    .replaceAll(/\\\\|\\[A-Za-z]+\*?|[{}~]/gu, " ")
    .replaceAll(/\\([%&#_$])/gu, "$1")
    .replaceAll(/\s+/gu, " ")
    .trim();
}

const formulas =
  /\\begin\{(equation|align|gather|multline|eqnarray|math|displaymath|flalign|alignat|tikzpicture|verbatim|lstlisting|thebibliography)(\*?)\}[\s\S]*?\\end\{\1\2\}|\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$/gu;
const silent =
  /\\(?:label|ref|eqref|autoref|[cC]ref|pageref|includegraphics|begin|end|input|include|bibliography|bibliographystyle|url|vspace|hspace|setlength|nocite|usepackage)\*?(?:\[[^\]]*\])*\{[^{}]*\}(?:\[[^\]]*\])?/gu;

/**
 * LaTeX with its commands blanked out, so the checks read sentences and numbers. Every character
 * keeps its position, so an offset here is also an offset in the source. Other text is unchanged.
 */
export function readableText(source: string, tables = true) {
  if (!isLatex(source)) return source;
  let text = source.replaceAll(/(?<!\\)%[^\n]*/gu, blank);
  const begin = /\\begin\{document\}/u.exec(text);
  if (begin) {
    const from = begin.index + begin[0].length;
    text = blank(text.slice(0, from)) + text.slice(from);
  }
  const end = text.indexOf("\\end{document}");
  if (end >= 0) text = text.slice(0, end) + blank(text.slice(end));
  text = text.replaceAll(formulas, blank);
  if (!tables)
    text = text.replaceAll(/\\begin\{(tabular[x*]?|longtable)\}[\s\S]*?\\end\{\1\}/gu, blank);
  text = text
    .replaceAll(
      /(\\(?:part|chapter|(?:sub){0,2}section|paragraph)\*?(?:\[[^\]]*\])?\{)([^{}]*)\}/gu,
      (_, open: string, title: string) =>
        "#" + " ".repeat(open.length - 1) + title.replaceAll("\n", " ") + " ",
    )
    .replaceAll(citing, (whole: string) => {
      const ids = whole.replaceAll(/\[S\d+(?:\s*[,;]\s*S\d+)*\]|[^\n]/giu, (piece) =>
        piece.length > 1 ? piece : " ",
      );
      // A key that Kepler has no source for still names a source.
      return /\S/u.test(ids) ? ids : ids.replace(/^ {3}/u, "[?]");
    })
    .replaceAll(silent, blank)
    .replaceAll(/\\\\(?:\[[^\]]*\])?/gu, blank)
    .replaceAll(/\\([%&#_$])/gu, " $1")
    .replaceAll("---", " – ")
    .replaceAll("--", "– ")
    .replaceAll("``", "“ ")
    .replaceAll("''", "” ")
    .replaceAll(/\\[A-Za-z]+\*?|\\[^A-Za-z\n]/gu, blank)
    .replaceAll(/[{}~$]/gu, " ");
  // TeX ends a paragraph only at an empty line.
  const lines = text.split("\n");
  const alone = lines.map((line) => !line.trim() || line.startsWith("#"));
  return lines.reduce(
    (all, line, i) => all + (i ? (alone[i - 1] || alone[i] ? "\n" : " ") : "") + line,
    "",
  );
}

export type Equation = { tex: string; display: boolean; line: number };

/** The document's formulas once each, and the shorthands it defines for them. */
export function latexEquations(source: string) {
  const text = source.replaceAll(/(?<!\\)%[^\n]*/gu, blank);
  const found = new Map<string, Equation>();
  const start = Math.max(0, text.indexOf("\\begin{document}"));
  const pattern =
    /\\begin\{(equation|align|gather|alignat|multline|eqnarray)(\*?)\}[\s\S]*?\\end\{\1\2\}|\\\[([\s\S]*?)\\\]|\\\(([\s\S]*?)\\\)|\$\$([\s\S]*?)\$\$|(?<!\\)\$((?:\\[\s\S]|[^$\\])+)\$/gu;
  for (const match of text.slice(start).matchAll(pattern)) {
    const inline = match[4] ?? match[6];
    const tex = (match[3] ?? inline ?? match[5] ?? match[0])
      .replaceAll(/\\(?:label|nonumber|notag)(?:\{[^{}]*\})?/gu, "")
      .trim();
    if (tex && !found.has(tex))
      found.set(tex, {
        tex,
        display: inline === undefined,
        line: text.slice(0, start + match.index).split("\n").length,
      });
  }
  const shorthands: string[] = [];
  const define =
    /\\(?:(?:re)?newcommand|providecommand|DeclareMathOperator)\*?\s*\{?(\\[A-Za-z]+)\}?\s*((?:\[\d\])?)\s*(\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\})/gu;
  for (const [whole, name, count, value] of text.matchAll(define))
    shorthands.push(
      whole.startsWith("\\Declare")
        ? `\\gdef${name}{\\operatorname${value}}`
        : `\\gdef${name}${Array.from({ length: Number(count!.slice(1, 2)) }, (_, i) => "#" + (i + 1)).join("")}${value}`,
    );
  return { equations: [...found.values()], shorthands };
}
