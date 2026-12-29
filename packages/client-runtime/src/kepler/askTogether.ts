import {
  collectComposerModelMentions,
  formatComposerModelMention,
} from "../composerModelMentions.ts";

export interface AskedModel {
  readonly instanceId: string;
  readonly model: string;
  /** How hard this one should think. Absent for its usual effort. */
  readonly effort?: { readonly id: string; readonly value: string } | undefined;
}

export type TogetherMode = "compare" | "discuss" | "review" | "synthesize";
/** How many AIs a way of working together needs besides the one writing in the chat. */
export const fewestModels = (mode: TogetherMode) => (mode === "review" ? 1 : 2);

const HEADING = "Ask these AIs separately and give me one combined answer: ";

const EFFORT = "\n- Start each AI with exactly the options written after it.";
// Not every AI gets the app's own instructions, so the format is said here too.
const NEXT = `\n- If your answer calls for a next step, end with one block that opens with \`\`\`json next and lists one to three of them: [{"label": "", "message": "", "mode": "chat, compare, discuss, review or synthesize"}].`;
const effortText = ({ effort }: AskedModel) =>
  effort ? ` with options {"${effort.id}":"${effort.value}"}` : "";
const effortIn = (after: string): AskedModel["effort"] => {
  const [, id, value] = /^ with options \{"([^"]+)":"([^"]+)"\}/u.exec(after) ?? [];
  return id && value ? { id, value } : undefined;
};

const START = `
- Start one subagent for each AI listed, all at once, and no others.
- Tell them to answer only, and not to change any files.
- Do not answer until all of them have finished. If one could not answer, say so.`;
const QUESTION = `
- Give every one of them my message above word for word. They cannot see this chat. If my message depends on something earlier or on an attached file, add that below it under "Background", without your own opinion.`;
const CLOSE = `
- Agreement is not proof, so say how sure they were. Keep their citations exactly as given and add none of your own.`;

// The app hides everything from HEADING on, so sent messages are recognized by these exact words.
const STEPS: Record<TogetherMode, string> = {
  synthesize: `
- Start one subagent for each AI listed, all at once, and no others.
- Give every one of them my message above word for word. They cannot see this chat. If my message depends on something earlier or on an attached file, add that below it under "Background", without your own opinion.
- Tell them to answer only, and not to change any files.
- Do not answer until all of them have finished. If one could not answer, say so.
- Then write one combined answer, in the language of my message: the short answer first, then what they agree on, then where they differ and which AI said what, then anything only one of them raised.
- Agreement is not proof, so say how sure they were. Keep their citations exactly as given and add none of your own.`,
  compare: `${START}${QUESTION}
- Then show each answer on its own under the name of its AI, shortened only where it repeats itself. End with a short list of what they agree on and where they differ. Do not pick a winner or add your own answer.${CLOSE}`,
  discuss: `${START}${QUESTION}
- Then hold one more round: give each AI the answers of the others, without saying which is right, and ask what it now thinks, what it still disputes and why.
- Then write up the discussion in the language of my message: where it ended, who changed their mind and why, and what is still disputed.${CLOSE}`,
  review: `${START}
- They cannot see this chat. Give every one of them the work to review: what my message above names, or else my manuscript when it is open beside this chat, or else your latest answer here. Add my message word for word and no opinion of your own.
- Ask them for problems only: claims without support, errors, missing alternatives and unclear passages, each with the exact words it is about.
- Then list the problems in the language of my message, the most serious first, and say which AI raised each one and which of them disagree.${CLOSE}`,
};
export const togetherModes = ["compare", "discuss", "review", "synthesize"] as const;

/** The question as one AI gets it when it has to ask the others first. */
export function askTogether(
  question: string,
  models: ReadonlyArray<AskedModel>,
  mode: TogetherMode = "synthesize",
): string {
  const names = models.map(
    (asked) => formatComposerModelMention(asked.instanceId, asked.model) + effortText(asked),
  );
  const effort = models.some((asked) => asked.effort) ? EFFORT : "";
  return `${splitAskTogether(question).question}\n\n${HEADING}${names.join(", ")}${effort}${NEXT}${STEPS[mode]}`;
}

/** Takes a sent message apart again, so the chat shows the question and who was asked. */
export function splitAskTogether(text: string): {
  readonly question: string;
  readonly models: ReadonlyArray<AskedModel>;
  readonly mode?: TogetherMode;
} {
  const mode = togetherModes.find((candidate) => text.endsWith(STEPS[candidate]));
  const start = mode ? text.lastIndexOf(`\n\n${HEADING}`) : -1;
  if (!mode || start < 0) return { question: text, models: [] };
  const asked = text.slice(start, -STEPS[mode].length);
  return {
    question: text.slice(0, start),
    models: collectComposerModelMentions(asked).map(({ instanceId, model, end }) => {
      const effort = effortIn(asked.slice(end));
      return { instanceId, model, ...(effort && { effort }) };
    }),
    mode,
  };
}
