import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { Button } from "../components/ui/button";
import { getOnboardingProviderState } from "../onboarding/providerReadiness.logic";
import { primaryServerProvidersAtom } from "../state/server";

export function BillingNote() {
  return (
    <p className="text-xs leading-relaxed text-muted-foreground">
      <T>
        One account is enough. Signing in with your ChatGPT, Claude or Google plan uses that plan’s
        limits. An API key or an Anthropic Console sign-in is billed separately for each use. Kepler
        itself charges nothing.
      </T>
    </p>
  );
}

/** Names each assistant by the account a researcher already has and opens T3's guided setup. */
export function AccountSetup() {
  const gt = useGT();
  const providers = useAtomValue(primaryServerProvidersAtom);
  const accounts = [
    { id: "codex", account: gt`I use ChatGPT`, assistant: "Codex" },
    { id: "claudeAgent", account: gt`I have a paid Claude plan`, assistant: "Claude Code" },
    { id: "antigravity", account: gt`I have a Google account`, assistant: "Antigravity" },
  ];
  const states = {
    checking: gt`Checking…`,
    install: gt`Not installed yet. Setup installs it for you.`,
    signIn: gt`Installed. You still need to sign in.`,
    disabled: gt`Turned off. Setup turns it on.`,
    ready: gt`Connected, but it offers no model that Kepler can use.`,
    attention: gt`Needs attention.`,
  };
  return (
    <div className="space-y-3">
      {accounts.map(({ id, account, assistant }) => {
        const provider = providers.find((p) => p.instanceId === id);
        if (!provider) return null;
        const state = getOnboardingProviderState(provider);
        // Setup has no step for an assistant that is signed in but failing, so Settings explains it.
        const inSettings =
          state === "ready" || state === "attention" || provider.availability === "unavailable";
        return (
          <div
            key={id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
          >
            <div className="min-w-0 flex-1 basis-40">
              <p className="text-sm font-medium">{account}</p>
              <p className="text-xs break-words text-muted-foreground">
                {assistant} ·{" "}
                {(inSettings && (provider.unavailableReason ?? provider.message)) || states[state]}
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              render={
                inSettings ? (
                  <Link to="/settings/providers" />
                ) : (
                  <Link to="/welcome" search={{ setup: provider.instanceId }} />
                )
              }
            >
              {inSettings ? gt`See the problem` : gt`Set up`}
            </Button>
          </div>
        );
      })}
      <BillingNote />
    </div>
  );
}
