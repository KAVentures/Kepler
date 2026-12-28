import { T } from "gt-react";
import { Button } from "../components/ui/button";
import { exportLatex } from "./latexExport";
import type { Draft } from "./manuscriptWorkflow";
import { downloadText } from "./referenceExchange";
import { fileName } from "./versions";

export function LatexDownload({ draft }: { draft: Draft }) {
  const { tex, bib, bibName } = exportLatex(draft);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() => downloadText((fileName(draft.title) || "Manuscript") + ".tex", tex)}
        >
          <T>Download LaTeX</T>
        </Button>
        {bib && (
          <Button variant="outline" onClick={() => downloadText(bibName, bib)}>
            <T>Download added references</T>
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground break-words">
        <T>
          Your own citation keys are back in the file. Put it in your LaTeX project next to your
          figures and reference files, and add the references file if there is one.
        </T>
      </p>
    </div>
  );
}
