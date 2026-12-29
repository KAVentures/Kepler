import { type NextMode, nextModes } from "@t3tools/shared/kepler/nextSteps";

export interface NextStep {
  readonly label: string;
  /** What is sent when the researcher chooses this step. */
  readonly message: string;
  readonly mode: NextMode;
}

const block = /^(`{3,})json next\b[^\n]*\n([\s\S]*?)\n?^\1[^\S\n]*$/mu;
// Also a block that is still being written, down to its first letters.
const hidden =
  /^(`{3,})json (?:next\b|manuscript (?:matches|quotes)\b)[^\n]*(?:\n[\s\S]*?(?:^\1[^\S\n]*$|(?![\s\S]))|(?![\s\S]))/gmu;
const opening = /^`{3,}json(?: [a-z ]{0,18})?(?![\s\S])/mu;

/** The next steps a reply offers. */
export function nextSteps(answer: string): NextStep[] {
  const text = block.exec(answer.replaceAll("\r\n", "\n"))?.[2];
  if (text === undefined) return [];
  try {
    const parsed: unknown = JSON.parse(text);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .flatMap((entry: Record<string, unknown> | null) => {
        const { label, message, mode } = entry ?? {};
        if (typeof label !== "string" || typeof message !== "string") return [];
        if (!label.trim() || !message.trim()) return [];
        return [
          {
            label: label.trim().slice(0, 80),
            message: message.trim(),
            mode: nextModes.find((known) => known === mode) ?? "chat",
          },
        ];
      })
      .slice(0, 3);
  } catch {
    return [];
  }
}

/** A reply as a chat shows it, without the blocks that Kepler shows in another way. */
export function shownReply(answer: string): string {
  if (!answer.includes("```json")) return answer;
  const text = answer.replaceAll("\r\n", "\n");
  const shown = text.replace(hidden, "").replace(opening, "");
  return shown === text ? answer : shown.trim();
}
