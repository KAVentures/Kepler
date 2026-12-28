import { useGT } from "gt-react";
import { roomBilling, tightestWindow, type Billing } from "@t3tools/client-runtime/research-room";
import { getProviderSummary } from "@t3tools/client-runtime/provider-status";
import type { Destination } from "./manuscriptWorkflow";

/** Says who gets a message, how that account is charged and what it may do, before anything is sent. */
export function Recipients({
  team,
}: {
  team: readonly (Pick<Destination, "key" | "label" | "provider" | "modelSelection"> & {
    role?: string;
  })[];
}) {
  const gt = useGT();
  const charge: Record<Billing, string> = {
    plan: gt`Counts toward your plan’s limits.`,
    perUse: gt`Billed separately for each use.`,
    endpoint: gt`Goes to a custom address. Whoever runs it sets the price and can read what you send.`,
    unknown: gt`Kepler cannot tell how this account is charged. Check with the provider.`,
  };
  return (
    <div className="space-y-2">
      <ul className="space-y-2" aria-label={gt`Who receives this`}>
        {team.map(({ key, label, role, provider, modelSelection }) => {
          const billing = roomBilling(provider);
          const { account } = getProviderSummary(provider);
          const window = billing === "plan" ? tightestWindow(provider, modelSelection.model) : null;
          return (
            <li key={key} className="rounded-lg border p-2 text-sm break-words">
              <strong className="font-medium">{label}</strong>
              {role && " · " + role}
              <p className="text-xs text-muted-foreground">
                {[account, provider.auth.endpoint].filter(Boolean).join(" · ")}
                {(account || provider.auth.endpoint) && " · "}
                {charge[billing]}
                {window &&
                  " " +
                    gt`${{ limit: window.label }} limit: ${{ percent: window.remaining }}% left.`}
              </p>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">
        {gt`Each one gets its own chat. It can read this study folder, and has to ask you before running commands or changing files.`}
      </p>
    </div>
  );
}
