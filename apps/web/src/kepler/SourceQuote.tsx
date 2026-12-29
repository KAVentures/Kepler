import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import { Button } from "../components/ui/button";
import { openPassage } from "./chatMaterial";
import { type Place, placed } from "./savedPlaces";

/** The words of a source a sentence rests on, and the way to the page they stand on. */
export function SourceQuote({
  threadRef,
  source,
  quote,
  place,
}: {
  threadRef: ScopedThreadRef;
  source: string;
  quote: string;
  place: Place | undefined;
}) {
  const gt = useGT();
  const where = !place
    ? gt`Kepler did not find this quote in your saved sources. Check it yourself.`
    : place.source && !placed(place, source)
      ? gt`These words are in ${{ other: place.source }}, not in ${{ source }}.`
      : place.paper
        ? gt`Word for word in ${{ title: place.paper.title }}, page ${{ page: place.page }}.`
        : gt`Word for word in your saved source.`;
  return (
    <blockquote className="border-s-2 ps-2 text-muted-foreground">
      {quote}
      <span className="block text-xs">{where}</span>
      {place && (
        <Button
          size="xs"
          variant="outline"
          className="mt-1"
          onClick={() => openPassage(threadRef, { place, quote })}
        >
          {place.page ? gt`Open page ${{ page: place.page }}` : <T>Show in source</T>}
        </Button>
      )}
    </blockquote>
  );
}
