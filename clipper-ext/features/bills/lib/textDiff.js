// lib/textDiff.js — bill text formats and version comparison.
//
// A "block" is one paragraph: { runs: [[text, mark], ...], kind? } where mark is
// '' | 'ins' | 'del' (State Net's markup for changes to existing law).

const collapse = text => text.replace(/\s+/g, ' ').trim();

/** Text as the law would read: struck words dropped. Used for comparing versions,
 * because versions of one bill differ in whether they show strike/insert markup. */
export const blockText = block => collapse(block.runs.filter(([, mark]) => mark !== 'del').map(([text]) => text).join(''));
export const plainText = blocks => blocks.map(blockText).filter(Boolean).join('\n\n');
/** Nothing lost: struck words as [-...-], inserted as {+...+}. */
export const markedText = blocks => blocks.map(block => collapse(block.runs.map(([text, mark]) => mark === 'del' ? `[-${text}-]` : mark === 'ins' ? `{+${text}+}` : text).join(''))).filter(Boolean).join('\n\n');

const escapeHtml = text => text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** Only <p>, <ins> and <del>, built from text, so State Net's own HTML never passes through. */
export const htmlText = blocks => blocks.map(block => `<p>${block.runs.map(([text, mark]) => mark ? `<${mark}>${escapeHtml(text)}</${mark}>` : escapeHtml(text)).join('')}</p>`).join('\n');
export const paragraphs = text => String(text || '').split(/\n+/).map(collapse).filter(Boolean);

const comparable = text => text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[‐-―]/g, '-');

/** Longest common subsequence for small inputs, as index pairs. */
function lcs(a, b) {
	const width = b.length + 1;
	const table = new Uint32Array((a.length + 1) * width);
	for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
		table[i * width + j] = a[i] === b[j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
	}
	const pairs = [];
	for (let i = 0, j = 0; i < a.length && j < b.length;) {
		if (a[i] === b[j]) pairs.push([i++, j++]);
		else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) i++; else j++;
	}
	return pairs;
}

/** Index pairs of equal items. Anchors on items unique to both sides first, so a
 * 10,000-paragraph budget bill stays fast; exact LCS inside the gaps. */
function align(a, b) {
	const pairs = [];
	const solve = (a0, a1, b0, b1) => {
		while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) pairs.push([a0++, b0++]);
		const tail = [];
		while (a0 < a1 && b0 < b1 && a[a1 - 1] === b[b1 - 1]) tail.push([--a1, --b1]);
		if (a0 < a1 && b0 < b1) {
			if ((a1 - a0) * (b1 - b0) <= 1000000) {
				for (const [i, j] of lcs(a.slice(a0, a1), b.slice(b0, b1))) pairs.push([a0 + i, b0 + j]);
			} else {
				const count = new Map();
				for (let i = a0; i < a1; i++) { const c = count.get(a[i]) || { a: 0, b: 0 }; c.a++; c.ai = i; count.set(a[i], c); }
				for (let j = b0; j < b1; j++) { const c = count.get(b[j]); if (c) { c.b++; c.bj = j; } }
				const unique = [...count.values()].filter(c => c.a === 1 && c.b === 1).sort((x, y) => x.ai - y.ai);
				// Longest increasing run of b positions keeps anchors in order.
				const piles = [], previous = new Map();
				for (const item of unique) {
					let low = 0, high = piles.length;
					while (low < high) { const mid = (low + high) >> 1; if (piles[mid].bj < item.bj) low = mid + 1; else high = mid; }
					if (low) previous.set(item, piles[low - 1]);
					piles[low] = item;
				}
				const anchors = [];
				for (let item = piles.at(-1); item; item = previous.get(item)) anchors.unshift(item);
				let ai = a0, bj = b0;
				for (const anchor of anchors) { solve(ai, anchor.ai, bj, anchor.bj); pairs.push([anchor.ai, anchor.bj]); ai = anchor.ai + 1; bj = anchor.bj + 1; }
				if (anchors.length) solve(ai, a1, bj, b1);
			}
		}
		pairs.push(...tail.reverse());
	};
	solve(0, a.length, 0, b.length);
	return pairs;
}

const tokens = text => text.match(/\s+|[\p{L}\p{N}$%]+(?:[.,'’-][\p{L}\p{N}]+)*|[^\s]/gu) || [];
export function wordDiff(before, after) {
	const a = tokens(before), b = tokens(after);
	const out = [];
	const push = (type, text) => { if (!text) return; const last = out.at(-1); if (last?.[0] === type) last[1] += text; else out.push([type, text]); };
	if (a.length * b.length > 4000000) return [['del', before], ['ins', after]];
	let i = 0, j = 0;
	for (const [x, y] of [...lcs(a.map(comparable), b.map(comparable)), [a.length, b.length]]) {
		push('del', a.slice(i, x).join('')); push('ins', b.slice(j, y).join(''));
		if (y < b.length) push('same', b[y]);
		i = x + 1; j = y + 1;
	}
	return out;
}

function similarity(a, b) {
	const words = text => comparable(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
	const left = words(a), right = words(b), count = new Map();
	if (!left.length || !right.length) return 0;
	for (const word of left) count.set(word, (count.get(word) || 0) + 1);
	let shared = 0;
	for (const word of right) if (count.get(word) > 0) { count.set(word, count.get(word) - 1); shared++; }
	return (2 * shared) / (left.length + right.length);
}

/** Compares two lists of paragraphs.
 * rows: { type: 'same'|'add'|'remove'|'change', text?, parts? } in reading order. */
export function diffParagraphs(before, after) {
	const rows = [];
	const region = (removed, added) => {
		let next = 0;
		for (const old of removed) {
			// Pair an edited paragraph with the next similar one, so the reader sees
			// the edited words rather than a whole paragraph out and another in.
			let match = -1;
			for (let k = next; k < Math.min(added.length, next + 12); k++) if (similarity(old, added[k]) >= 0.5) { match = k; break; }
			if (match < 0) { rows.push({ type: 'remove', text: old }); continue; }
			while (next < match) rows.push({ type: 'add', text: added[next++] });
			rows.push({ type: 'change', parts: wordDiff(old, added[next++]) });
		}
		while (next < added.length) rows.push({ type: 'add', text: added[next++] });
	};
	let i = 0, j = 0;
	for (const [x, y] of [...align(before.map(comparable), after.map(comparable)), [before.length, after.length]]) {
		region(before.slice(i, x), after.slice(j, y));
		if (y < after.length) rows.push({ type: 'same', text: after[y] });
		i = x + 1; j = y + 1;
	}
	const count = type => rows.filter(row => row.type === type).length;
	return { rows, added: count('add'), removed: count('remove'), changed: count('change'), identical: rows.every(row => row.type === 'same') };
}
