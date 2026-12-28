import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { Link } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { useState } from "react";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "../components/ui/dialog";
import { coauthorCopy, type CopyPart } from "./coauthorCopy";
import { downloadBlob } from "./referenceExchange";
import { InviteToStudy } from "./StudyInvites";

export function ShareStudy({ project }: { project: EnvironmentProject }) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const [parts, setParts] = useState<CopyPart[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const reviews = parts.includes("reviews");
  const choices: { part: CopyPart; label: string; hint: string }[] = [
    {
      part: "passages",
      label: gt`Saved passages and abstracts`,
      hint: gt`Needed to check citations. Check that you may share text from papers.`,
    },
    { part: "notes", label: gt`Notes`, hint: gt`The notes field in Draft.` },
    {
      part: "analysis",
      label: gt`Analysis file`,
      hint: gt`May hold data about participants.`,
    },
    {
      part: "screening",
      label: gt`Systematic review`,
      hint: gt`Holds everyone’s decisions. Wait until screening is finished if this person still has to decide.`,
    },
    {
      part: "reviews",
      label: gt`Reviews and your responses`,
      hint: gt`Also includes the notes, passages and analysis file each reviewer saw.`,
    },
  ];
  async function send() {
    setBusy(true);
    setNotice("");
    const readMe = [
      gt`This is a copy of a study made with Kepler. Changes here do not reach the original.`,
      gt`Without Kepler: edit the Word file with tracked changes on, then send it back.`,
      gt`With Kepler: unpack everything into a new, empty folder and open that folder as a study.`,
    ].join("\r\n\r\n");
    const copy = await coauthorCopy(project, parts, readMe).catch(() => null);
    if (copy) downloadBlob("Kepler-coauthor-copy.zip", copy);
    setNotice(
      copy
        ? gt`Copy made. Open it and check it before you send it.`
        : gt`No copy was made. A part you chose is missing, has changed or could not be read.`,
    );
    setBusy(false);
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Private parts have to be chosen again for every person.
        setParts([]);
        setNotice("");
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline">
            <T>Share</T>
          </Button>
        }
      />
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            <T>Share this study</T>
          </DialogTitle>
          <DialogDescription>{project.title}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="space-y-4 text-sm">
            <fieldset disabled={busy} className="space-y-3 rounded-lg border p-3">
              <legend className="px-1 font-medium">
                <T>Send a copy</T>
              </legend>
              <p>
                <T>
                  A ZIP with your manuscript, also as a Word file, and your list of sources with
                  their titles. Add only what this person should see.
                </T>
              </p>
              {choices.map(({ part, label, hint }) => {
                const implied = reviews && part !== "reviews" && part !== "screening";
                return (
                  <label key={part} className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-1"
                      aria-label={label}
                      checked={implied || parts.includes(part)}
                      disabled={implied}
                      onChange={(event) => {
                        setNotice("");
                        setParts(
                          event.target.checked
                            ? [...parts, part]
                            : parts.filter((item) => item !== part),
                        );
                      }}
                    />
                    <span>
                      <span className="block font-medium">{label}</span>
                      <span className="block text-xs text-muted-foreground">{hint}</span>
                    </span>
                  </label>
                );
              })}
              <p className="text-xs text-muted-foreground">
                <T>
                  AI conversations, earlier versions and other files in the folder are never
                  included.
                </T>
              </p>
              <Button disabled={busy} onClick={() => void send()}>
                {busy ? <T>Making the copy…</T> : <T>Download the copy</T>}
              </Button>
              {notice && <p role="status">{notice}</p>}
            </fieldset>
            <InviteToStudy project={project} close={() => setOpen(false)} />
            <section className="space-y-3 rounded-lg border p-3">
              <strong className="font-medium">
                <T>Share this whole computer</T>
              </strong>
              <p>
                <T>
                  A pairing link connects another person to this computer while it is on. It is not
                  limited to this study. With the standard permissions they can open your files, run
                  commands and use your AI accounts. Even read-only access can include files outside
                  this study.
                </T>
              </p>
              <p className="font-medium">
                <T>Only do this with someone you trust with your whole computer.</T>
              </p>
              <Button
                variant="outline"
                render={<Link to="/settings/access" onClick={() => setOpen(false)} />}
              >
                <T>Open Sharing & access</T>
              </Button>
            </section>
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
