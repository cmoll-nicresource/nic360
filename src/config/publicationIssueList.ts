export const PUBLICATION_ISSUE_LIST_COLUMNS = ['title', '_status', 'publication', 'updatedAt', 'email']

export const PUBLICATION_ISSUE_LIST_URL = '/admin/collections/publication-issues?' + new URLSearchParams({
  columns: JSON.stringify(PUBLICATION_ISSUE_LIST_COLUMNS),
}).toString()
