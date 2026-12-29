import { figuresIn, type ManuscriptChange } from "@t3tools/client-runtime/research-room";
import { useGT } from "gt-react";

/** Why a suggestion is not on the pages. */
export type Lost = "text" | "picture" | "failed" | "gone";

export function useLostReason() {
  const gt = useGT();
  return (why: Lost, { after }: ManuscriptChange) =>
    why === "picture"
      ? gt`Kepler could not open this picture: ${{ path: figuresIn(after)[0]?.path ?? "" }}. Ask the AI to save it as a PNG or JPEG file in your project folder, then try again.`
      : why === "gone"
        ? gt`This suggestion is no longer open in your manuscript. It was settled there.`
        : why === "failed"
          ? gt`This could not be saved in your manuscript. Nothing was changed.`
          : gt`Kepler cannot tell where in your manuscript this belongs. Ask again to get a change for the text as it is now.`;
}
