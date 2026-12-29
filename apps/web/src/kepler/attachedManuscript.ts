import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { isLatex } from "@t3tools/client-runtime/research-room";
import { manuscriptSession } from "./manuscriptSession";
import { readManuscript } from "./readManuscript";
import { draftFile, shelfFile } from "./studyData";
import { studyFile } from "./studyFiles";
import { keepDraft } from "./versions";

const parts = [
  /^(?:abstract|summary|zusammenfassung|resumen|résumé|resumo|sammanfattning|streszczenie|аннотация|要旨|抄録|초록|摘要)$/iu,
  /^(?:introduction|background|einleitung|introducción|introdução|inledning|bakgrund|wstęp|wprowadzenie|введение|はじめに|緒言|서론|引言)$/iu,
  /^(?:(?:materials? and |patients and )?methods|methodology|(?:material und )?methoden|(?:materiales y )?métodos|(?:matériel et )?méthodes|(?:materiais e )?métodos|metod(?:er)?|(?:materiał i )?metody|методы|方法|(?:연구 )?방법)$/iu,
  /^(?:results|findings|ergebnisse|resultados|résultats|resultat|wyniki|результаты|結果|결과|结果)$/iu,
  /^(?:discussion|diskussion|discusión|discussão|dyskusja|обсуждение|考察|고찰|논의|讨论)$/iu,
  /^(?:conclusions?|schlussfolgerung(?:en)?|conclusi(?:ón|ones)|conclusão|slutsats(?:er)?|wnioski|выводы|заключение|結論|결론|结论)$/iu,
  /^(?:references|bibliography|literatur(?:verzeichnis)?|referencias|références|referências|referenser|bibliografia|литература|参考文献|참고문헌)$/iu,
];
/** Whether a text has the parts of a paper, each under its own heading. */
export function readsLikePaper(text: string) {
  const lines = text
    .split("\n")
    .filter((line) => line.length < 80)
    .map((line) => line.replaceAll(/^[\s#*\d.]+|[\s*:.]+$/gu, ""));
  return parts.filter((part) => lines.some((line) => part.test(line))).length >= 3;
}

type Found = Awaited<ReturnType<typeof readManuscript>>;

/** The manuscript among the files someone attached. Null when none of them reads like one. */
export async function manuscriptAmong(project: EnvironmentProject, files: readonly File[]) {
  const latex = files.filter(({ name }) => /\.(?:tex|bib|zip)$/iu.test(name));
  const written = files.filter(({ name }) => /\.(?:docx|pdf|md|txt)$/iu.test(name));
  // Several papers at once are something to read, not the paper being written.
  if (!latex.length && written.length !== 1) return null;
  const chosen = latex.length ? latex : written;
  const found = await readManuscript(project, chosen).catch(() => null);
  if (!found?.text.trim() || found.text.length > 500_000) return null;
  if (found.kind !== "latex" && !readsLikePaper(found.text)) return null;
  const draft = await studyFile(project, draftFile).opened();
  if (!draft || draft.body.trim() === found.text.trim()) return null;
  const file = chosen.find(({ name }) => !/\.bib$/iu.test(name)) ?? chosen[0]!;
  return {
    file,
    found,
    replaces: draft.body.trim() !== "",
    // A PDF is as often a paper by someone else.
    sure: found.kind !== "pdf",
  };
}

/** Makes an attached file the manuscript of the study. What was there is kept as a version. */
export async function saveAsManuscript(project: EnvironmentProject, file: File, found: Found) {
  const drafts = studyFile(project, draftFile);
  const draft = await drafts.opened();
  if (!draft) return false;
  const paged = !isLatex(draft.body);
  const session = manuscriptSession(project);
  if (paged) {
    if (!(await session.flush())) return false;
    // The pages may never have been open, or been changed in Word since.
    await session.load();
    if (session.getSnapshot().status !== "ready") return false;
  }
  if (found.kind === "word") {
    const outcome = await session.openWord(file);
    return outcome === "opened" || outcome === "smaller";
  }
  const before = drafts.getSnapshot().value;
  if (before.body.trim() && !(await keepDraft(project, before, "Before manuscript import")))
    return false;
  const latex = found.kind === "latex" ? found : null;
  if (latex?.added && !(await studyFile(project, shelfFile).save(latex.shelf, true))) return false;
  const linked = new Set(latex?.sources.map(({ id }) => id));
  return drafts.save(
    {
      ...before,
      title:
        (before.body.trim() && before.title) || latex?.title || file.name.replace(/\.\w+$/u, ""),
      body: found.text,
      sources: [...before.sources.filter(({ id }) => !linked.has(id)), ...(latex?.sources ?? [])],
    },
    true,
  );
}
