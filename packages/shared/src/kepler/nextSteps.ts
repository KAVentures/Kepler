export const nextModes = ["chat", "compare", "discuss", "review", "synthesize"] as const;
export type NextMode = (typeof nextModes)[number];

/** What an AI in a chat is told, so the app can offer its next steps as buttons. */
export const NEXT_STEP_INSTRUCTIONS = `When your final answer calls for a next step, end it with a block the app shows as buttons: \`\`\`json next, holding one to three of [{"label": "up to six words", "message": "what the user would send", "mode": "chat"}], specific to this answer and in the user's language. "mode": "chat" (you alone), "compare" (several AIs side by side), "discuss" (they debate a disputed point), "review" (other AIs look for problems) or "synthesize" (their answers become one, for broad questions). No block after small talk, a question to the user, or work for another agent. Never mention it.`;
