// lib/billId.js — State Net identity <-> Nicotine360 bill number.
//
// The one confirmed example of the house format is WI25-A.211:
//   state, two-digit first year of the session, "-", chamber/type code, ".", number
// Everything else here extends that pattern. See HANDOFF.md, "Bill numbers".

export const JURISDICTIONS = {
	AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware',
	DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', GU: 'Guam', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana',
	IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan',
	MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
	NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania',
	PR: 'Puerto Rico', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', US: 'United States',
	UT: 'Utah', VT: 'Vermont', VI: 'U.S. Virgin Islands', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};

// Requests and dockets that receive a different number once filed as a bill.
const PRE_FILING = {
	MT: { D: 'draft bill' },
	NV: { BDR: 'bill draft request' },
	NH: { LSR: 'legislative service request' },
	MA: { HD: 'House docket', SD: 'Senate docket' },
};
export const preFilingLabel = identity => PRE_FILING[identity.state]?.[identity.type.toUpperCase()] || '';

export function siteBillNumber(identity) {
	return `${identity.state}${String(identity.sessionYear).slice(-2)}-${identity.type}.${identity.number}`;
}

// Different ways people write the same chamber code. Used only for spotting
// possible matches, never for generating a number.
const TYPE_ALIASES = { AB: 'A', HB: 'H', SB: 'S', HF: 'H', SF: 'S', HRES: 'HR', SRES: 'SR', HCONRES: 'HCR', SCONRES: 'SCR' };
const canonicalType = type => TYPE_ALIASES[type] || type;

/** A stored State Net reader URL identifies the session even when the site's
 * displayed number is only H.1465. PolicyNote UUIDs do not supply that identity. */
export function stateNetIdFromUrl(value) {
	try {
		const url = new URL(value);
		if (url.origin !== 'https://sn.lexisnexis.com' || url.username || url.password) return null;
		const match = url.pathname.match(/^\/usa\/legislation\/([A-Z]{2})\/((?:19|20)\d{5})\/([A-Z]{1,4})\/(\d+[A-Z]?)(?:\/[^/]*)?\/?$/);
		return match && JURISDICTIONS[match[1]] ? match.slice(1).join('/') : null;
	} catch { return null; }
}

export function parseShortNumber(value) {
	const match = String(value || '').trim().toUpperCase().match(/^([A-Z][A-Z.]{0,15}?)[.\s-]+0*(\d+[A-Z]?)$/);
	const type = match && canonicalType(match[1].replaceAll('.', ''));
	return type && type.length <= 4 ? { type, number: match[2] } : null;
}

/** Accepts WI25-A.211 and near variants: "WI25-AB.211", "wi25 A 0211", "WI-25-A-211". */
export function parseSiteNumber(value, referenceYear = 2000) {
	const m = String(value || '').toUpperCase().replace(/\s+/g, ' ').trim()
		.match(/^([A-Z]{2})[\s-]?((?:19|20)\d{2}|\d{2})[\s.-]+([A-Z][A-Z.]{0,15}?)[\s.-]*0*(\d+)([A-Z]?)$/);
	if (!m) return null;
	const type = canonicalType(m[3].replaceAll('.', ''));
	if (type.length > 4) return null;
	const base = Math.floor(referenceYear / 100) * 100 + Number(m[2]);
	const year = m[2].length === 4 ? Number(m[2]) : [base - 100, base, base + 100].sort((a, b) => Math.abs(a - referenceYear) - Math.abs(b - referenceYear))[0];
	return { state: m[1], year, type, number: m[4] + m[5] };
}

/** 'exact' | 'possible' | null. A possible match always needs the editor to confirm. */
export function compareNumber(siteNumber, identity) {
	if (String(siteNumber || '').trim().toUpperCase() === siteBillNumber(identity).toUpperCase()) return 'exact';
	const site = parseSiteNumber(siteNumber, identity.sessionYear);
	if (!site || site.state !== identity.state || site.number !== identity.number.toUpperCase().replace(/^0+/, '')) return null;
	if (site.type !== canonicalType(identity.type.toUpperCase())) return null;
	// Second-year bills are sometimes filed under the year they were introduced.
	return site.year === identity.sessionYear || site.year === identity.sessionYear + 1 ? 'possible' : null;
}

/** "Nate Gustafson (R-055)" -> "Gustafson (R-055)". Committees and offices are kept whole. */
export function siteSponsor(display, lastName = '') {
	const m = String(display || '').match(/^(.*?)\s*(\([^()]+\))$/);
	if (!m) return display || '';
	const surname = lastName || m[1].replace(/,?\s+(Jr|Sr|II|III|IV)\.?$/i, '').split(' ').at(-1);
	return `${surname} ${m[2]}`;
}
