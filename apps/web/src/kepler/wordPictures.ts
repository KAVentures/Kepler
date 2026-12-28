import { maxWordBytes } from "./manuscriptFile";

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
