import { useState } from "react";
import { T, useGT } from "gt-react";
import { Button } from "../components/ui/button";
import { newMessageId } from "../lib/utils";
import { FileButton } from "./StudyStatus";
import { maxFileBytes } from "./studyFiles";
import type { Shelf } from "./studyData";
import {
  parseLibrary,
  appendReferences,
  possibleDuplicates,
  asBib,
  asRis,
  asCsl,
} from "./referenceExchange";

type Preview = ReturnType<typeof parseLibrary> & {
  original: Shelf;
  selected: Set<number>;
  duplicates: boolean[];
};
async function readFile(file: File, shelf: Shelf) {
  if (file.size > 5_000_000) throw new Error("Reference file too large");
  const parsed = parseLibrary(await file.text(), new Date().toISOString());
  const duplicates = possibleDuplicates(shelf, parsed.records);
  const selected = new Set(duplicates.flatMap((duplicate, index) => (duplicate ? [] : [index])));
  return { ...parsed, duplicates, selected, original: shelf };
}

function download(name: string, contents: string) {
  const url = URL.createObjectURL(new Blob([contents], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function ReferenceExchangePanel({
  shelf,
  change,
}: {
  shelf: Shelf;
  change: (next: Shelf) => void;
}) {
  const gt = useGT();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [page, setPage] = useState(0);
  const records = shelf.items.flatMap((source) => (source.record ? [source.record] : []));
  const pageSize = 20;
  const outdated = preview && preview.original !== shelf;
  async function choose(file: File) {
    setPreview(null);
    setBusy(true);
    setMessage("");
    setPage(0);
    try {
      setPreview(await readFile(file, shelf));
    } catch {
      setMessage(
        gt`Could not read the file. Use a complete RIS, literal BibTeX or CSL JSON export with 1–1,000 records, up to 5 MB.`,
      );
    }
    setBusy(false);
  }
  function addSelected() {
    if (!preview || outdated || !preview.selected.size) return;
    const selected = preview.records.filter((_, index) => preview.selected.has(index));
    const next = appendReferences(shelf, selected, () => newMessageId());
    if (new TextEncoder().encode(JSON.stringify(next, null, 2) + "\n").length > maxFileBytes) {
      setMessage(
        gt`The selection would exceed the 1 MB study library limit. Choose fewer references. Nothing was added.`,
      );
      return;
    }
    change(next);
    setPreview(null);
    setMessage(gt`Added to this library. Check a passage separately before sharing it with AI.`);
  }
  return (
    <details className="space-y-3 rounded-lg border p-3">
      <summary className="cursor-pointer font-medium">
        <T>Import or export references</T>
      </summary>
      <p className="text-xs leading-relaxed text-muted-foreground">
        <T>
          Export a collection from Zotero or another reference manager as CSL JSON, RIS or BibTeX.
          Kepler reads basic metadata and abstracts locally. Attachments, annotations and BibTeX
          macros are excluded.
        </T>
      </p>
      <fieldset disabled={busy}>
        <FileButton
          label={gt`Choose a reference file`}
          accept=".ris,.bib,.bibtex,.json"
          choose={(files) => void choose(files[0]!)}
        >
          {busy ? gt`Reading references…` : gt`Choose a reference file`}
        </FileButton>
      </fieldset>
      {preview && (
        <div className="space-y-2">
          <p>
            {preview.selected.size}/{preview.records.length} <T>selected</T> ·{" "}
            {preview.duplicates.filter(Boolean).length} <T>possible duplicates</T> ·{" "}
            {preview.skipped} <T>skipped without titles</T>
          </p>
          {outdated ? (
            <p role="alert">
              <T>The library changed. Choose the file again to recheck duplicates.</T>
            </p>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">
                <T>
                  Matching titles or DOIs start unchecked. Compare editions before including
                  duplicates.
                </T>
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setPreview({ ...preview, selected: new Set() })}
                >
                  <T>Clear selection</T>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setPreview({
                      ...preview,
                      selected: new Set(preview.duplicates.flatMap((dup, i) => (dup ? [] : [i]))),
                    })
                  }
                >
                  <T>Select nonduplicates</T>
                </Button>
              </div>
              <div className="max-h-72 overflow-auto">
                {preview.records
                  .slice(page * pageSize, (page + 1) * pageSize)
                  .map((record, within) => {
                    const index = page * pageSize + within;
                    return (
                      <label className="flex items-start gap-2 border-t py-2" key={index}>
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={preview.selected.has(index)}
                          onChange={(event) => {
                            const selected = new Set(preview.selected);
                            if (event.target.checked) selected.add(index);
                            else selected.delete(index);
                            setPreview({ ...preview, selected });
                          }}
                        />
                        <span className="min-w-0 break-words">
                          {record.title}
                          <span className="block text-xs text-muted-foreground">
                            {[record.authors[0], record.date, record.doi]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                          {preview.duplicates[index] && (
                            <span className="text-xs font-medium">
                              <T>Possible duplicate</T> ·{" "}
                            </span>
                          )}
                          <span className="text-xs">
                            {record.abstract ? gt`Includes abstract` : gt`Reference only`}
                          </span>
                        </span>
                      </label>
                    );
                  })}
              </div>
              {preview.records.length > pageSize && (
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!page}
                    onClick={() => setPage(page - 1)}
                  >
                    <T>Previous</T>
                  </Button>
                  {page + 1}/{Math.ceil(preview.records.length / pageSize)}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={(page + 1) * pageSize >= preview.records.length}
                    onClick={() => setPage(page + 1)}
                  >
                    <T>Next</T>
                  </Button>
                </div>
              )}
              <Button disabled={!preview.selected.size} onClick={addSelected}>
                <T>Add selected references</T>
              </Button>
            </>
          )}
          <Button
            variant="ghost"
            onClick={() => {
              setPreview(null);
              setMessage("");
            }}
          >
            <T>Cancel import</T>
          </Button>
        </div>
      )}
      {message && <p role="status">{message}</p>}
      {records.length > 0 && (
        <div className="space-y-2 border-t pt-3">
          <p className="text-xs">
            <T>
              Download basic metadata and abstracts for catalog records only. Manually entered
              passages and PDF notes stay private. Check publication types and formatting in your
              reference manager.
            </T>
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => download("Kepler.ris", asRis(records))}>
              <T>Export RIS</T>
            </Button>
            <Button variant="outline" onClick={() => download("Kepler.bib", asBib(records))}>
              <T>Export BibTeX</T>
            </Button>
            <Button variant="outline" onClick={() => download("Kepler.json", asCsl(records))}>
              <T>Export CSL JSON</T>
            </Button>
          </div>
        </div>
      )}
    </details>
  );
}
