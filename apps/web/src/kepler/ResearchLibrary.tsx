import type { RoomExcerpt } from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { T, useGT } from "gt-react";
import { useEffect, useRef, useState } from "react";
import type { StudioSource } from "./manuscriptWorkflow";
import { LocalPapers } from "./LocalPapers";
import { searchPapers, type Publication } from "./researchPapers";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";

const hint = "text-xs leading-relaxed text-muted-foreground";
const list = "max-h-80 overflow-y-auto space-y-3 break-words";
export function ResearchLibrary({
  study,
  scope,
  save,
}: {
  study: EnvironmentProject;
  scope: string;
  save: (s: RoomExcerpt & Pick<StudioSource, "record">) => void;
}) {
  const gt = useGT();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Publication[]>([]);
  const [status, setStatus] = useState("");
  const [searching, setSearching] = useState(false);
  const controller = useRef<AbortController | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- An outgoing search would keep running after its page is gone.
  useEffect(() => () => controller.current?.abort(), []);
  async function search(service: "crossref" | "pmc") {
    const request = new AbortController();
    controller.current = request;
    setSearching(true);
    setResults([]);
    setStatus("");
    try {
      const rows = await searchPapers(
        query.trim(),
        service,
        AbortSignal.any([request.signal, AbortSignal.timeout(20000)]),
      );
      setResults(rows);
      if (!rows.length) setStatus(gt`No publications found.`);
    } catch {
      if (!request.signal.aborted)
        setStatus(gt`Search unavailable. Try the other catalog or add an excerpt.`);
    }
    setSearching(false);
  }
  return (
    <>
      <details open className="group border-b pb-2">
        <summary className="cursor-pointer font-medium">
          <T>Find papers</T>
        </summary>
        <div className="mt-2 space-y-2">
          <p className={hint}>
            <T>Only your search terms go to the catalog you choose.</T>
          </p>
          <Input
            aria-label={gt`Literature search`}
            placeholder={gt`Keywords, title or DOI`}
            value={query}
            disabled={searching}
            maxLength={500}
            onChange={(e) => {
              setQuery(e.target.value);
              setResults([]);
              setStatus("");
            }}
          />
          <div className="flex flex-wrap gap-1">
            <Button
              variant="outline"
              disabled={!query.trim() || searching}
              onClick={() => void search("crossref")}
            >
              <T>Crossref</T>
            </Button>
            <Button
              variant="outline"
              disabled={!query.trim() || searching}
              onClick={() => void search("pmc")}
            >
              <T>Europe PMC</T>
            </Button>
            {searching && (
              <Button variant="ghost" onClick={() => controller.current?.abort()}>
                <T>Cancel</T>
              </Button>
            )}
          </div>
          {status && (
            <p role="status" className={hint}>
              {status}
            </p>
          )}
          <div className={list}>
            {results.map((r) => (
              <div key={r.title} className="space-y-2 border-t pt-2 text-xs">
                {r.url ? (
                  <a
                    href={r.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium underline"
                  >
                    {r.title}
                  </a>
                ) : (
                  <strong>{r.title}</strong>
                )}
                {r.text ? (
                  <>
                    <details>
                      <summary className="cursor-pointer">
                        <T>Abstract</T>
                      </summary>
                      {r.text}
                    </details>
                    <Button
                      variant="outline"
                      onClick={() => save({ title: r.title, text: r.text, record: r.record })}
                    >
                      <T>Save abstract</T>
                    </Button>
                  </>
                ) : (
                  <>
                    <p className={hint}>
                      <T>Metadata only. Import the PDF to cite evidence.</T>
                    </p>
                    <Button
                      variant="outline"
                      onClick={() => save({ title: r.title, text: "", record: r.record })}
                    >
                      <T>Save reference</T>
                    </Button>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      </details>
      <LocalPapers key={scope} study={study} scope={scope} save={save} />
    </>
  );
}
