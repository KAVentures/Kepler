import { T } from "gt-react";
import { type ReactNode, useState } from "react";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import { Input } from "../components/ui/input";

/** One question whose answer goes to the AI of the chat. */
export function AskDialog({
  title,
  description,
  label,
  placeholder,
  close,
  ask,
}: {
  title: ReactNode;
  description: ReactNode;
  label: string;
  placeholder: string;
  close: () => void;
  ask: (wish: string) => void;
}) {
  const [typed, setTyped] = useState("");
  const wish = typed.trim();
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogPopup>
        <form
          className="contents"
          onSubmit={(event) => {
            event.preventDefault();
            if (!wish) return;
            close();
            ask(wish);
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <Input
              autoFocus
              aria-label={label}
              maxLength={500}
              placeholder={placeholder}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              <T>Cancel</T>
            </Button>
            <Button type="submit" disabled={!wish}>
              <T>Ask AI</T>
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
