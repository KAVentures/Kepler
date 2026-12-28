import { abstractNumbers } from "@t3tools/client-runtime/research-room";
import { T } from "gt-react";
import { locate } from "./findings";

/** Shown only when the abstract states a number that the rest of the manuscript does not. */
export function AbstractCheck({ body, show }: { body: string; show: (quote: string) => void }) {
  const missing = abstractNumbers(body);
  if (!missing?.length) return null;
  return (
    <details className="min-w-0 space-y-3 rounded-xl border p-3">
      <summary className="cursor-pointer font-medium">
        <T>Numbers only in your abstract</T> · {missing.length}
      </summary>
      <p className="text-xs leading-relaxed text-muted-foreground">
        <T>
          The rest of your manuscript does not state these numbers, also not after rounding. Check
          whether one of them is out of date. A number can also appear only in a figure.
        </T>
      </p>
      <ul className="max-h-60 list-disc space-y-1 overflow-auto pl-5 text-sm">
        {missing.map((item, i) => (
          // oxlint-disable-next-line react/no-array-index-key -- The same number can occur twice in one sentence.
          <li key={i}>
            <button
              type="button"
              className="text-left hover:underline"
              onClick={() =>
                // A LaTeX sentence can differ from its source, but its number does not.
                show(locate(body, item.sentence) ? item.sentence : item.text.replace(/\s*%$/u, ""))
              }
            >
              <strong>{item.text}</strong> · {item.sentence}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
