import {
  indexPaper,
  packPages,
  unpackPages,
  type Paper,
} from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { newMessageId } from "../lib/utils";
import { base64Of, fileUrl } from "./largeFiles";
import { papersFile, type SavedPaper } from "./studyData";
import {
  maxFileBytes,
  readStudyFile,
  studyFile,
  studyFolderName,
  writeStudyFile,
} from "./studyFiles";

const partPath = (id: string, part: number) => `${studyFolderName}/data/papers/${id}-${part}.json`;
const parts = (paper: SavedPaper) =>
  Array.from({ length: paper.parts }, (_, part) => partPath(paper.id, part + 1));

/** One message carries the whole file to the host, so a very large PDF leaves only its text. */
const maxPdfBytes = 30 * 1024 * 1024;
const pdfPath = (id: string) => `${studyFolderName}/data/papers/${id}.pdf`;
export const pdfUrl = (study: EnvironmentProject, saved: SavedPaper) =>
  saved.pdf ? fileUrl(study, pdfPath(saved.id)) : Promise.resolve(null);

const opened = new Map<string, Promise<Paper | null>>();

/** The searchable text of one PDF, or null when its files are missing or damaged. */
export function openPaper(study: EnvironmentProject, saved: SavedPaper): Promise<Paper | null> {
  const key = JSON.stringify([study.environmentId, study.workspaceRoot, saved.id]);
  const known = opened.get(key);
  if (known) return known;
  const reading = Promise.all(parts(saved).map((path) => readStudyFile(study, path))).then(
    (files) => {
      const pages = unpackPages(
        files.map((file) => (file && !file.truncated ? file.contents : null)),
        saved.pages,
      );
      if (!pages) opened.delete(key);
      return pages && indexPaper(saved.id, saved.title, pages);
    },
  );
  opened.set(key, reading);
  return reading;
}

/**
 * Writes the text first and lists it last, so the list never names a paper that is only half there.
 * `replaces` is an earlier reading of the same PDF.
 */
export async function savePaper(
  study: EnvironmentProject,
  title: string,
  pages: readonly string[],
  replaces?: SavedPaper,
  scanned: Record<string, number> = {},
  pdf?: File,
): Promise<SavedPaper | null> {
  const list = studyFile(study, papersFile);
  const files = packPages(pages, maxFileBytes);
  if (!files || list.getSnapshot().status !== "ready") return null;
  const encoder = new TextEncoder();
  const id = newMessageId().replaceAll(/[^\w-]/gu, "-");
  const kept =
    pdf !== undefined &&
    pdf.size <= maxPdfBytes &&
    (await writeStudyFile(
      study,
      pdfPath(id),
      base64Of(new Uint8Array(await pdf.arrayBuffer())),
      null,
      "base64",
    )) === "saved";
  const saved: SavedPaper = {
    id,
    title,
    at: new Date().toISOString(),
    pages: pages.length,
    blank: pages.filter((page, n) => !page && scanned[n + 1] === undefined).length,
    parts: files.length,
    bytes: files.reduce((sum, file) => sum + encoder.encode(file).length, 0),
    ...(Object.keys(scanned).length && { scanned }),
    ...(kept && { pdf: true }),
  };
  for (const [part, contents] of files.entries())
    if ((await writeStudyFile(study, partPath(saved.id, part + 1), contents, null)) !== "saved") {
      await emptyFiles(study, saved);
      return null;
    }
  const { items } = list.getSnapshot().value;
  const listed = await list.save(
    {
      items: replaces
        ? items.map((item) => (item.id === replaces.id ? saved : item))
        : [saved, ...items],
    },
    true,
  );
  if (listed && replaces) await emptyFiles(study, replaces);
  return listed ? saved : null;
}

export async function removePaper(study: EnvironmentProject, paper: SavedPaper) {
  const list = studyFile(study, papersFile);
  const { items } = list.getSnapshot().value;
  const listed = await list.save({ items: items.filter((item) => item.id !== paper.id) }, true);
  if (listed) await emptyFiles(study, paper);
}

// The host has no way to delete a file, so the text goes and an empty file stays.
async function emptyFiles(study: EnvironmentProject, paper: SavedPaper) {
  if (paper.pdf) await writeStudyFile(study, pdfPath(paper.id), "", null);
  for (const path of parts(paper)) await writeStudyFile(study, path, "[]\n", null);
}

type BrowserPaper = { id: string; title: string; pages: string[] };
const moves = new Map<string, Promise<void>>();

/** Earlier versions kept page text in one browser. Each paper leaves it once the folder has it. */
export function moveBrowserPapers(study: EnvironmentProject, scope: string): Promise<void> {
  const running = moves.get(scope);
  if (running) return running;
  const move = (async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("kepler-papers", 1);
      request.onupgradeneeded = () =>
        request.result
          .createObjectStore("papers", { keyPath: ["scope", "id"] })
          .createIndex("scope", "scope");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const store = (mode: IDBTransactionMode) =>
        db.transaction("papers", mode).objectStore("papers");
      const papers = await new Promise<BrowserPaper[]>((resolve, reject) => {
        const request = store("readonly").index("scope").getAll(scope);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      for (const { id, title, pages } of papers) {
        if (!(await savePaper(study, title, pages))) return;
        store("readwrite").delete([scope, id]);
      }
    } finally {
      db.close();
    }
  })()
    // A browser without storage has nothing to move.
    .catch(() => undefined)
    .finally(() => moves.delete(scope));
  moves.set(scope, move);
  return move;
}
