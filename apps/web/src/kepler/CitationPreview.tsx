import {
  type CitedWork,
  formatCitations,
  type OwnCitations,
} from "@t3tools/client-runtime/research-room";
import { T, useGT } from "gt-react";
import { workOf } from "./manuscriptFile";
import type { StudioSource } from "./manuscriptWorkflow";

/** A suggested citation style on a source of the researcher, before the manuscript changes. */
export function CitationPreview({
  style,
  sources,
}: {
  style: OwnCitations;
  sources: readonly StudioSource[];
}) {
  const gt = useGT();
  const example: CitedWork = {
    title: gt`Title of the paper`,
    authors: ["Smith, Jane A.", "Lee, Kim"],
    date: "2020",
    journal: gt`Name of the journal`,
    volume: "29",
    issue: "2",
    pages: "101-110",
  };
  const source = sources.find(({ record }) => record?.authors.length);
  const works = new Map([["S1", source ? workOf(source) : example]]);
  const { groups, references } = formatCitations(style, [["S1"]], works);
  return (
    <dl className="space-y-1 rounded-md bg-background p-2">
      <dt className="text-xs text-muted-foreground">
        <T>In the text</T>
      </dt>
      <dd>{groups[0]!.raised ? <sup>{groups[0]!.text}</sup> : groups[0]!.text}</dd>
      <dt className="text-xs text-muted-foreground">
        <T>In the reference list</T>
      </dt>
      <dd className="wrap-anywhere">
        {references[0]!.text.map(({ text, italic, bold }, i) => {
          const words = bold ? <strong>{text}</strong> : text;
          // oxlint-disable-next-line react/no-array-index-key -- the parts of one reference never move
          return <span key={i}>{italic ? <em>{words}</em> : words}</span>;
        })}
      </dd>
    </dl>
  );
}
