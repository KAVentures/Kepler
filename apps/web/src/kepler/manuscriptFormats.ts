import { toHtml } from "hast-util-to-html";
import { sourceId } from "@t3tools/client-runtime/research-room";
import { sanitizeChatHast } from "@t3tools/shared/markdownHast";
import { markdownTree } from "../markdown/wordsHast";
import { base64Of } from "./largeFiles";
import { exportLatex } from "./latexExport";
import { latexFromHtml, latexSymbols } from "./latexFromHtml";
import type { Draft, StudioSource } from "./manuscriptWorkflow";
import { downloadBlob } from "./referenceExchange";
import { fileName } from "./versions";
import { WordPages } from "./wordPages";

export type ManuscriptFormat = "word" | "latex" | "markdown" | "html";

const wordType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const types: Readonly<Record<string, string>> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  webp: "image/webp",
};
const look = `body{max-width:44rem;margin:3rem auto;padding:0 1rem;font:1.05rem/1.6 Georgia,serif;color:#1a1a1a;background:#fff}
h1,h2,h3{line-height:1.25}img{max-width:100%;height:auto}table{border-collapse:collapse;margin:1rem 0}
td,th{border-bottom:1px solid #bbb;padding:.3rem .6rem;text-align:start;vertical-align:top}td p,th p{margin:0}`;

/** Adds the files of a figure to the text that shows them, as one ZIP. */
async function packed(files: ReadonlyMap<string, string | Uint8Array>) {
  const { default: Zip } = await import("jszip");
  const zip = new Zip();
  for (const [path, contents] of files) zip.file(path, contents);
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}
const escaped = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** The manuscript in another format, made from its Word file. */
async function formatted(
  format: ManuscriptFormat,
  word: Uint8Array,
  draft: Draft,
  shelf: readonly StudioSource[],
): Promise<{ ending: string; file: Blob }> {
  if (format === "word")
    return { ending: ".docx", file: new Blob([new Uint8Array(word)], { type: wordType }) };
  const pages = await WordPages.open(word);
  const { markdown, pictures } = await pages.forExport(format === "latex");
  const name = fileName(draft.title) || "Manuscript";
  if (format === "markdown") {
    const text = markdown + "\n";
    return pictures.size
      ? {
          ending: ".zip",
          file: await packed(
            new Map<string, string | Uint8Array>([[name + ".md", text], ...pictures]),
          ),
        }
      : { ending: ".md", file: new Blob([text], { type: "text/markdown;charset=utf-8" }) };
  }
  const { body } = new DOMParser().parseFromString(
    toHtml(sanitizeChatHast(markdownTree(markdown))),
    "text/html",
  );
  if (format === "html") {
    for (const image of body.querySelectorAll("img")) {
      const path = image.getAttribute("src") ?? "";
      const bytes = pictures.get(path);
      const type = types[path.split(".").at(-1)!.toLowerCase()];
      if (bytes && type) image.setAttribute("src", `data:${type};base64,${base64Of(bytes)}`);
    }
    const page = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escaped(draft.title || name)}</title><style>${look}</style></head>
<body>${body.innerHTML}</body></html>
`;
    return { ending: ".html", file: new Blob([page], { type: "text/html;charset=utf-8" }) };
  }
  const known = new Map<string, StudioSource>();
  for (const items of [shelf, draft.sources])
    for (const [i, source] of items.entries()) known.set(sourceId(source, i), source);
  const sources = [...known].map(([id, source]) => ({ ...source, ref: Number(id.slice(1)) }));
  // The reference list is LaTeX's own, so the heading above the one left out has nothing to say.
  const last = body.lastElementChild;
  if (last && /^H\d$/u.test(last.tagName)) last.remove();
  const { tex, bib, bibName } = exportLatex(
    { ...draft, body: latexFromHtml(body, draft.title), sources },
    "all",
  );
  const files = new Map<string, string | Uint8Array>([["main.tex", tex], ...pictures]);
  if (bib) files.set(bibName, latexSymbols(bib));
  return { ending: ".zip", file: await packed(files) };
}

export async function downloadManuscript(...request: Parameters<typeof formatted>) {
  const [format, , draft] = request;
  const { ending, file } = await formatted(...request);
  const name = fileName(draft.title) || "Manuscript";
  downloadBlob(name + (format === "latex" ? "-LaTeX" : "") + ending, file);
}
