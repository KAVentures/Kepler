import { matchingPages, type Paper, type RoomExcerpt } from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { formatBytes } from "@t3tools/shared/formatBytes";
import * as Schema from "effect/Schema";
import { T, useGT, useLocale } from "gt-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { moveBrowserPapers, openPaper, removePaper, savePaper } from "./paperFiles";
import { LockedRunProblem } from "./lockedFrame";
import { readPaper, readScannedPages } from "./researchPapers";
import { isScanLanguage, scanLanguages, type ScanLanguage } from "./scanReader";
import { FileButton, StudyStatus } from "./StudyStatus";
import { papersFile, type SavedPaper } from "./studyData";
import { useStudyFile } from "./studyFiles";

const hint = "text-xs leading-relaxed text-muted-foreground";
const pdf = ".pdf,application/pdf";
const isProblem = Schema.is(LockedRunProblem);

export async function readAndSave(study: EnvironmentProject, file: File, replaces?: SavedPaper) {
  try {
    const pages = await readPaper(file);
    return await savePaper(study, replaces?.title ?? file.name, pages, replaces, {}, file);
  } catch {
    return null;
  }
}

type ScanOutcome = SavedPaper | "stopped" | "download" | "failed";
/** Pages finished before a stop or a failure are kept, since each one can take several seconds. */
async function readScansAndSave(
  study: EnvironmentProject,
  file: File,
  saved: SavedPaper,
  paper: Paper,
  language: ScanLanguage,
  signal: AbortSignal,
  progress: (done: number) => void,
): Promise<{ outcome: ScanOutcome; saved: SavedPaper | null }> {
  const pages = [...paper.pages];
  const scanned = { ...saved.scanned };
  const before = Object.keys(scanned).length;
  let problem: ScanOutcome | undefined;
  try {
    const scans = pages.flatMap((text, n) => (text || scanned[n + 1] !== undefined ? [] : [n]));
    await readScannedPages(file, saved.pages, scans, language, signal, (n, { text, sure }) => {
      pages[n] = text;
      scanned[n + 1] = sure;
      progress(Object.keys(scanned).length - before);
    });
  } catch (error) {
    problem = signal.aborted
      ? "stopped"
      : isProblem(error) && error.kind === "download"
        ? "download"
        : "failed";
  }
  const next =
    Object.keys(scanned).length > before
      ? await savePaper(study, saved.title, pages, saved, scanned, file)
      : null;
  return { outcome: problem ?? next ?? "failed", saved: next };
}

/** A few at a time, so a large library on a remote computer does not queue up every other request. */
async function openAll(
  study: EnvironmentProject,
  items: readonly SavedPaper[],
  signal: AbortSignal,
  opened: (id: string, paper: Paper | null) => void,
) {
  const waiting = [...items];
  const next = async () => {
    for (let item = waiting.shift(); item && !signal.aborted; item = waiting.shift()) {
      const paper = await openPaper(study, item);
      if (!signal.aborted) opened(item.id, paper);
    }
  };
  await Promise.all(Array.from({ length: 6 }, next));
}

function PaperPages({
  saved,
  paper,
  query,
  busy,
  held,
  save,
  reread,
  scan,
  remove,
}: {
  saved: SavedPaper;
  /** Undefined while its text is on the way, null when it could not be read. */
  paper: Paper | null | undefined;
  query: string;
  busy: boolean;
  /** The PDF itself, while this page is still open after it was chosen. */
  held: File | undefined;
  save: (s: RoomExcerpt) => void;
  reread: (file: File) => void;
  scan: (file: File, paper: Paper, language: ScanLanguage) => void;
  remove: () => void;
}) {
  const gt = useGT();
  const matches = paper ? matchingPages(paper, query) : [];
  const [offset, setOffset] = useState(0);
  const locale = useLocale();
  const [language, setLanguage] = useState<ScanLanguage>(isScanLanguage(locale) ? locale : "en");
  return (
    <details className="border-t py-2">
      <summary className="cursor-pointer break-all">
        {saved.title} · {paper ? matches.length + "/" : ""}
        {saved.pages} <T>pages</T>
      </summary>
      {paper === null && (
        <p role="alert" className="my-2">
          <T>
            The saved text of this PDF is missing or damaged. Choose the PDF again to restore it.
          </T>
        </p>
      )}
      {saved.blank > 0 && paper && (
        <div className="my-2 space-y-2 rounded-lg bg-muted p-3">
          <p>
            {gt`Pages without text: ${{ count: saved.blank }}. They may be scans.`}{" "}
            <T>
              Kepler can read the words on this computer. The first time downloads about 7 MB of
              public software. Your PDF is not uploaded.
            </T>
          </p>
          {!busy && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="rounded-lg border bg-background px-2 py-1.5 text-sm"
                aria-label={gt`Language of the scans`}
                value={language}
                onChange={(e) => isScanLanguage(e.target.value) && setLanguage(e.target.value)}
              >
                {Object.entries(scanLanguages).map(([code, [name]]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
              {held ? (
                <Button variant="outline" onClick={() => scan(held, paper, language)}>
                  <T>Read the scans</T>
                </Button>
              ) : (
                <FileButton
                  accept={pdf}
                  label={gt`Choose ${{ title: saved.title }} to read its scans`}
                  choose={([file]) => file && scan(file, paper, language)}
                >
                  <T>Choose the PDF to read its scans</T>
                </FileButton>
              )}
            </div>
          )}
        </div>
      )}
      <div className="my-2 flex flex-wrap items-center gap-2">
        {!busy && (
          <FileButton
            accept={pdf}
            label={gt`Read ${{ title: saved.title }} again`}
            choose={([file]) => file && reread(file)}
          >
            <T>Read the PDF again</T>
          </FileButton>
        )}
        <Button variant="ghost" disabled={busy} onClick={remove}>
          <T>Remove PDF index</T>
        </Button>
        <span className={hint}>
          {formatBytes(saved.bytes)}
          {!saved.pdf && " · " + gt`only the text is saved`}
        </span>
      </div>
      {matches.slice(offset, offset + 5).map((n) => {
        const text = paper?.pages[n] ?? "";
        const sure = saved.scanned?.[n + 1];
        const title =
          saved.title + " · p. " + (n + 1) + (sure === undefined ? "" : " · read from a scan");
        return (
          <div key={n} className="space-y-1 border-t py-2">
            <strong className="text-xs">
              {gt`Page`} {n + 1}
            </strong>
            {sure !== undefined && (
              <p className={hint}>
                {gt`Read from a scan, about ${{ sure }}% sure. Compare it with the page before you quote it.`}
              </p>
            )}
            <p className="max-h-44 overflow-y-auto text-xs whitespace-pre-wrap">{text}</p>
            <Button variant="outline" disabled={!text} onClick={() => save({ title, text })}>
              <T>Save page as excerpt</T>
            </Button>
          </div>
        );
      })}
      {offset > 0 && (
        <Button variant="ghost" onClick={() => setOffset(offset - 5)}>
          <T>Previous pages</T>
        </Button>
      )}
      {offset + 5 < matches.length && (
        <Button variant="ghost" onClick={() => setOffset(offset + 5)}>
          <T>Next pages</T>
        </Button>
      )}
    </details>
  );
}

/** Page text of the researcher's own PDFs, kept in the study folder and searched on this device. */
export function LocalPapers({
  study,
  scope,
  save,
}: {
  study: EnvironmentProject;
  scope: string;
  save: (s: RoomExcerpt) => void;
}) {
  const gt = useGT();
  const { file, value, status, problem } = useStudyFile(study, papersFile);
  const { items } = value;
  const [open, setOpen] = useState(false);
  const [papers, setPapers] = useState<ReadonlyMap<string, Paper | null>>(new Map());
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [progress, setProgress] = useState<{ done: number; all: number }>();
  const [held, setHeld] = useState<ReadonlyMap<string, File>>(new Map());
  const scanning = useRef<AbortController>(undefined);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Reading scans keeps the processor busy, so it ends with this page.
  useEffect(() => () => scanning.current?.abort(), []);
  const ready = status === "ready";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Page text an earlier version left in this browser belongs in the study folder.
  useEffect(() => {
    if (ready) void moveBrowserPapers(study, scope);
  }, [ready, study, scope]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Page text is read from the study folder only once somebody looks at this list.
  useEffect(() => {
    if (!open) return;
    const control = new AbortController();
    void openAll(study, items, control.signal, (id, paper) =>
      setPapers((now) => (now.get(id) === paper ? now : new Map(now).set(id, paper))),
    );
    return () => control.abort();
  }, [open, study, items]);
  const waiting = items.filter((item) => !papers.has(item.id)).length;
  const searching = filter.trim() !== "";
  const shown = searching
    ? items.filter((item) => {
        const paper = papers.get(item.id);
        return paper && matchingPages(paper, filter).length > 0;
      })
    : items;

  const hold = (id: string, chosen: File) => setHeld((now) => new Map(now).set(id, chosen));
  async function read(chosen: File, replaces?: SavedPaper) {
    setBusy(true);
    setNotice("");
    const saved = await readAndSave(study, chosen, replaces);
    if (saved) hold(saved.id, chosen);
    else
      setNotice(
        gt`Could not read or save this PDF. Check that the study folder is available, that the file is within the limits and that it has no password.`,
      );
    setFilter("");
    setBusy(false);
  }
  async function scan(chosen: File, saved: SavedPaper, paper: Paper, language: ScanLanguage) {
    const control = new AbortController();
    scanning.current = control;
    setBusy(true);
    setNotice("");
    setProgress({ done: 0, all: saved.blank });
    const result = await readScansAndSave(
      study,
      chosen,
      saved,
      paper,
      language,
      control.signal,
      (done) => setProgress({ done, all: saved.blank }),
    );
    if (result.saved) hold(result.saved.id, chosen);
    const { outcome } = result;
    if (outcome === "stopped") setNotice(gt`Stopped. Pages read so far are saved.`);
    else if (outcome === "download")
      setNotice(
        gt`Could not download the software that reads scans. Check your internet connection and try again.`,
      );
    else if (outcome === "failed")
      setNotice(
        gt`Could not read all scans. Pages read so far are saved. Check that you chose the same PDF.`,
      );
    setProgress(undefined);
    setBusy(false);
  }
  return (
    <details className="border-b pb-2" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer font-medium">
        <T>Search local PDFs</T> · {items.length}
      </summary>
      <p className={hint}>
        <T>
          Kepler keeps each PDF and its text in the study folder, so they move with your study. AI
          assistants may be able to read files in that folder. Up to 64 MB, 2,000 pages and 12
          million characters per file. Of a PDF over 30 MB, only the text is kept.
        </T>
      </p>
      <div className="my-2">
        {ready && !busy && (
          <FileButton
            accept={pdf}
            label={gt`Index PDF`}
            choose={([chosen]) => chosen && void read(chosen)}
          >
            <T>Add a PDF</T>
          </FileButton>
        )}
      </div>
      <StudyStatus file={file} problem={problem} />
      {(busy || waiting > 0) && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="status" className={hint}>
            {progress
              ? gt`Reading scans: ${{ done: progress.done }} of ${{ all: progress.all }} pages. This can take several seconds per page.`
              : busy
                ? gt`Reading the PDF…`
                : gt`Opening index…`}
          </p>
          {progress && (
            <Button variant="outline" onClick={() => scanning.current?.abort()}>
              <T>Stop</T>
            </Button>
          )}
        </div>
      )}
      {notice && <p role="alert">{notice}</p>}
      {items.length > 0 && (
        <>
          <p className={hint}>
            {gt`Saved page text: ${{ size: formatBytes(items.reduce((sum, item) => sum + item.bytes, 0)) }}`}
          </p>
          <Input
            aria-label={gt`Search pages`}
            placeholder={gt`Match all words on a page`}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </>
      )}
      {searching && !waiting && !shown.length && (
        <p role="status" className={hint}>
          <T>No page has all of these words.</T>
        </p>
      )}
      <div className="max-h-80 space-y-3 overflow-y-auto break-words">
        {shown.map((saved) => (
          <PaperPages
            key={saved.id + ":" + filter}
            saved={saved}
            paper={papers.get(saved.id)}
            query={filter}
            busy={busy}
            held={held.get(saved.id)}
            save={save}
            scan={(chosen, paper, language) => void scan(chosen, saved, paper, language)}
            reread={(chosen) => void read(chosen, saved)}
            remove={() => {
              if (window.confirm(gt`Remove indexed text? Saved excerpts and chats will remain.`))
                void removePaper(study, saved);
            }}
          />
        ))}
      </div>
    </details>
  );
}
