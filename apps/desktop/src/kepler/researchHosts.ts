/** Public catalogs that the research room reads. Most grant access only to requests with an Origin. */
export const researchHosts: ReadonlySet<string> = new Set([
  "api.crossref.org",
  "www.ebi.ac.uk",
  "export.arxiv.org",
  "api.datacite.org",
  "zenodo.org",
  "eutils.ncbi.nlm.nih.gov",
  "api.openalex.org",
  "api.semanticscholar.org",
  "pub.orcid.org",
  "api.github.com",
]);
