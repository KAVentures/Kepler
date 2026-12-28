import { latexEquations, type Equation } from "@t3tools/client-runtime/research-room";
import { T, useGT } from "gt-react";
import { Suspense, use, useState } from "react";
import { Button } from "../components/ui/button";

const shownAtOnce = 100;

async function draw(body: string) {
  const { default: katex } = await import("katex");
  const { equations, shorthands } = latexEquations(body);
  const macros = {};
  const options = {
    throwOnError: true,
    strict: false,
    trust: false,
    maxExpand: 1000,
    output: "mathml",
    macros,
  } as const;
  for (const shorthand of shorthands)
    try {
      katex.renderToString(shorthand, { ...options, globalGroup: true });
    } catch {
      // The formulas that need this shorthand are listed as not shown.
    }
  const shown: (Equation & { html: string })[] = [];
  const failed: Equation[] = [];
  for (const equation of equations)
    try {
      shown.push({
        ...equation,
        html: katex.renderToString(equation.tex, { ...options, displayMode: equation.display }),
      });
    } catch {
      failed.push(equation);
    }
  return { shown, failed };
}

function Drawn({ result }: { result: ReturnType<typeof draw> }) {
  const gt = useGT();
  const { shown, failed } = use(result);
  if (!shown.length && !failed.length)
    return (
      <p>
        <T>No equations were found.</T>
      </p>
    );
  return (
    <div className="space-y-3">
      {failed.length > 0 && (
        <div role="alert" className="space-y-2">
          <p className="font-medium">
            {gt`Equations Kepler could not show: ${{ count: failed.length }}. Check them for a missing brace. They can still be right if they use a LaTeX package.`}
          </p>
          <ul className="space-y-1">
            {failed.slice(0, shownAtOnce).map(({ tex, line }) => (
              <li key={tex} className="break-words">
                {gt`Line ${{ number: line }}`} · <code>{tex.slice(0, 300)}</code>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ul className="max-h-96 divide-y overflow-auto">
        {shown.slice(0, shownAtOnce).map(({ tex, line, html }) => (
          <li key={tex} className="flex items-center gap-3 py-2">
            <span className="shrink-0 text-xs text-muted-foreground">
              {gt`Line ${{ number: line }}`}
            </span>
            {/* KaTeX escapes its input, and trust is off, so a formula cannot add links or HTML. */}
            <span className="min-w-0 overflow-x-auto" dangerouslySetInnerHTML={{ __html: html }} />
          </li>
        ))}
      </ul>
      {shown.length > shownAtOnce && (
        <p className="text-xs text-muted-foreground">
          {gt`Showing the first ${{ count: shownAtOnce }}.`}
        </p>
      )}
    </div>
  );
}

export function LatexEquations({ body }: { body: string }) {
  const [drawn, setDrawn] = useState<{ body: string; result: ReturnType<typeof draw> }>();
  return (
    <details className="min-w-0 space-y-3 rounded-xl border p-3 text-sm">
      <summary className="cursor-pointer font-medium">
        <T>Equations</T>
      </summary>
      <Button
        variant="outline"
        disabled={drawn?.body === body}
        onClick={() => setDrawn({ body, result: draw(body) })}
      >
        {drawn ? <T>Show again</T> : <T>Show equations</T>}
      </Button>
      {drawn && (
        <Suspense
          fallback={
            <p role="status">
              <T>Drawing equations…</T>
            </p>
          }
        >
          <Drawn result={drawn.result} />
        </Suspense>
      )}
    </details>
  );
}
