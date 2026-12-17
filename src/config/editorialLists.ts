export const EDITORIAL_LIST_COLUMNS = {
  articles: ['title', '_status', 'primarySubject', 'locations', 'source', 'sourceDate', 'updatedAt'],
  bills: ['title', '_status', 'primarySubject', 'locations', 'billNumber', 'governmentLevel', 'billDate', 'updatedAt'],
  research: ['title', '_status', 'journal', 'authors', 'publishedDate', 'updatedAt'],
  'publication-issues': ['title', '_status', 'publication', 'updatedAt', 'email'],
}

export function editorialListUrl(collection: keyof typeof EDITORIAL_LIST_COLUMNS) {
  return `/admin/collections/${collection}?` + new URLSearchParams({
    columns: JSON.stringify(EDITORIAL_LIST_COLUMNS[collection]),
  }).toString()
}
