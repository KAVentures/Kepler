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
      '<w:commentRangeStart w:id="0"/><w:commentRangeStart w:id="1"/><w:commentRangeStart w:id="2"/>' +
        '<w:del w:id="1" w:author="Reviewer"><w:r><w:delText>Recall improved by 20% after sleep [S1].</w:delText></w:r></w:del>' +
        '<w:ins w:id="2" w:author="Reviewer"><w:r><w:t>Recall improved by 10% after sleep [S2].</w:t></w:r></w:ins>' +
        '<w:commentRangeEnd w:id="0"/><w:commentRangeEnd w:id="1"/><w:commentRangeEnd w:id="2"/><w:r><w:commentReference w:id="0"/><w:commentReference w:id="1"/><w:commentReference w:id="2"/></w:r>',
    ),
  );
  const types = await zip.file("[Content_Types].xml")!.async("string");
  zip.file(
    "[Content_Types].xml",
    types.replace(
      "</Types>",
      '<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/><Override PartName="/word/commentsExtended.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.commentsExtended+xml"/></Types>',
    ),
  );
  const rels = await zip.file("word/_rels/document.xml.rels")!.async("string");
  zip.file(
    "word/_rels/document.xml.rels",
    rels.replace(
      "</Relationships>",
      '<Relationship Id="rId3" Type="' +
        rel +
        'comments" Target="comments.xml"/><Relationship Id="rId4" Type="http://schemas.microsoft.com/office/2011/relationships/commentsExtended" Target="commentsExtended.xml"/></Relationships>',
    ),
  );
  const w14 = "http://schemas.microsoft.com/office/word/2010/wordml";
  const comment = (id: number, author: string, text: string) =>
    `<w:comment w:id="${id}" w:author="${author}"><w:p w14:paraId="0000000${id + 1}"><w:r><w:t>${text}</w:t></w:r></w:p></w:comment>`;
  zip.file(
    "word/comments.xml",
    `<w:comments xmlns:w="${ns}" xmlns:w14="${w14}">` +
      comment(0, "Reviewer", "Private reviewer comment") +
      comment(1, "Coauthor", "I will look this up") +
      comment(2, "Reviewer", "Settled long ago") +
      "</w:comments>",
  );
  zip.file(
    "word/commentsExtended.xml",
    '<w15:commentsEx xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml">' +
      '<w15:commentEx w15:paraId="00000001" w15:done="0"/>' +
      '<w15:commentEx w15:paraId="00000002" w15:paraIdParent="00000001" w15:done="0"/>' +
      '<w15:commentEx w15:paraId="00000003" w15:done="1"/></w15:commentsEx>',
  );
  return new File(
    [await zip.generateAsync({ type: "blob", compression: "DEFLATE" })],
    "Coauthor edits.docx",
  );
}
