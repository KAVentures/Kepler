import { T, useGT } from "gt-react";
import { Button } from "../components/ui/button";
import { cn } from "../lib/utils";
import { changedPassages, type TextPiece } from "./textChanges";

/** Every change in its paragraph. Click one to use it or leave it out. */
export function ChangeChoices({
  pieces,
  leftOut,
  setLeftOut,
  disabled = false,
}: {
  pieces: readonly TextPiece[];
  leftOut: ReadonlySet<number>;
  setLeftOut: (next: ReadonlySet<number>) => void;
  disabled?: boolean;
}) {
  const gt = useGT();
  const all = pieces.flatMap((piece) => (piece.change === undefined ? [] : [piece.change]));
  const toggle = (change: number) => {
    const next = new Set(leftOut);
    if (!next.delete(change)) next.add(change);
    setLeftOut(next);
  };
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span role="status">
          {gt`Using ${{ used: all.length - leftOut.size }} of ${{ all: all.length }} changes`}
        </span>
        <span className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={leftOut.size === 0}
            onClick={() => setLeftOut(new Set())}
          >
            <T>Use all</T>
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={leftOut.size === all.length}
            onClick={() => setLeftOut(new Set(all))}
          >
            <T>Use none</T>
          </Button>
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        <T>Click a change to use it or leave it out. Crossed-out words will not be in the text.</T>
      </p>
      <div
        role="group"
        aria-label={gt`Changes to decide`}
        className="max-h-96 space-y-3 overflow-auto rounded-lg border p-3"
      >
        {changedPassages(pieces).map((passage) => {
          const first = passage.pieces.find((piece) => piece.change !== undefined)!.change;
          return (
            <div key={first}>
              {passage.skipped && <p className="mb-3 text-muted-foreground">…</p>}
              <p className="leading-relaxed whitespace-pre-wrap wrap-anywhere">
                {passage.pieces.map((piece, i) => {
                  const { change } = piece;
                  // The pieces of one comparison never move, so their place identifies them.
                  if (change === undefined)
                    return <span key={"same" + String(i)}>{piece.after}</span>;
                  const used = !leftOut.has(change);
                  const number = change + 1;
                  const [old, fresh] = [piece.before.trim(), piece.after.trim()];
                  return (
                    <button
                      key={change}
                      type="button"
                      aria-pressed={used}
                      aria-label={
                        old && fresh
                          ? gt`Change ${{ number }}: replace “${{ old }}” with “${{ fresh }}”`
                          : fresh
                            ? gt`Change ${{ number }}: add “${{ fresh }}”`
                            : old
                              ? gt`Change ${{ number }}: remove “${{ old }}”`
                              : gt`Change ${{ number }}: spacing`
                      }
                      onClick={() => toggle(change)}
                      className={cn(
                        "inline cursor-pointer rounded border px-0.5 text-start whitespace-pre-wrap",
                        used ? "border-success/50 bg-success/10" : "border-dashed bg-muted",
                      )}
                    >
                      {old && (
                        <del
                          className={
                            used ? "text-muted-foreground line-through" : "font-medium no-underline"
                          }
                        >
                          {piece.before}
                        </del>
                      )}
                      {fresh && (
                        <ins
                          className={cn(
                            old && "ms-0.5",
                            used
                              ? "font-medium no-underline"
                              : "text-muted-foreground line-through",
                          )}
                        >
                          {piece.after}
                        </ins>
                      )}
                      {!old && !fresh && "¶"}
                    </button>
                  );
                })}
              </p>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
