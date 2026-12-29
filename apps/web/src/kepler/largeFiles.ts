import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import { resolveAssetUrl } from "../assets/assetUrls";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { assetEnvironment } from "../state/assets";
import { readPreparedConnection } from "../state/session";
import { readStudyFile, type StudyFolder } from "./studyFiles";

/** The host compares at most 8 MiB before it writes, so a larger file could never be saved. */
export const maxWordBytes = 8 * 1024 * 1024;

export const base64Of = (bytes: Uint8Array) => {
  let text = "";
  for (let at = 0; at < bytes.length; at += 32768)
    text += String.fromCharCode(...bytes.subarray(at, at + 32768));
  return btoa(text);
};

/** Where the host serves a file. The path can also be a full one. */
export async function fileUrl(study: StudyFolder, path: string) {
  const url = await executeAtomQuery(
    appAtomRegistry,
    assetEnvironment.createUrl({
      environmentId: study.environmentId,
      input: {
        resource: {
          _tag: "draft-workspace-file",
          cwd: study.workspaceRoot,
          path,
          disposition: "attachment",
        },
      },
    }),
    { label: "Open file", reportFailure: false, refresh: true },
  );
  const base = readPreparedConnection(study.environmentId)?.httpBaseUrl;
  if (url._tag === "Failure" || !base) return null;
  return resolveAssetUrl(base, url.value.relativeUrl);
}

/** Null when there is no such file or it is too large. The path can also be a full one. */
export async function readLargeFile(study: StudyFolder, path: string) {
  const address = await fileUrl(study, path);
  const response = address ? await fetch(address).catch(() => null) : null;
  if (!response?.ok || Number(response.headers.get("content-length")) > maxWordBytes) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  return bytes.length > maxWordBytes ? null : bytes;
}

/** A Word file of any size the editor can save. The usual read stops at 1 MiB, less than one figure. */
export async function readWordFile(study: StudyFolder, relativePath: string) {
  const file = await readStudyFile(study, relativePath, "base64");
  if (!file?.truncated) return file;
  const bytes = await readLargeFile(study, relativePath);
  if (!bytes) return file;
  const contents = base64Of(bytes);
  return { contents, revision: fileContentRevision(contents), truncated: false };
}
