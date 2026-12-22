// Finds the fields of an invoice in a list of words with their place on the page: {text, x, y, w, h, page, conf}

export function amount(text) {
  let s = String(text).replace(/(?<=\d)[oO]|[oO](?=[\d.,])/g, "0").replace(/\/-+$|=$/g, "");
  s = s.replace(/^(?:rs\.?|pkr|usd|eur|gbp|aed|inr|[$€£₹])\s*/i, "").replace(/\s*(?:pkr|usd|eur|gbp|aed|[$€£₹])$/i, "");
  const minus = /^\(.*\)$|^-/.test(s); s = s.replace(/[()\s-]/g, "");
  if (!/^\d[\d.,']*$/.test(s)) return null;
  const last = Math.max(s.lastIndexOf("."), s.lastIndexOf(",")), tail = last < 0 ? 0 : s.length - last - 1;
  // "1,234" and "1.234" are thousands, "1,23" and "1.2345" are not
  const cents = last >= 0 && (tail !== 3 || (s.includes(".") && s.includes(",") && s[last] !== s.match(/[.,]/)[0]));
  const n = cents ? Number(s.slice(0, last).replace(/\D/g, "") + "." + s.slice(last + 1).replace(/\D/g, "")) : Number(s.replace(/\D/g, ""));
  return Number.isFinite(n) ? (minus ? -n : n) : null;
}
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
export function date(text) {
  const s = String(text).trim().toLowerCase(); let m, y, mo, d, unsure = false;
  if ((m = s.match(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/))) [, y, mo, d] = m;
  else if ((m = s.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/))) { [, d, mo, y] = m; if (Number(mo) > 12) [d, mo] = [mo, d]; else unsure = Number(d) <= 12 && d !== mo; }
  else if ((m = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?[ -]?([a-z]{3})[a-z]*\.?,?[ -]?(\d{2,4})\b/))) { [, d, mo, y] = m; mo = MONTHS.indexOf(mo) + 1; }
  else if ((m = s.match(/\b([a-z]{3})[a-z]*\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})\b/))) { [, mo, d, y] = m; mo = MONTHS.indexOf(mo) + 1; }
  else return null;
  y = Number(y) < 100 ? 2000 + Number(y) : Number(y);
  const t = new Date(Date.UTC(y, mo - 1, d)); if (!mo || t.getUTCMonth() !== mo - 1 || y < 1990 || y > 2100) return null;
  return { iso: t.toISOString().slice(0, 10), unsure };
}

// Words of one line, also when the photo is a little bit tilted.
export function lines(words) {
  const out = [];
  for (const w of [...words].sort((a, b) => a.page - b.page || a.x - b.x)) {
    const mid = w.y + w.h / 2; let best = null, near = Infinity;
    for (const l of out) { if (l.page !== w.page) continue; const e = l.words.at(-1), gap = Math.abs(e.y + e.h / 2 - mid), limit = Math.min(e.h, w.h) * 0.6 + Math.max(0, w.x - e.x - e.w) * 0.013; if (gap < limit && gap < near) { best = l; near = gap; } }
    best ? best.words.push(w) : out.push({ page: w.page, words: [w] });
  }
  for (const l of out) { l.y = Math.min(...l.words.map((w) => w.y)); l.text = l.words.map((w) => w.text).join(" "); l.h = Math.max(...l.words.map((w) => w.h)); }
  return out.sort((a, b) => a.page - b.page || a.y - b.y);
}
// Pieces of a line that stand apart from each other.
export function pieces(l) {
  const out = []; for (const w of l.words) { const p = out.at(-1), e = p?.at(-1); if (e && w.x - e.x - e.w < l.h * 1.15) p.push(w); else out.push([w]); }
  return out.map((ws) => ({ words: ws, text: ws.map((w) => w.text).join(" "), x: ws[0].x, end: ws.at(-1).x + ws.at(-1).w, y: ws[0].y, h: Math.max(...ws.map((w) => w.h)) }));
}

const LABEL = {
  number: /^(?:(?:tax )?invoice|bill|inv)\s*(?:no|number|num|#|id)\b\.?|^invoice\s*#/i, due: /^(?:due date|payment due|due|pay by)\b/i, date: /^(?:(?:invoice|bill|issue) date|date(?: of issue)?|dated|issued)\b/i,
  tax_id: /^(?:ntn|strn|gst(?:in)?|vat|tax)\s*(?:reg\.?|registration)?\s*(?:no|number|id)?\b\.?(?!.*%)/i,
};
const SUM = { subtotal: /^(?:sub\s*-?\s*total|net (?:amount|total)|total before tax)\b/i, discount: /^(?:less\s+)?discount\b/i, shipping: /^(?:shipping|delivery|freight|carriage|postage)\b/i, tax: /^(?:sales tax|gst|vat|tax|income tax|service tax)\b/i, total: /^(?:grand total|total (?:amount|due|payable)|amount due|balance due|total)\b/i };
const HEAD = { text: /^(?:description|item|items|particulars?|product|details|service)$/i, qty: /^(?:qty|quantity|qnty|hours|units?|pcs)\.?$/i, price: /^(?:unit price|price|rate|unit cost|cost)$/i, amount: /^(?:amount|total|line total|value)$/i };
const hit = (value, words) => ({ value, words });
const money = (ws) => { for (let i = ws.length - 1; i >= 0; i--) { const n = amount(ws[i].text); if (n != null && !/%$/.test(ws[i].text)) return hit(n, [ws[i]]); } return null; };

export function extract(words) {
  const all = lines(words), f = {}, rows = [], cut = all.map(pieces);
  // value: rest of the piece, then the next piece in the line, then the piece below
  const after = (i, j, rx, ok) => {
    const p = cut[i][j], rest = p.text.replace(rx, "").replace(/^[\s:#.-]+/, "").trim();
    if (rest && ok(rest)) { const keep = []; let t = ""; for (const w of [...p.words].reverse()) { if (!rest.includes(w.text.replace(/^[:#]+/, "")) || t.length >= rest.length) break; keep.unshift(w); t = w.text + t; } return hit(rest, keep.length ? keep : p.words); }
    const next = cut[i][j + 1]; if (!rest && next && ok(next.text)) return hit(next.text.replace(/^[:#\s]+/, ""), next.words);
    const under = cut[i + 1]?.find((q) => q.x < p.end && q.end > p.x); if (!rest && under && under.y - p.y < p.h * 4 && ok(under.text)) return hit(under.text, under.words);
    return null;
  };
  // the header of the table: a line with at least two names of columns
  let top = -1, cols = null;
  for (let i = 0; i < cut.length && top < 0; i++) {
    const c = {}; for (const p of cut[i]) for (const [k, rx] of Object.entries(HEAD)) if (!c[k] && rx.test(p.text.trim())) { c[k] = p; break; }
    if (Object.keys(c).length >= 2 && (c.amount || c.price)) { top = i; cols = c; }
  }
  let end = cut.length;
  for (let i = top + 1; i < cut.length; i++) if (cut[i].some((p) => SUM.subtotal.test(p.text) || SUM.total.test(p.text))) { end = i; break; }
  if (top >= 0) for (let i = top + 1; i < end; i++) {
    const nums = [], names = [];
    for (const p of cut[i]) (amount(p.text) != null && (!cols.text || p.x > cols.text.x + cols.text.h * 3) ? nums : names).push(p);
    if (!nums.length) { const last = rows.at(-1); if (last && names.length === 1 && Math.abs(names[0].x - last.text.words[0]?.x) < names[0].h && cut[i][0].y - last.y < names[0].h * 2.4) { last.text.value += " " + names[0].text; last.text.words.push(...names[0].words); last.y = cut[i][0].y; } continue; }
    const row = { text: hit(names.map((p) => p.text).join(" "), names.flatMap((p) => p.words)), y: cut[i][0].y };
    for (const p of nums) { let best = null, near = Infinity; for (const k of ["qty", "price", "amount"]) if (cols[k] && !row[k]) { const g = Math.min(Math.abs(p.end - cols[k].end), Math.abs(p.x - cols[k].x)); if (g < near) { near = g; best = k; } } if (best) row[best] = hit(amount(p.text), p.words); }
    if (row.text.value || row.amount) rows.push(row);
  }
  for (let i = 0; i < cut.length; i++) for (let j = 0; j < cut[i].length; j++) {
    const p = cut[i][j], t = p.text.trim();
    if (i < (top < 0 ? cut.length : top)) {
      if (!f.number && LABEL.number.test(t)) f.number = after(i, j, LABEL.number, (v) => /\d/.test(v) && v.length < 30);
      else if (!f.due && LABEL.due.test(t)) f.due = after(i, j, LABEL.due, (v) => date(v));
      else if (!f.date && LABEL.date.test(t)) f.date = after(i, j, LABEL.date, (v) => date(v));
      else if (!f.tax_id && LABEL.tax_id.test(t)) f.tax_id = after(i, j, LABEL.tax_id, (v) => /\d{5}/.test(v.replace(/\D/g, "")));
      else if (!f.customer && /^(?:bill(?:ed)? to|customer|client|sold to|invoice to|m\/s)\b/i.test(t)) f.customer = after(i, j, /^(?:bill(?:ed)? to|customer|client|sold to|invoice to|m\/s)\b/i, (v) => /[a-z]{2}/i.test(v));
    }
    if (i > top) for (const [k, rx] of Object.entries(SUM)) if (rx.test(t)) {
      const m = money([...p.words.slice(1), ...cut[i].slice(j + 1).flatMap((q) => q.words)]);
      if (m && (!f[k] || k === "total")) { f[k] = m; if (k === "tax") { const r = all[i].text.match(/(\d+(?:\.\d+)?)\s*%/); if (r) f.rate = hit(Number(r[1]), []); } }
      break;
    }
  }
  for (const k of ["date", "due"]) if (f[k]) { const d = date(f[k].value); f[k] = { ...f[k], value: d.iso, unsure: d.unsure }; }
  // the sender: the tallest text near the top that is no word for "invoice"
  const names = cut.slice(0, top < 0 ? 8 : top).flat().filter((p) => /[a-z]{3}/i.test(p.text) && !/^(?:tax |sales )?(?:invoice|bill|receipt)\b/i.test(p.text) && !Object.values(LABEL).some((rx) => rx.test(p.text)));
  const best = names.sort((a, b) => b.h - a.h || a.y - b.y)[0]; if (best) f.vendor = hit(best.text, best.words);
  const cur = all.map((l) => l.text).join(" ").match(/\bPKR\b|\bRs\.?(?=\s|\d)|\bUSD\b|\bEUR\b|\bGBP\b|\bAED\b|\bINR\b|[$€£₹]/);
  if (cur) f.currency = hit({ Rs: "PKR", "Rs.": "PKR", $: "USD", "€": "EUR", "£": "GBP", "₹": "INR" }[cur[0]] || cur[0], []);
  return { fields: f, rows: rows.map(({ y, ...r }) => r) };
}
