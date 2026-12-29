import type { TogetherMode } from "./askTogether.ts";
import { fewestModels } from "./askTogether.ts";
import type { Billing } from "./roomBilling.ts";

export interface ModelChoice {
  readonly instanceId: string;
  readonly model: string;
  /** Who made the model. */
  readonly company: string;
  /** The model its account starts with. */
  readonly usual: boolean;
  readonly billing: Billing;
  /** Percent left of its plan. Null when that is not known. */
  readonly remaining: number | null;
}

// Two rounds or a list of problems get long with many AIs. A question to answer gains from a third view.
const wanted: Record<TogetherMode, number> = { compare: 3, synthesize: 3, discuss: 2, review: 2 };
const price: Record<Billing, number> = { plan: 0, unknown: 1, endpoint: 2, perUse: 3 };

/**
 * The AIs for a way of working: from different companies, because they make different mistakes,
 * and first the ones that cost nothing extra. Empty when too few are connected.
 */
export function suggestModels<C extends ModelChoice>(
  mode: TogetherMode,
  choices: readonly C[],
  writer: { readonly instanceId: string; readonly model: string },
): C[] {
  const own = (choice: C) =>
    choice.instanceId === writer.instanceId && choice.model === writer.model;
  const company = choices.find(own)?.company;
  const rank = (choice: C) =>
    price[choice.billing] * 100 +
    (choice.remaining !== null && choice.remaining < 10 ? 50 : 0) +
    // A model finds fewer problems in work of its own kind.
    (mode === "review" ? (choice.company === company ? 25 : 0) : own(choice) ? -1 : 0) +
    (choice.usual ? 0 : 10);
  const ranked = choices
    .filter((choice) => mode !== "review" || !own(choice))
    .map((choice, at) => ({ choice, at }))
    .sort((a, b) => rank(a.choice) - rank(b.choice) || a.at - b.at)
    .map(({ choice }) => choice);
  const fewest = fewestModels(mode);
  const picked: C[] = [];
  for (const choice of ranked) {
    if (picked.length >= wanted[mode]) break;
    if (picked.some((other) => other.company === choice.company)) continue;
    // Beyond the number that is needed, only what a plan covers.
    if (picked.length >= fewest && choice.billing === "perUse") continue;
    if (picked.length >= fewest && mode === "review" && choice.company === company) continue;
    picked.push(choice);
  }
  for (const choice of ranked) {
    if (picked.length >= fewest) break;
    if (!picked.includes(choice)) picked.push(choice);
  }
  return picked.length >= fewest ? picked : [];
}
