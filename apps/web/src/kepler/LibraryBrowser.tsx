import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
} from "lucide-react";
import { indexSources, searchSources } from "@t3tools/client-runtime/research-room";
import { useState } from "react";
import { T, useGT } from "gt-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import type { Shelf } from "./studyData";

const subtle = "text-xs leading-relaxed text-muted-foreground";
const pageSize = 20;
type Filter = "all" | "text" | "metadata" | "selected";

export function LibraryBrowser({
  visible,
  shelf,
  change,
  included,
  setIncluded,
}: {
  visible: boolean;
  shelf: Shelf;
  change: (next: Shelf) => void;
  included: string[];
  setIncluded: (ids: string[]) => void;
}) {
  const gt = useGT();
  const [query, setQuery] = useState("");
  const [quote, setQuote] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(0);
  if (!visible) return null;
  const sources = shelf.items;
  const index = indexSources(sources);
  const selected = new Set(included);
  const selectedCount = sources.filter((s) => s.text && selected.has(s.id)).length;
  const results = searchSources(index, query, quote).filter(({ source: s }) => {
    if (filter === "selected") return s.text && selected.has(s.id);
    if (filter === "metadata") return !s.text;
    if (filter === "text") return Boolean(s.text);
    return true;
  });
  const last = Math.max(0, Math.ceil(results.length / pageSize) - 1);
  const current = Math.min(page, last);
  const start = current * pageSize;
  const pageRows = results.slice(start, start + pageSize);
  const hiddenCount =
    selectedCount - pageRows.filter(({ source: s }) => s.text && selected.has(s.id)).length;
  function show(next: Filter) {
    setFilter(next);
    setQuery("");
    setQuote("");
    setPage(0);
  }
  return (
    <section className="min-w-0 space-y-3 border-b pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>
          <T>Saved sources</T> · {sources.length}
        </strong>
        {(selectedCount > 0 || filter === "selected") && (
          <Button
            aria-pressed={filter === "selected"}
            variant={filter === "selected" ? "secondary" : "outline"}
            size="sm"
            onClick={() => show(filter === "selected" ? "all" : "selected")}
          >
            <T>Review selected</T> · {selectedCount}
          </Button>
        )}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Input
          type="search"
          aria-label={gt`Search saved sources`}
          placeholder={gt`Title, author, DOI, text or [S1]`}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(0);
          }}
        />
        <Input
          type="search"
          aria-label={gt`Find exact quote`}
          placeholder={gt`Find exact quote`}
          value={quote}
          onChange={(e) => {
            setQuote(e.target.value);
            setPage(0);
          }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {(
          [
            ["all", gt`All sources`],
            ["text", gt`With text`],
            ["metadata", gt`Reference only`],
          ] as const
        ).map(([id, name]) => (
          <Button
            key={id}
            size="sm"
            variant={filter === id ? "secondary" : "ghost"}
            aria-pressed={filter === id}
            onClick={() => {
              setFilter(id);
              setPage(0);
            }}
          >
            {name}
          </Button>
        ))}
        {(query || quote || filter !== "all") && (
          <Button size="sm" variant="outline" onClick={() => show("all")}>
            <T>Clear filters</T>
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span role="status" className={subtle}>
          {results.length ? (
            <>
              {start + 1}–{start + pageRows.length} / {results.length}
            </>
          ) : quote ? (
            gt`No exact match`
          ) : (
            gt`No matching sources`
          )}
        </span>
        {last > 0 && (
          <div className="flex gap-1">
            {(
              [
                [gt`First page`, ChevronsLeftIcon, 0, !current],
                [gt`Previous sources`, ChevronLeftIcon, current - 1, !current],
                [gt`Next sources`, ChevronRightIcon, current + 1, current === last],
                [gt`Last page`, ChevronsRightIcon, last, current === last],
              ] as const
            ).map(([name, Icon, target, disabled]) => (
              <Button
                key={name}
                size="icon-sm"
                variant="outline"
                aria-label={name}
                disabled={disabled}
                onClick={() => setPage(target)}
              >
                <Icon aria-hidden />
              </Button>
            ))}
          </div>
        )}
      </div>
      {hiddenCount > 0 && (
        <p className={subtle}>
          <T>Still selected for chat outside this view</T> · {hiddenCount}
        </p>
      )}
      <div
        key={JSON.stringify([query, quote, filter, current])}
        className="max-h-96 space-y-2 overflow-auto"
      >
        {pageRows.map(({ source: s, label, authors }) => {
          const match = quote ? s.text.indexOf(quote) : -1;
          return (
            <div key={s.id} className="border-t pt-2">
              <label className="flex items-center gap-2 wrap-anywhere">
                <input
                  type="checkbox"
                  disabled={!s.text}
                  checked={selected.has(s.id)}
                  onChange={(e) =>
                    setIncluded(
                      e.target.checked ? [...included, s.id] : included.filter((id) => id !== s.id),
                    )
                  }
                />
                <span>
                  <span className="mr-1 text-muted-foreground">{label}</span> {s.title}
                </span>
              </label>
              {authors.length > 0 && (
                <p className="truncate text-xs text-muted-foreground">
                  {authors.slice(0, 3).join(", ")}
                  {authors.length > 3 ? " …" : ""}
                </p>
              )}
              {quote && <div className={subtle}>{gt`Exact match`}</div>}
              <details open={match >= 0}>
                <summary className="cursor-pointer text-xs">
                  {s.text ? gt`Inspect excerpt` : gt`Reference only`}
                </summary>
                {s.record && (
                  <p className="my-1 break-words text-xs text-muted-foreground">
                    {[
                      authors.join(", "),
                      s.record.journal,
                      s.record.date,
                      s.record.doi || s.record.identifier,
                      s.record.version,
                    ]
                      .filter((value) => typeof value === "string" && value)
                      .join(" · ")}
                  </p>
                )}
                <p className="whitespace-pre-wrap break-words">
                  {match < 0 ? (
                    s.text
                  ) : (
                    <>
                      {s.text.slice(0, match)}
                      <mark>{quote}</mark>
                      {s.text.slice(match + quote.length)}
                    </>
                  )}
                </p>
                <Button
                  variant="ghost"
                  onClick={() => {
                    if (
                      window.confirm(
                        gt`Remove this source? Sent chats and your manuscript keep their copies.`,
                      )
                    ) {
                      change({ ...shelf, items: sources.filter((x) => x.id !== s.id) });
                      setIncluded(included.filter((id) => id !== s.id));
                    }
                  }}
                >
                  <T>Remove</T>
                </Button>
              </details>
            </div>
          );
        })}
      </div>
    </section>
  );
}
