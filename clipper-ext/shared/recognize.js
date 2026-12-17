export const isStateNet = value => {
  try { return new URL(value).origin === 'https://sn.lexisnexis.com'; } catch { return false; }
};
// This probe never follows links or switches State Net tabs. A DOI link in a
// general article is insufficient scholarly evidence.
export function scholarlyProbe() {
  if (document.querySelector('meta[name="citation_journal_title"],meta[name="citation_doi"],meta[name="prism.publicationName"],meta[property="prism.publicationName"]')) return true;
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const hasArticle = (node, depth = 0) => depth < 10 && node && typeof node === 'object' && (Array.isArray(node) ? node.some(item => hasArticle(item, depth + 1)) : [node['@type']].flat().includes('ScholarlyArticle') || Object.values(node).some(value => hasArticle(value, depth + 1)));
      if (hasArticle(JSON.parse(script.textContent))) return true;
    } catch { /* malformed publisher metadata */ }
  }
  return false;
}
