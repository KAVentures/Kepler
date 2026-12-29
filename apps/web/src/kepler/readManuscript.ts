import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { readLatex } from "./latexFile";
import { readPaper } from "./researchPapers";
import { inspectWordImport } from "./wordFile";

export async function readPlainText(file: File) {
  if (file.size > 64000000) throw new Error();
  const text = await file.text();
  if (!text.trim() || text.length > 500000) throw new Error();
  return text;
}

const latexFile = /\.(?:tex|bib|zip)$/iu;

/** The text of a manuscript in any format Kepler can open. Throws when there is none. */
export async function readManuscript(project: EnvironmentProject, files: File[]) {
  if (files.some((item) => latexFile.test(item.name)))
    return { kind: "latex", ...(await readLatex(project, files)) } as const;
  const file = files[0]!;
  if (file.size > 64000000) throw new Error();
  if (/\.docx$/iu.test(file.name))
    return { kind: "word", ...(await inspectWordImport(file)) } as const;
  if (/\.pdf$/iu.test(file.name)) {
    const pages = await readPaper(file);
    return {
      kind: "pdf",
      text: pages.join("\n\n"),
      blank: pages.flatMap((p, i) => (p ? [] : [i + 1])),
    } as const;
  }
  if (!/\.(?:md|txt)$/iu.test(file.name)) throw new Error();
  return { kind: "text", text: await readPlainText(file) } as const;
}
