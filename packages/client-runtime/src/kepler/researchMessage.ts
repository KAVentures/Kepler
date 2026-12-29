import {
  type AskedModel,
  askTogether,
  fewestModels,
  splitAskTogether,
  type TogetherMode,
} from "./askTogether.ts";
import { withManuscript, withoutManuscript } from "./manuscriptChanges.ts";
import { withoutStyleGuide, withStyleGuide } from "./ownCitations.ts";
import { evidenceAtSend } from "./researchEvidence.ts";
import { questionAtSend, roomPrompt, type RoomExcerpt } from "./researchRoom.ts";

/** A chat message with the material the researcher put beside it. */
export function researchMessage(
  text: string,
  {
    sources,
    manuscript,
    models,
    mode,
  }: {
    readonly sources: readonly RoomExcerpt[];
    /** Where the draft of the open manuscript is. */
    readonly manuscript: string | null;
    readonly models: readonly AskedModel[];
    /** Absent for an ordinary message to the AI of this chat. */
    readonly mode?: TogetherMode | undefined;
  },
) {
  // Commands such as /compact are not questions.
  if (/^\/\w+(\s|$)/u.test(text)) return text;
  const question = splitResearchMessage(text).question;
  const evidence = sources.length ? roomPrompt("ask", question, sources, []) : question;
  const guided = withoutStyleGuide(text) === text ? evidence : withStyleGuide(evidence);
  const message = manuscript === null ? guided : withManuscript(guided, manuscript);
  return mode && models.length >= fewestModels(mode) ? askTogether(message, models, mode) : message;
}

/** Takes a sent message apart again, so the chat shows only what the researcher wrote. */
export function splitResearchMessage(text: string): {
  readonly question: string;
  readonly models: ReadonlyArray<AskedModel>;
  readonly sources: ReadonlyArray<RoomExcerpt>;
  readonly mode?: TogetherMode | undefined;
} {
  const { question, models, mode } = splitAskTogether(text);
  const sent = withoutStyleGuide(withoutManuscript(question));
  const sources = evidenceAtSend(sent);
  return { question: sources.length ? questionAtSend(sent) : sent, models, sources, mode };
}
