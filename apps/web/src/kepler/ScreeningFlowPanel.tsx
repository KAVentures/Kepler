import { useState } from "react";
import { T, useGT } from "gt-react";
import {
  flowDiagram,
  includedRecords,
  type Ballot,
  type ScreeningFlow,
} from "@t3tools/client-runtime/research-room";
import { Button } from "../components/ui/button";
import { newMessageId } from "../lib/utils";
import {
  appendReferences,
  asRis,
  downloadBlob,
  downloadText,
  possibleDuplicates,
} from "./referenceExchange";
import { decisionsCsv, flowCsv, type Paper, type Screening } from "./screeningData";
import type { Shelf } from "./studyData";
import { maxFileBytes } from "./studyFiles";

const svgFile = (svg: string) => new Blob([svg], { type: "image/svg+xml" });
/** Word shows a PNG everywhere, while some older versions cannot open an SVG. */
async function pngFile(svg: string) {
  const image = new Image();
  image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth * 3;
  canvas.height = image.naturalHeight * 3;
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
}

export function ScreeningFlowPanel({
  plan,
  flow,
  papers,
  ballots,
  shelf,
  saveShelf,
}: {
  plan: Screening;
  flow: ScreeningFlow<Paper>;
  papers: readonly Paper[];
  ballots: readonly Ballot[];
  shelf: Shelf;
  saveShelf: (next: Shelf) => void;
}) {
  const gt = useGT();
  const [message, setMessage] = useState("");
  const { counts } = flow;
  const included = includedRecords(flow).map(({ record }) => record);
  const known = possibleDuplicates(shelf, included);
  const fresh = included.filter((_, i) => !known[i]);
  const boxes = [
    [gt`Records identified`, counts.identified],
    [gt`Duplicate records removed`, counts.duplicates],
    [gt`Records screened`, counts.screened],
    [gt`Records excluded`, counts.excluded],
    [gt`Reports sought for retrieval`, counts.sought],
    [gt`Reports not retrieved`, counts.missing],
    [gt`Reports assessed for eligibility`, counts.assessed],
    ...counts.reasons.map(
      ({ reason, total }) => [gt`Reports excluded: ${{ reason }}`, total] as const,
    ),
    [gt`Reports included`, counts.included],
  ] as const;
  const n = (label: string, count: number) => `${label} (n = ${count})`;
  const diagram = flowDiagram(
    [
      {
        title: gt`Identification`,
        steps: [
          {
            main: [
              n(boxes[0][0], counts.identified),
              ...plan.searches.map((search) =>
                n(search.source, papers.filter((paper) => paper.search === search.id).length),
              ),
            ],
            side: [n(boxes[1][0], counts.duplicates)],
          },
        ],
      },
      {
        title: gt`Screening`,
        steps: [
          { main: [n(boxes[2][0], counts.screened)], side: [n(boxes[3][0], counts.excluded)] },
          { main: [n(boxes[4][0], counts.sought)], side: [n(boxes[5][0], counts.missing)] },
          {
            main: [n(boxes[6][0], counts.assessed)],
            side: [
              n(
                gt`Reports excluded`,
                counts.reasons.reduce((sum, { total }) => sum + total, 0),
              ),
              ...counts.reasons.map(({ reason, total }) => n(reason, total)),
            ],
          },
        ],
      },
      { title: gt`Included`, steps: [{ main: [n(gt`Reports included`, counts.included)] }] },
    ],
    flow.complete ? "" : gt`DRAFT · Screening is not finished, so these numbers will still change.`,
  );
  async function downloadPng() {
    const png = await pngFile(diagram).catch(() => null);
    if (png) downloadBlob("Kepler-prisma-flow.png", png);
    else setMessage(gt`Could not make the picture. Download the SVG instead.`);
  }
  function addToSources() {
    const next = appendReferences(shelf, fresh, newMessageId);
    if (new TextEncoder().encode(JSON.stringify(next, null, 2) + "\n").length > maxFileBytes) {
      setMessage(
        gt`The selection would exceed the 1 MB study library limit. Choose fewer references. Nothing was added.`,
      );
      return;
    }
    saveShelf(next);
    setMessage(gt`Added to Sources.`);
  }
  return (
    <div className="space-y-4">
      <p role="status" className="rounded-lg bg-muted p-3">
        {flow.complete
          ? gt`Every record has a final decision. These are the numbers for a PRISMA 2020 flow diagram.`
          : gt`Screening is not finished, so these numbers will still change.`}
      </p>
      {!flow.complete && counts.screened > 0 && (
        <p className="text-xs text-muted-foreground">
          <T>Waiting for decisions</T> · {flow.waiting.title + flow.waiting.full} ·{" "}
          <T>Disagreements</T> · {flow.conflicts.title + flow.conflicts.full}
        </p>
      )}
      {papers.length > 0 && (
        <figure className="space-y-2">
          <img
            className="w-full max-w-2xl rounded-lg border"
            alt={gt`PRISMA flow diagram. The table below has the same numbers.`}
            src={"data:image/svg+xml;charset=utf-8," + encodeURIComponent(diagram)}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void downloadPng()}>
              <T>Download the diagram (PNG)</T>
            </Button>
            <Button
              variant="outline"
              onClick={() => downloadBlob("Kepler-prisma-flow.svg", svgFile(diagram))}
            >
              <T>Download the diagram (SVG)</T>
            </Button>
          </div>
        </figure>
      )}
      <table className="w-full text-sm">
        <tbody>
          {boxes.map(([label, value]) => (
            <tr key={label} className="border-t">
              <th scope="row" className="py-1.5 pr-3 text-left font-normal break-words">
                {label}
              </th>
              <td className="py-1.5 text-right font-medium tabular-nums">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-muted-foreground">
        <T>
          Kepler counts reports. If several reports describe one study, count the studies yourself.
          Add records found in other ways, such as reference lists, as their own search.
        </T>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={!fresh.length} onClick={addToSources}>
          <T>Add included papers to Sources</T> · {fresh.length}
        </Button>
        <Button
          variant="outline"
          disabled={!papers.length}
          onClick={() => downloadText("Kepler-prisma-flow.csv", flowCsv(plan, flow, papers))}
        >
          <T>Download the counts</T>
        </Button>
        <Button
          variant="outline"
          disabled={!papers.length}
          onClick={() =>
            downloadText(
              "Kepler-screening-decisions.csv",
              decisionsCsv(plan, flow, papers, ballots),
            )
          }
        >
          <T>Download every decision</T>
        </Button>
        <Button
          variant="outline"
          disabled={!included.length}
          onClick={() => downloadText("Kepler-included.ris", asRis(included))}
        >
          <T>Export included as RIS</T>
        </Button>
      </div>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
