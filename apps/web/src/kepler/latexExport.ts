import { citationMarkers, restoreCitations, sourceId } from "@t3tools/client-runtime/research-room";
import type { Draft } from "./manuscriptWorkflow";
import { asBib } from "./referenceExchange";
import type { Citation } from "./researchPlatforms";

const extraBib = "kepler-sources";

/**
 * The manuscript with its original citation keys, plus records for sources added in Kepler. A
 * paper that was never LaTeX has no reference file of its own, so it gets the records of all.
 */
export function exportLatex(draft: Draft, records: "added" | "all" = "added") {
  const used = new Set(Array.from(citationMarkers(draft.body), (marker) => marker.id));
  const keys = new Map<string, string>();
  const added: { key: string; record: Citation }[] = [];
  for (const [i, source] of draft.sources.entries()) {
    const id = sourceId(source, i);
    const original = source.record?.key;
    const key = original ?? "kepler" + id.slice(1);
    keys.set(id, key);
    if ((records === "all" || original === undefined) && used.has(id))
      added.push({
        key,
        record: source.record ?? {
          platform: "BibTeX",
          title: source.title,
          identifier: "",
          url: "",
          authors: [],
          date: "",
          doi: "",
          version: "",
          files: [],
          abstract: "",
          imported: "",
          via: "",
        },
      });
  }
  let tex = restoreCitations(draft.body, keys);
  if (added.length && !tex.includes(extraBib)) {
    if (/^[^%\n]*\\bibliography\{[^{}]+\}/mu.test(tex))
      tex = tex.replace(/^([^%\n]*\\bibliography\{[^{}]+)\}/mu, "$1," + extraBib + "}");
    else if (/^[^%\n]*\\addbibresource/mu.test(tex))
      tex = tex.replace(
        /^([^%\n]*\\addbibresource)/mu,
        (line) => "\\addbibresource{" + extraBib + ".bib}\n" + line,
      );
    else if (!tex.includes("\\begin{thebibliography}"))
      tex = tex.replace(
        "\\end{document}",
        () => "\\bibliographystyle{plain}\n\\bibliography{" + extraBib + "}\n\\end{document}",
      );
  }
  return {
    tex,
    bib: added.length
      ? asBib(
          added.map((item) => item.record),
          added.map((item) => item.key),
        )
      : null,
    bibName: extraBib + ".bib",
  };
}
