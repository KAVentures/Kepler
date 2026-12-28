import { T, useGT } from "gt-react";
import { useState } from "react";
import { Button } from "../components/ui/button";
import { downloadBlob } from "./referenceExchange";

const source = (svg: string) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
/** Word shows a PNG everywhere, while some older versions cannot open an SVG. */
async function pngFile(svg: string) {
  const image = new Image();
  image.src = source(svg);
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth * 3;
  canvas.height = image.naturalHeight * 3;
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
}

export function DiagramFigure({ svg, alt, name }: { svg: string; alt: string; name: string }) {
  const gt = useGT();
  const [message, setMessage] = useState("");
  async function downloadPng() {
    const png = await pngFile(svg).catch(() => null);
    if (png) downloadBlob(name + ".png", png);
    setMessage(png ? "" : gt`Could not make the picture. Download the SVG instead.`);
  }
  return (
    <figure className="space-y-2">
      <img className="w-full max-w-2xl rounded-lg border" alt={alt} src={source(svg)} />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => void downloadPng()}>
          <T>Download the diagram (PNG)</T>
        </Button>
        <Button
          variant="outline"
          onClick={() => downloadBlob(name + ".svg", new Blob([svg], { type: "image/svg+xml" }))}
        >
          <T>Download the diagram (SVG)</T>
        </Button>
      </div>
      {message && <p role="status">{message}</p>}
    </figure>
  );
}
