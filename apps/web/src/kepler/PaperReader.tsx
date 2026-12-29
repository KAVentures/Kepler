import { quotePieces } from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { T, useGT } from "gt-react";
import { XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "../components/ui/button";
import { lazyPanel } from "../lib/lazyPanel";
import type { OpenPassage } from "./chatMaterial";
import { readAndSave } from "./LocalPapers";
import { pdfUrl } from "./paperFiles";
import { FileButton } from "./StudyStatus";
import { papersFile, type SavedPaper } from "./studyData";
import { useStudyFile } from "./studyFiles";

const PdfViewer = lazyPanel(() => import("../components/files/PdfViewer"));

/** The saved text around a quote, for a source without its PDF. */
function PlainText({ text, quote }: { text: string; quote: string }) {
  const mark = useRef<HTMLElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- brings the marked words into view once the text is on screen
  useEffect(() => mark.current?.scrollIntoView({ block: "center" }), []);
  const words = text.split(/(?<=\s)(?=\S)/u);
  const [from, to] = quotePieces(words, quote) ?? [0, 0];
  return (
    <p className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 whitespace-pre-wrap">
      {words.slice(0, from).join("")}
      <mark ref={mark}>{words.slice(from, to).join("")}</mark>
      {words.slice(to).join("")}
    </p>
  );
}

function PaperPage({
  study,
  paper,
  page,
  text,
  quote,
}: {
  study: EnvironmentProject;
  paper: SavedPaper;
  page: number;
  text: string;
  quote: string;
}) {
  const gt = useGT();
  const [src, setSrc] = useState<string | null>();
  const [adding, setAdding] = useState(false);
  const [failed, setFailed] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the host signs an address for the saved file
  useEffect(() => {
    let current = true;
    void pdfUrl(study, paper)
      .catch(() => null)
      .then((url) => {
        if (current) setSrc(url);
      });
    return () => {
      current = false;
    };
  }, [study, paper]);
  if (src === undefined)
    return (
      <p role="status" className="px-3">
        <T>Opening the paper…</T>
      </p>
    );
  if (src)
    return (
      <PdfViewer
        src={src}
        title={paper.title}
        initialView={{ page: page - 1, offset: 0, zoom: null, left: 0 }}
        quote={quote}
      />
    );
  const add = async (file: File) => {
    setAdding(true);
    setFailed(!(await readAndSave(study, file, paper)));
    setAdding(false);
  };
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 px-3">
        <p className="min-w-40 flex-1 text-muted-foreground">
          {adding
            ? gt`Reading the PDF…`
            : failed
              ? gt`Could not read or save this PDF.`
              : gt`Kepler has only the text of this paper. Add the PDF again to see the page itself.`}
        </p>
        {!adding && (
          <FileButton
            accept=".pdf,application/pdf"
            label={gt`Read ${{ title: paper.title }} again`}
            choose={([file]) => file && void add(file)}
          >
            <T>Add the PDF</T>
          </FileButton>
        )}
      </div>
      <PlainText text={text} quote={quote} />
    </>
  );
}

/** A source beside the manuscript, open at the words a sentence rests on. */
export function PaperReader({
  study,
  passage: { place, quote },
  close,
}: {
  study: EnvironmentProject;
  passage: OpenPassage;
  close: () => void;
}) {
  const gt = useGT();
  const { items } = useStudyFile(study, papersFile).value;
  const { paper: found, page, text, source } = place;
  // Adding the PDF saves the paper again under a new id.
  const paper =
    found &&
    (items.find(({ id }) => id === found.id) ??
      items.find(({ title, pages }) => title === found.title && pages === found.pages) ??
      found);
  const name = [source, paper?.title].filter(Boolean).join(" · ");
  return (
    <section
      aria-label={gt`Source`}
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 border-b pt-2 text-sm @4xl/study:border-e @4xl/study:border-b-0"
    >
      <div className="flex items-center justify-between gap-2 px-3">
        <strong className="min-w-0 truncate">
          {page ? gt`${{ name }}, page ${{ page }}` : gt`Saved text of ${{ name }}`}
        </strong>
        <Button size="icon-xs" variant="ghost" aria-label={gt`Close the source`} onClick={close}>
          <XIcon />
        </Button>
      </div>
      {paper && page ? (
        <PaperPage
          key={[paper.id, page, quote].join("\n")}
          study={study}
          paper={paper}
          page={page}
          text={text}
          quote={quote}
        />
      ) : (
        <PlainText key={text + quote} text={text} quote={quote} />
      )}
    </section>
  );
}
