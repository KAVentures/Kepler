import JSZip from "jszip";
import { wordFromMarkdown } from "../../src/kepler/wordFile";

/** A synthetic collaborator edit, including material that must not become manuscript prose. */
export async function revisedPaper() {
  const zip = await JSZip.loadAsync(
    await wordFromMarkdown("## Results\n\nREPLACE\n\n## Limitations\n\nSmall sample."),
    { base64: true },
  );
  const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
  const doc = await zip.file("word/document.xml")!.async("string");
  zip.file(
    "word/document.xml",
    doc.replace(
      '<w:r><w:t xml:space="preserve">REPLACE</w:t></w:r>',
      '<w:commentRangeStart w:id="0"/>' +
        '<w:del w:id="1" w:author="Reviewer"><w:r><w:delText>Recall improved by 20% after sleep [S1].</w:delText></w:r></w:del>' +
        '<w:ins w:id="2" w:author="Reviewer"><w:r><w:t>Recall improved by 10% after sleep [S2].</w:t></w:r></w:ins>' +
        '<w:commentRangeEnd w:id="0"/><w:r><w:commentReference w:id="0"/></w:r>',
    ),
  );
  const types = await zip.file("[Content_Types].xml")!.async("string");
  zip.file(
    "[Content_Types].xml",
    types.replace(
      "</Types>",
      '<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/></Types>',
    ),
  );
  const rels = await zip.file("word/_rels/document.xml.rels")!.async("string");
  zip.file(
    "word/_rels/document.xml.rels",
    rels.replace(
      "</Relationships>",
      '<Relationship Id="rId3" Type="' + rel + 'comments" Target="comments.xml"/></Relationships>',
    ),
  );
  zip.file(
    "word/comments.xml",
    '<w:comments xmlns:w="' +
      ns +
      '"><w:comment w:id="0" w:author="Reviewer"><w:p><w:r><w:t>Private reviewer comment</w:t></w:r></w:p></w:comment></w:comments>',
  );
  return new File(
    [await zip.generateAsync({ type: "blob", compression: "DEFLATE" })],
    "Coauthor edits.docx",
  );
}
