// Public Chrome identity shared with the packaged extension manifest.
export const CLIPPER_ID = "kcefkjklicckafaelknkgnnjmgnnncpm"
export const CLIPPER_ORIGIN = "chrome-extension://kcefkjklicckafaelknkgnnjmgnnncpm"
export const CLIPPER_REDIRECT = "https://kcefkjklicckafaelknkgnnjmgnnncpm.chromiumapp.org/connect"

export const RESEARCH_CLIPPER_ID = 'lbmeppjclkfpiiaieenckfnphnlhnbge'
export const RESEARCH_CLIPPER_ORIGIN = 'chrome-extension://lbmeppjclkfpiiaieenckfnphnlhnbge'
export const RESEARCH_CLIPPER_REDIRECT = 'https://lbmeppjclkfpiiaieenckfnphnlhnbge.chromiumapp.org/connect'
export const BILL_CLIPPER_ID = 'bmpipjpaccfpkocgfccpcbnelbpnbled'
export const BILL_CLIPPER_ORIGIN = `chrome-extension://${BILL_CLIPPER_ID}`
export const BILL_CLIPPER_REDIRECT = `https://${BILL_CLIPPER_ID}.chromiumapp.org/connect`
export const UNIFIED_CLIPPER_ID = 'kenbcgbigcnaecpaenlapohbjpokhlbi'
export const UNIFIED_CLIPPER_ORIGIN = `chrome-extension://${UNIFIED_CLIPPER_ID}`
export const UNIFIED_CLIPPER_REDIRECT = `https://${UNIFIED_CLIPPER_ID}.chromiumapp.org/connect`
export type ClipperCapability = 'news' | 'research' | 'bills' | 'unified' | 'catalogs' | 'recent'
export const CLIPPER_CLIENTS = [
  // Labels are immutable credential scope identifiers; names are the displayed branding.
  { kind: 'news', origin: CLIPPER_ORIGIN, redirect: CLIPPER_REDIRECT, label: 'Chrome News Clipper', name: 'N360 News Clipper', capabilities: ['news'] },
  { kind: 'research', origin: RESEARCH_CLIPPER_ORIGIN, redirect: RESEARCH_CLIPPER_REDIRECT, label: 'Chrome Research Clipper', name: 'N360 Industry Research Clipper', capabilities: ['research'] },
  { kind: 'bills', origin: BILL_CLIPPER_ORIGIN, redirect: BILL_CLIPPER_REDIRECT, label: 'Chrome Bill Clipper', name: 'N360 Bill Clipper', capabilities: ['bills'] },
  { kind: 'unified', origin: UNIFIED_CLIPPER_ORIGIN, redirect: UNIFIED_CLIPPER_REDIRECT, label: 'Chrome N360 Clipper v1', name: 'N360 Clipper', capabilities: ['news', 'research', 'bills', 'unified', 'catalogs', 'recent'] },
] as const

export function clipperDisplayName(label: string) {
  return CLIPPER_CLIENTS.find(client => client.label === label)?.name ?? label
}
