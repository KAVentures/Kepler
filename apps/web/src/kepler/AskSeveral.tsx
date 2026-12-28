import { type AskedModel, roomBilling } from "@t3tools/client-runtime/research-room";
import { rankComposerModelMentions } from "@t3tools/client-runtime/composer-model-mentions";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { useGT } from "gt-react";
import { UsersIcon } from "lucide-react";
import { useState } from "react";
import { ComposerControl } from "../components/chat/ComposerControl";
import { ModelMentionChip } from "../components/chat/ModelMentionChip";
import { getDisplayModelName } from "../components/chat/providerIconUtils";
import { Button } from "../components/ui/button";
import { Checkbox } from "../components/ui/checkbox";
import { Input } from "../components/ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../components/ui/popover";
import type { AppModelOption } from "../modelSelection";
import { isProviderInstancePickerReady, type ProviderInstanceEntry } from "../providerInstances";
import { setAskedModels, useAskedModels } from "./askedModels";

const MOST = 6;
const same = (a: AskedModel) => (b: AskedModel) =>
  a.instanceId === b.instanceId && a.model === b.model;

/** Sends the next messages in this chat to several AIs. The chat's own AI combines their answers. */
export function AskSeveral({
  threadId,
  entries,
  options,
  writer,
}: {
  threadId: string;
  entries: readonly ProviderInstanceEntry[];
  options: ReadonlyMap<ProviderInstanceId, readonly AppModelOption[]>;
  writer: AskedModel;
}) {
  const gt = useGT();
  const [query, setQuery] = useState("");
  const stored = useAskedModels((state) => state.byThread[threadId]);
  const asked = stored ?? [];
  const all = entries.filter(isProviderInstancePickerReady).flatMap((entry) => {
    const models = (options.get(entry.instanceId) ?? []).filter(
      (option) => !option.isLegacy && !option.isUnavailable,
    );
    const usual = models.find((option) => option.isDefault) ?? models[0];
    return models.map((option) => ({
      instanceId: entry.instanceId,
      model: option.slug,
      entry,
      option,
      usual: option === usual,
    }));
  });
  if (all.length < 2) return null;
  const nameOf = (chosen: AskedModel) => {
    const found = all.find(same(chosen));
    return found ? getDisplayModelName(found.option) : chosen.model;
  };
  // Some accounts offer hundreds of models, so the list starts with one for each account.
  const shown =
    query.trim().length > 1
      ? rankComposerModelMentions(all, query, ({ entry, option }) => ({
          name: option.name,
          slug: option.slug,
          ...(option.shortName ? { shortName: option.shortName } : {}),
          ...(option.subProvider ? { subProvider: option.subProvider } : {}),
          driverKind: entry.driverKind,
          providerDisplayName: entry.displayName,
        })).map(({ candidate }) => candidate)
      : all.filter((choice) => choice.usual || asked.some(same(choice)) || same(writer)(choice));
  const on = asked.length > 1;
  return (
    <Popover onOpenChange={() => setQuery("")}>
      <PopoverTrigger
        render={
          <ComposerControl aria-pressed={on}>
            <UsersIcon />
            <span data-composer-control-label>
              {on ? gt`Asking ${{ count: asked.length }} AIs` : gt`Ask several AIs`}
            </span>
          </ComposerControl>
        }
      />
      <PopoverPopup align="start" side="top" width="md">
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            {gt`Each AI gets your exact question on its own. ${{ name: nameOf(writer) }} then puts their answers together into one. You can open what each of them said.`}
          </p>
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={gt`Find another model`}
            aria-label={gt`Find another model`}
          />
          <ul className="max-h-64 space-y-1 overflow-y-auto" aria-label={gt`AIs to ask`}>
            {shown.map((choice) => {
              const { instanceId, model, entry, option } = choice;
              const checked = asked.some(same(choice));
              return (
                <li key={instanceId + "/" + model}>
                  <label className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1.5 hover:bg-accent">
                    <Checkbox
                      checked={checked}
                      disabled={!checked && asked.length >= MOST}
                      onCheckedChange={() =>
                        setAskedModels(
                          threadId,
                          checked
                            ? asked.filter((other) => !same(choice)(other))
                            : [...asked, { instanceId, model }],
                        )
                      }
                    />
                    <span className="min-w-0 flex-1 truncate">{getDisplayModelName(option)}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {roomBilling(entry.snapshot) === "perUse"
                        ? gt`${{ name: option.subProvider ?? entry.displayName }}, billed per use`
                        : (option.subProvider ?? entry.displayName)}
                    </span>
                  </label>
                </li>
              );
            })}
            {shown.length === 0 && (
              <li className="text-muted-foreground">{gt`No model matches that.`}</li>
            )}
          </ul>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground" role="status">
              {asked.length === 1
                ? gt`Pick at least one more.`
                : on
                  ? gt`Stays on in this chat until you turn it off.`
                  : gt`Pick two or more.`}
            </p>
            {asked.length > 0 && (
              <Button size="xs" variant="outline" onClick={() => setAskedModels(threadId, [])}>
                {gt`Turn off`}
              </Button>
            )}
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/** Under a sent question: who was asked. */
export function AskedModels({
  environmentId,
  models,
}: {
  environmentId: EnvironmentId;
  models: readonly AskedModel[];
}) {
  const gt = useGT();
  return (
    <p className="me-1 flex max-w-[80%] flex-wrap items-center justify-end gap-1 text-xs text-muted-foreground">
      {gt`Asked separately:`}
      {models.map(({ instanceId, model }) => (
        <ModelMentionChip
          key={instanceId + "/" + model}
          environmentId={environmentId}
          instanceId={instanceId}
          model={model}
          source={model}
        />
      ))}
    </p>
  );
}
