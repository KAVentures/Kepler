export function samplePdf(second = "Second result 42") {
  let source = "%PDF-1.4\n";
  const offsets: number[] = [];
  function object(content: string) {
    offsets.push(source.length);
    source += offsets.length + " 0 obj\n" + content + "\nendobj\n";
  }
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object("<< /Type /Pages /Count 2 /Kids [3 0 R 4 0 R] >>");
  for (const id of [5, 6])
    object(
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Resources << /Font << /F1 7 0 R >> >> /Contents " +
        id +
        " 0 R >>",
    );
  for (const text of ["First result", second]) {
    const stream = "BT /F1 12 Tf 12 100 Td (" + text + ") Tj ET\n";
    object("<< /Length " + stream.length + " >>\nstream\n" + stream + "endstream");
  }
  object("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const xref = source.length;
  source +=
    "xref\n0 8\n0000000000 65535 f \n" +
    offsets.map((n) => String(n).padStart(10, "0") + " 00000 n \n").join("") +
    "trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n" +
    xref +
    "\n%%EOF\n";
  return new File([source], "example.pdf", { type: "application/pdf" });
}
