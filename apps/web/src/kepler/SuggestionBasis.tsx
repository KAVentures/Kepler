import {
  hasSentence,
  type ProposedSource,
  type SourceQuote as Quoted,
} from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import { useEffect, useState } from "react";
import { numbered, type Place, savedPlaces } from "./savedPlaces";
import { SourceQuote } from "./SourceQuote";
import { papersFile } from "./studyData";
import { useStudyFile } from "./studyFiles";

export type Basis = {
  study: EnvironmentProject;
  threadRef: ScopedThreadRef;
  quotes: readonly Quoted[];
  /** The papers the same reply added, which it cites as new1 and so on. */
  papers: readonly ProposedSource[];
};

/** The passages of the sources a suggested change rests on, to read before keeping it. */
export function SuggestionBasis({
  study,
  threadRef,
  quotes,
  papers,
  text,
}: Basis & {
  /** The paragraphs as they read with the change. */
  text: string;
}) {
  const gt = useGT();
  const { items } = useStudyFile(study, papersFile).value;
  const rows = quotes.filter(({ sentence }) => hasSentence(text, sentence));
  const wanted = JSON.stringify({
    saved: items.map(({ id }) => id),
    asked: rows.map(({ quote, source }) => ({
      quote,
      source,
      paper: papers.find(
        ({ id }) => id !== "" && id === source.replaceAll(/[[\]]/gu, "").toLowerCase(),
      ),
    })),
  });
  const [found, setFound] = useState<{
    wanted: string;
    places: { id: string; place: Place | undefined }[];
  }>();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the saved papers of the study, again when one is added
  useEffect(() => {
    let current = true;
    const { asked } = JSON.parse(wanted) as {
      asked: { quote: string; source: string; paper?: ProposedSource }[];
    };
    if (asked.length)
      void savedPlaces(study).then((places) => {
        if (current && places)
          setFound({
            wanted,
            places: asked.map(({ quote, source, paper }) => {
              const id = places.numberOf(source, paper);
              return { id, place: places.find(quote, id) };
            }),
          });
      });
    return () => {
      current = false;
    };
  }, [study, wanted]);
  if (!rows.length) return null;
  const places = found?.wanted === wanted ? found.places : null;
  return (
    <ul
      aria-label={gt`What this rests on`}
      className="max-h-48 basis-full space-y-2 overflow-y-auto"
    >
      {rows.map(({ sentence, source, quote }, i) => (
        <li key={sentence + source}>
          <p className="text-xs">
            {numbered(places?.[i]?.id ?? source) && (places?.[i]?.id ?? source) + " · "}
            {sentence.replaceAll(/\s*\[(?:S|new-?)\d[^\]]*\]/giu, "")}
          </p>
          {!quote ? (
            <p className="text-xs text-muted-foreground">
              <T>The AI could not read this source. Check it yourself.</T>
            </p>
          ) : places ? (
            <SourceQuote
              threadRef={threadRef}
              source={places[i]!.id}
              quote={quote}
              place={places[i]!.place}
            />
          ) : (
            <p role="status" className="text-xs text-muted-foreground">
              <T>Looking for each quote in your saved sources…</T>
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
