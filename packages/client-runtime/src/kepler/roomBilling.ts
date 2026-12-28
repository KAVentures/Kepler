import type { ServerProvider } from "@t3tools/contracts/server";
import { planUsageWindows, remainingPercent, windowLimitsModel } from "@t3tools/shared/usageLimits";

type Account = Pick<ServerProvider, "auth" | "driver" | "usageLimits">;
export type Billing = "plan" | "perUse" | "endpoint" | "unknown";

const perUse = new Set([
  "apiKey",
  "gemini-api-key",
  "agent-platform",
  "bedrock",
  "amazonBedrock",
  "cloudProvider",
]);

// Only claims a plan where the provider reports one. A wrong "included" could cost someone money.
export function roomBilling({ auth, driver }: Account): Billing {
  if (auth.endpoint || auth.endpointUnknown || auth.type === "customEndpoint") return "endpoint";
  if (auth.type && perUse.has(auth.type)) return "perUse";
  if (auth.status !== "authenticated" || !auth.type) return "unknown";
  return driver === "codex"
    ? auth.type === "chatgpt"
      ? "plan"
      : "unknown"
    : driver === "claudeAgent" || (driver === "antigravity" && auth.type === "oauth-personal")
      ? "plan"
      : "unknown";
}

/** The plan allowance that runs out first for this model. */
export function tightestWindow({ driver, usageLimits }: Account, model: string) {
  const [first] = planUsageWindows(driver, usageLimits?.windows ?? [])
    .filter(
      (window) =>
        windowLimitsModel(window, model) &&
        (window.modelIds === undefined || window.modelIds.includes(model)),
    )
    .sort((a, b) => b.usedPercent - a.usedPercent);
  return first ? { label: first.label, remaining: remainingPercent(first) } : null;
}
