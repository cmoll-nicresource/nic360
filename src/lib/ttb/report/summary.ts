// The issue summary: a few finished paragraphs for the email and web edition,
// built from the same figures Part 1 prints so the two cannot disagree.

import { changePhrase, listJoin, money, monthName, period, quantity, share } from "./format";

export interface SummaryFigures {
  yr: number;
  mo: number;
  /** Tobacco industry balance (exports minus general imports), dollars. */
  balance: { month: number; prevMonth: number; ytd: number; prevYtd: number };
  /** Leaf plus products, dollars; `lastYear` is the same month a year earlier. */
  exports: { month: number; lastYear: number };
  imports: { month: number; lastYear: number };
  trq: { filled: number; quota: number; quotaYear: string; releaseDate?: string; periodLabel: string };
  /** Titles of the parts after Part 1, e.g. "Exports of Leaf Tobacco". */
  otherParts: string[];
}

const word = (n: number) => (n >= 0 ? "surplus" : "deficit");
const longDate = (iso: string) => new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

export function issueSummary(f: SummaryFigures): string[] {
  const p = period(f.yr, f.mo);
  const prevMonth = f.mo === 1 ? `December ${f.yr - 1}` : `${monthName(f.mo - 1)} ${f.yr}`;
  const b = f.balance;

  let balance = `In ${p.month}, the US tobacco industry recorded a trade ${word(b.month)} of ${money(Math.abs(b.month))}, `
    + `compared with a ${word(b.prevMonth)} of ${money(Math.abs(b.prevMonth))} in ${prevMonth}.`;
  if (!p.single) {
    const span = `For ${p.ytd()}`;
    const same = word(b.ytd) === word(b.prevYtd);
    balance += ` ${span}, the ${word(b.ytd)} totaled ${money(Math.abs(b.ytd))}, `
      + (same
        ? `${changePhrase(Math.abs(b.ytd), Math.abs(b.prevYtd))} from ${money(Math.abs(b.prevYtd))} a year earlier.`
        : `compared with a ${word(b.prevYtd)} of ${money(Math.abs(b.prevYtd))} a year earlier.`);
  }

  const lastYear = `${monthName(f.mo)} ${f.yr - 1}`;
  const flows = `Tobacco exports (leaf and products) were valued at ${money(f.exports.month)}, ${changePhrase(f.exports.month, f.exports.lastYear)} compared with ${lastYear}, `
    + `while general imports of ${money(f.imports.month)} were ${changePhrase(f.imports.month, f.imports.lastYear)}.`;

  const t = f.trq;
  const asOf = t.releaseDate ? `As of the CBP Commodity Status Report dated ${longDate(t.releaseDate)}` : `For the period of ${t.periodLabel}`;
  const trq = `${asOf}, ${share(t.filled, t.quota)} of the ${t.quotaYear} tobacco leaf tariff-rate quota had been filled `
    + `(${quantity(t.filled, "KG", false)} of ${quantity(t.quota, "KG", false)}).`;

  const paras = [balance, flows, trq];
  if (f.otherParts.length) paras.push(`The full report also covers ${listJoin(f.otherParts.map((t) => t.toLowerCase()))}, with detail by country.`);
  return paras;
}
