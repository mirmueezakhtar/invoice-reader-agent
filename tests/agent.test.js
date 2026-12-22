import assert from "node:assert/strict";
import { test } from "node:test";
import { askModel, checks, csv, repairs, work } from "../agent.js";
import { amount, date, extract, lines } from "../read.js";

// a page from text: every letter is 8 wide, a line is 20 high
const page = (t, tilt = 0) => t.split("\n").flatMap((l, i) => [...l.matchAll(/\S+/g)].map((m) => ({ text: m[0], x: m.index * 8, y: i * 26 + m.index * 8 * tilt, w: m[0].length * 8, h: i === 0 ? 24 : 12, page: 0, conf: 95 })));
const A = `Neem Stationers                          INVOICE
Shop 14, Lahore                Invoice No.      NS-2041
NTN: 1234567-8                 Date         12 Dec 2026
                               Due date     11 Jan 2027
Bill to
Margalla School

Description                  Qty    Unit price      Amount
A4 paper, box of 5            12      3,250.00   39,000.00
Markers, set of 4             30        480.00   14,400.00
  black and blue
Subtotal                                         53,400.00
Sales tax 18%                                     9,612.00
Total                                       Rs. 63,012.00`;
const run = async (w, o) => { const l = []; for await (const s of work(w, o)) l.push(s); return l; };
const values = (d) => Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, v.value]));

test("reads all fields and lines", () => {
  const d = extract(page(A));
  assert.deepEqual(values(d), { vendor: "Neem Stationers", number: "NS-2041", tax_id: "1234567-8", date: "2026-12-12", due: "2027-01-11", customer: "Margalla School", subtotal: 53400, tax: 9612, rate: 18, total: 63012, currency: "PKR" });
  assert.deepEqual(d.rows.map((r) => [r.text.value, r.qty.value, r.price.value, r.amount.value]), [["A4 paper, box of 5", 12, 3250, 39000], ["Markers, set of 4", 30, 480, 14400]].map((r, i) => (i ? [r[0], ...r.slice(1)] : r)));
  assert.deepEqual(d.fields.number.words.map((w) => w.text), ["NS-2041"]);
  assert.ok(checks(d).every((c) => c.ok));
});

test("a tilted photo keeps its lines", () => {
  assert.equal(lines(page(A, 0.012)).length, lines(page(A)).length);
  assert.equal(extract(page(A, 0.012)).fields.total.value, 63012);
});

test("other labels, dollars, and values below the label", () => {
  const d = extract(page(`Acme Ltd\nInvoice #        Date of issue      Payment due\nA-77             03/04/2026         2026-05-01\nItem          Rate     Amount\nHosting      $20.00    $20.00\nAmount due             $20.00`));
  assert.equal(d.fields.number.value, "A-77"); assert.equal(d.fields.date.value, "2026-04-03"); assert.equal(d.fields.date.unsure, true); assert.equal(d.fields.due.value, "2026-05-01"); assert.equal(d.fields.currency.value, "USD"); assert.equal(d.fields.total.value, 20);
  assert.ok(checks(d).some((c) => c.ok === null && /two ways/.test(c.text)));
});

test("numbers and dates", () => {
  for (const [t, n] of [["1,234.50", 1234.5], ["1.234,50", 1234.5], ["1,234", 1234], ["Rs.1,2O0/-", 1200], ["12.5", 12.5], ["1,00,000", 100000], ["(50.00)", -50], ["$9", 9], ["1.250.000", 1250000], ["A4", null], ["3/29", null], ["", null]]) assert.equal(amount(t), n, t);
  for (const [t, d] of [["12 Dec 2026", "2026-12-12"], ["Dec 3, 2026", "2026-12-03"], ["25/12/26", "2026-12-25"], ["12/25/2026", "2026-12-25"], ["31/02/2026", undefined], ["NS-2041", undefined]]) assert.equal(date(t)?.iso, d, t);
});

test("a wrong total in a PDF is reported and never changed", async () => {
  const end = (await run(page(A.replace("63,012", "73,012")))).at(-1);
  assert.equal(end.state, "stop"); assert.equal(end.data.fields.total.value, 73012);
  assert.ok(end.checks.some((c) => /should be 63,012, but the invoice says 73,012/.test(c.text)));
});

test("in a photo the agent looks again at the number in question", async () => {
  const steps = await run(page(A.replace("14,400", "14,900")), { photo: true, reread: async (w) => (w[0].text === "14,900.00" ? "14,400.00" : w[0].text) }), end = steps.at(-1);
  assert.equal(end.state, "good"); assert.equal(end.data.rows[1].amount.value, 14400); assert.ok(steps.some((s) => /looked again/.test(s.text)));
});

test("without a second look it repairs only what has one solution, and says so", async () => {
  const end = (await run(page(A.replace("39,000", "89,000")), { photo: true })).at(-1);
  assert.equal(end.data.rows[0].amount.value, 39000); assert.equal(end.state, "look");
  const d = extract(page(A.replace("63,012", "99,999"))); assert.equal(repairs(d).length, 0);
});

test("a missing number in a photo is read again or calculated", async () => {
  const t = A.replace("Markers, set of 4             30 ", "Markers, set of 4                "), seen = (await run(page(t), { photo: true, reread: async () => "30" })).at(-1), not = (await run(page(t), { photo: true, reread: async () => "" })).at(-1);
  assert.equal(seen.data.rows[1].qty.value, 30); assert.equal(seen.state, "good"); assert.equal(not.data.rows[1].qty.value, 30); assert.equal(not.state, "look");
  assert.equal((await run(page(t))).at(-1).data.rows[1].qty, undefined);
});

test("finds an invoice that is already in the list", async () => {
  const d = extract(page(A)), end = (await run(page(A), { before: [d] })).at(-1);
  assert.equal(end.state, "stop"); assert.match(end.checks.at(-1).text, /already in your list/);
});

test("empty page and page without a table", async () => {
  assert.equal((await run([])).at(-1).state, "empty");
  assert.equal((await run(page("hello world\nthis is a letter"))).at(-1).state, "look");
});

test("a model may only use what stands on the paper", async () => {
  const chatter = async () => ({ message: { content: JSON.stringify({ vendor: "Neem Stationers", number: "FAKE-1", total: 63012, subtotal: 1, date: "2026-12-12", rows: [{ text: "Markers, set of 4", qty: 30, price: 480, amount: 777 }] }) } });
  const d = await askModel({}, page(A), { chatter });
  assert.equal(d.fields.vendor.value, "Neem Stationers"); assert.equal(d.fields.total.value, 63012); assert.equal(d.fields.number, undefined); assert.equal(d.fields.subtotal, undefined); assert.equal(d.rows[0].amount, undefined); assert.equal(d.rows[0].price.value, 480);
  const lazy = async () => ({ message: { content: JSON.stringify({ subtotal: 53400, total: 63012, tax: 9612, rows: [{ text: "Markers, set of 4", qty: 30, price: 480, amount: 14400 }] }) } });
  assert.equal((await run(page(A), { model: {}, chatter: lazy })).at(-1).data.rows.length, 2);
  assert.equal((await run(page(A), { model: {}, chatter: async () => ({ message: { content: "no" } }) })).at(-1).state, "good");
});

test("csv for a spreadsheet", () => {
  const d = { ...extract(page(A)), state: "good" }; d.fields.vendor.value = '=cmd("x")';
  assert.match(csv([d]), /^vendor,number,.*\r\n"'=cmd\(""x""\)",NS-2041,2026-12-12/);
  assert.equal(csv([d], true).trim().split("\r\n").length, 3);
});
