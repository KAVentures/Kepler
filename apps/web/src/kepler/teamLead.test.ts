import type { ServerProvider } from "@t3tools/contracts/server";
import { expect, it } from "vite-plus/test";
import { teamLead } from "./teamLead";

const provider = (instanceId: string, usedPercent = 10) =>
  ({
    instanceId,
    driver: "claudeAgent",
    usageLimits: { windows: [{ id: "five", kind: "session", label: "5 hours", usedPercent }] },
  }) as unknown as ServerProvider;
const pick = (instanceId: string) => ({ instanceId, model: "m" });
const lead = (team: string[], own: string, spent: string[] = [], blocked: string[] = []) =>
  teamLead(
    team.map(pick),
    pick(own) as Parameters<typeof teamLead>[1],
    ["a", "b", "c"].map((id) => provider(id, spent.includes(id) ? 100 : 10)),
    (id) => (blocked.includes(id) ? "no" : null),
  )?.instanceId;

it("lets a ticked AI lead, and one that can still answer", () => {
  expect(lead(["b", "c"], "a")).toBe("b");
  expect(lead(["b", "c"], "c")).toBe("c");
  expect(lead(["b", "c"], "b", ["b"])).toBe("c");
  expect(lead(["b", "c"], "a", [], ["b"])).toBe("c");
  expect(lead([], "a")).toBeUndefined();
});
