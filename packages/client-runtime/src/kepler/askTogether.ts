import {
  collectComposerModelMentions,
  formatComposerModelMention,
} from "../composerModelMentions.ts";

export interface AskedModel {
  readonly instanceId: string;
  readonly model: string;
}

const HEADING = "Ask these AIs separately and give me one combined answer: ";

// The app hides everything from HEADING on, so sent messages are recognized by these exact words.
const STEPS = `
- Start one subagent for each AI listed, all at once, and no others.
- Give every one of them my message above word for word. They cannot see this chat. If my message depends on something earlier or on an attached file, add that below it under "Background", without your own opinion.
- Tell them to answer only, and not to change any files.
- Do not answer until all of them have finished. If one could not answer, say so.
- Then write one combined answer, in the language of my message: the short answer first, then what they agree on, then where they differ and which AI said what, then anything only one of them raised.
- Agreement is not proof, so say how sure they were. Keep their citations exactly as given and add none of your own.`;

/** The question as one AI gets it when it has to ask the others first and combine what they say. */
export function askTogether(question: string, models: ReadonlyArray<AskedModel>): string {
  const names = models.map(({ instanceId, model }) =>
    formatComposerModelMention(instanceId, model),
  );
  return `${splitAskTogether(question).question}\n\n${HEADING}${names.join(", ")}${STEPS}`;
}

/** Takes a sent message apart again, so the chat shows the question and who was asked. */
export function splitAskTogether(text: string): {
  readonly question: string;
  readonly models: ReadonlyArray<AskedModel>;
} {
  const start = text.endsWith(STEPS) ? text.lastIndexOf(`\n\n${HEADING}`) : -1;
  if (start < 0) return { question: text, models: [] };
  return {
    question: text.slice(0, start),
    models: collectComposerModelMentions(text.slice(start, -STEPS.length)),
  };
}
