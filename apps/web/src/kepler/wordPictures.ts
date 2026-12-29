import { figuresIn } from "@t3tools/client-runtime/research-room";
import { base64Bytes } from "../lib/base64";
import { maxWordBytes, readLargeFile } from "./largeFiles";
import { readStudyFile, type StudyFolder } from "./studyFiles";
import type { Picture } from "./wordPages";

const sides = [2400, 1600, 1100, 800];

async function smaller(picture: Blob, side: number) {
  const image = await createImageBitmap(picture);
  try {
    const scale = Math.min(1, side / Math.max(image.width, image.height));
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(image.width * scale)),
      Math.max(1, Math.round(image.height * scale)),
    );
    const context = canvas.getContext("2d")!;
    // JPEG has no transparency, and paper is white.
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 });
  } finally {
    image.close();
  }
}

const kinds: Readonly<Record<string, string>> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  svg: "image/svg+xml",
};

async function readPicture(folder: StudyFolder, path: string): Promise<Picture | null> {
  const type = kinds[/\.(\w+)$/u.exec(path)?.[1]?.toLowerCase() ?? ""];
  if (!type) return null;
  const file = await readStudyFile(folder, path, "base64");
  if (file && file.revision === null) return null;
  // A picture someone attached is outside the project, where only this way reaches it.
  const bytes =
    file && !file.truncated ? base64Bytes(file.contents) : await readLargeFile(folder, path);
  if (!bytes) return null;
  const blob = new Blob([new Uint8Array(bytes)], { type });
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    // An SVG file does not have to say how large it is.
    const [width, height] = [image.naturalWidth || 1200, image.naturalHeight || 800];
    const plain = type === "image/png" || type === "image/jpeg";
    if (plain && blob.size < 2_000_000)
      return {
        bytes,
        kind: type === "image/png" ? "png" : "jpeg",
        width,
        height,
      };
    const scale = Math.min(type === "image/svg+xml" ? 3 : 1, 2400 / Math.max(width, height));
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(width * scale)),
      Math.max(1, Math.round(height * scale)),
    );
    const context = canvas.getContext("2d")!;
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = await canvas.convertToBlob({ type: "image/png" });
    const small =
      png.size < 2_000_000 ? png : await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 });
    return {
      bytes: new Uint8Array(await small.arrayBuffer()),
      kind: small === png ? "png" : "jpeg",
      width,
      height,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The picture files of the figures in a text. A path counts from the first folder that has it. */
export async function picturesOf(folders: readonly StudyFolder[], text: string) {
  const pictures = new Map<string, Picture>();
  const missing: string[] = [];
  for (const { path } of figuresIn(text)) {
    if (pictures.has(path) || missing.includes(path)) continue;
    let picture: Picture | null = null;
    for (const folder of folders) {
      const root = folder.workspaceRoot.replace(/[\\/]+$/u, "") + "/";
      const local = path.replace(/^file:\/\//u, "").replace(/^\.\//u, "");
      const inside = local.startsWith(root) ? local.slice(root.length) : local;
      picture ??= await readPicture(folder, inside).catch(() => null);
    }
    if (picture) pictures.set(path, picture);
    else missing.push(path);
  }
  return { pictures, missing };
}

/** Makes the pictures of a Word file smaller until it can be saved. Null when that is not enough. */
export async function fitWordFile(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (bytes.length <= maxWordBytes) return bytes;
  const { default: Zip } = await import("jszip");
  for (const side of sides) {
    const zip = await Zip.loadAsync(bytes);
    const renamed = new Map<string, string>();
    for (const path of Object.keys(zip.files)) {
      const kind = /^word\/media\/(.+)\.(png|jpe?g|bmp|gif)$/iu.exec(path);
      if (!kind) continue;
      const before = await zip.file(path)!.async("arraybuffer");
      if (before.byteLength < 200_000) continue;
      const after = await smaller(new Blob([before]), side).catch(() => null);
      if (!after || after.size >= before.byteLength) continue;
      const name = `${kind[1]}-${kind[2]!.toLowerCase()}.jpeg`;
      renamed.set(path.slice("word/".length), "media/" + name);
      zip.remove(path);
      zip.file("word/media/" + name, await after.arrayBuffer());
    }
    if (!renamed.size) continue;
    for (const path of Object.keys(zip.files)) {
      if (!/^word\/_rels\/.+\.rels$/u.test(path)) continue;
      const links = await zip.file(path)!.async("string");
      zip.file(
        path,
        links.replaceAll(/Target="(\/word\/)?(media\/[^"]+)"/gu, (all, _root, target: string) => {
          const next = renamed.get(target);
          return next ? all.replace(target, next) : all;
        }),
      );
    }
    const types = await zip.file("[Content_Types].xml")!.async("string");
    if (!/Extension="jpeg"/iu.test(types))
      zip.file(
        "[Content_Types].xml",
        types.replace(/<Types[^>]*>/u, '$&<Default Extension="jpeg" ContentType="image/jpeg"/>'),
      );
    const result = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
    if (result.length <= maxWordBytes) return result;
  }
  return null;
}
