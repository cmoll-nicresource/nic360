import { expect, it } from 'vitest'
import { buildSearchTextHook } from './buildSearchText'
import { lexicalFromText } from '@/lib/lexical'

it('keeps bill content searchable after a partial timeline or source-link update', async () => {
  const hook = buildSearchTextHook(['abstract', 'fullText'])
  const result = await hook({ data: { stateNetId: 'WI/2025000/A/211' }, originalDoc: {
    abstract: lexicalFromText('Editorial summary'), fullText: lexicalFromText('Full bill text'),
  } } as unknown as Parameters<typeof hook>[0])
  expect(result.searchText).toBe('Editorial summary Full bill text')
})
it('indexes changed text and respects explicitly cleared content', async () => {
  const hook = buildSearchTextHook(['abstract', 'fullText'])
  const result = await hook({ data: { abstract: null, fullText: lexicalFromText('New version') }, originalDoc: {
    abstract: lexicalFromText('Old summary'), fullText: lexicalFromText('Old bill text'),
  } } as unknown as Parameters<typeof hook>[0])
  expect(result.searchText).toBe('New version')
})
