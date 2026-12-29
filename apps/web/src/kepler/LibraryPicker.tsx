import { indexSources, searchSources } from "@t3tools/client-runtime/research-room";
import { type RefObject, useState } from "react";
import { T, useGT } from "gt-react";
import {
  useVirtualizedCombobox,
  VirtualizedComboboxList,
} from "../components/VirtualizedComboboxList";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxPopup,
  ComboboxSearchInput,
  ComboboxTrigger,
} from "../components/ui/combobox";
import { SelectButton } from "../components/ui/select";
import type { StudioSource } from "./manuscriptWorkflow";

export function LibraryPicker({
  sources,
  attach,
  label,
  menu,
}: {
  sources: StudioSource[];
  attach: (source: StudioSource) => void;
  label?: string;
  /** Opened from a menu, below whose button the list appears. */
  menu?: {
    anchor: RefObject<HTMLElement | null>;
    open: boolean;
    setOpen: (open: boolean) => void;
  };
}) {
  const gt = useGT();
  const controller = useVirtualizedCombobox();
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(false);
  const { open, setOpen } = menu ?? { open: shown, setOpen: setShown };
  const index = indexSources(open ? sources : []);
  const matches = searchSources(index, query);
  const rows = new Map(matches.map((row) => [row.source.id, row]));
  const ids = [...rows.keys()];
  return (
    <Combobox<string>
      items={ids}
      filteredItems={ids}
      value={null}
      open={open}
      virtualized
      autoHighlight
      onOpenChange={setOpen}
      onOpenChangeComplete={(next) => {
        if (!next) {
          setQuery("");
          controller.clearHighlight();
        }
      }}
      onItemHighlighted={(key, event) => controller.onItemHighlighted(open, key, event)}
      onValueChange={(key) => {
        const row = key !== null ? rows.get(key) : undefined;
        if (row) attach(row.source);
      }}
    >
      {!menu && (
        <ComboboxTrigger
          aria-label={label ?? gt`Attach library source`}
          render={<SelectButton className="w-full" />}
        >
          {label ?? <T>Attach library source</T>}
        </ComboboxTrigger>
      )}
      <ComboboxPopup
        {...(menu && { anchor: menu.anchor, "aria-label": label })}
        className="flex w-96 max-w-[calc(100vw-2rem)] flex-col"
      >
        <ComboboxSearchInput
          placeholder={gt`Title, author, DOI, text or [S1]`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <ComboboxEmpty>
            <T>No matching sources</T>
          </ComboboxEmpty>
          <VirtualizedComboboxList
            items={ids}
            controller={controller}
            searchQuery={query}
            estimatedItemSize={52}
            renderItem={(id, i) => {
              const row = rows.get(id);
              if (!row) return null;
              return (
                <ComboboxItem key={id} index={i} value={id} hideIndicator>
                  <span className="min-w-0 break-words">
                    {row.label} · {row.source.title}
                    {row.authors.length > 0 && (
                      <span className="block truncate text-xs text-muted-foreground">
                        {row.authors.join(", ")}
                      </span>
                    )}
                  </span>
                </ComboboxItem>
              );
            }}
          />
        </div>
      </ComboboxPopup>
    </Combobox>
  );
}
