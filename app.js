import { checks, csv, FIELDS, MONEY, show, work } from "./agent.js";
import { chat, ModelError, PRESETS } from "./llm.js";
import { closer, LoadError, open } from "./load.js";
import { amount, date } from "./read.js";

const $ = (id) => document.getElementById(id), NS = "http://www.w3.org/2000/svg", calm = matchMedia("(prefers-reduced-motion:reduce)");
const el = (t, a = {}, ...kids) => { const n = document.createElement(t); for (const [k, v] of Object.entries(a)) k.startsWith("on") ? (n[k] = v) : v === true ? n.setAttribute(k, "") : v != null && v !== false && n.setAttribute(k, v); n.append(...kids.flat(9).filter((k) => k != null && k !== "")); return n; };
const sv = (t, a) => { const n = document.createElementNS(NS, t); for (const [k, v] of Object.entries(a)) n.setAttribute(k, v); return n; };
const pause = (ms) => new Promise((ok) => setTimeout(ok, calm.matches ? 0 : ms)), RESULT = { good: "Adds up", look: "Looked at", stop: "Has a mistake" };
let model = null, pages = [], data = null, state = "", queue = [], run = 0, list = [];
try { list = JSON.parse(localStorage.getItem("invoices") || "[]").filter((d) => d?.fields && Array.isArray(d.rows)); } catch { list = []; }
const store = () => { try { localStorage.setItem("invoices", JSON.stringify(list)); } catch { /* the list works without it */ } };

// ---- the paper ----
function paint(ps) { pages = ps; $("pages").replaceChildren(...ps.map((p) => { const s = sv("svg", { viewBox: `0 0 ${p.canvas.width} ${p.canvas.height}`, preserveAspectRatio: "none" }); p.svg = s; return el("div", { class: "pg" }, p.canvas, s); })); }
function mark(words, mood = "", keep = true) {
  for (const p of pages) for (const m of [...p.svg.children]) keep ? m.classList.add("old") : m.remove();
  const strokes = []; for (const w of words) { const l = strokes.at(-1); if (l && l.page === w.page && Math.abs(l.y - w.y) < w.h * 0.5 && w.x - l.x1 < w.h * 1.3 && w.x >= l.x0) { l.x1 = w.x + w.w; l.h = Math.max(l.h, w.h); } else strokes.push({ page: w.page, x0: w.x, x1: w.x + w.w, y: w.y, h: w.h }); }
  strokes.forEach((s, i) => { const y = s.y + s.h / 2, m = sv("path", { d: `M${s.x0 - 7} ${y + 1.5}L${s.x1 + 7} ${y - 1.5}`, pathLength: 1, "stroke-width": s.h * 1.45, class: mood }); m.style.animationDelay = `${Math.min(i * 70, 900)}ms`; pages[s.page]?.svg.append(m); });
  const f = strokes[0]; if (f && pages[f.page]) { const box = $("paper"), pg = pages[f.page].canvas.parentNode, top = pg.offsetTop + (f.y / pages[f.page].canvas.height) * pg.offsetHeight; if (top < box.scrollTop + 30 || top > box.scrollTop + box.clientHeight - 60) box.scrollTo({ top: top - box.clientHeight / 3, behavior: calm.matches ? "auto" : "smooth" }); }
}

// ---- the card ----
const text = (k) => { const v = data?.fields[k]?.value; return v == null ? "" : MONEY.has(k) ? show(v) : k === "date" || k === "due" ? new Date(v).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : v; };
function blank() { $("fields").replaceChildren(...FIELDS.map(([k, name]) => el("label", { "data-k": k, class: MONEY.has(k) ? "money" : "" }, name, el("input", { disabled: true, autocomplete: "off", spellcheck: "false", onfocus() { mark(data?.fields[k]?.words || [], "", false); }, onchange(e) { change(k, e.target.value); }, onkeydown(e) { if (e.key === "Enter") e.target.blur(); } })))); $("rows").replaceChildren(); $("checks").replaceChildren(); $("log").replaceChildren(); $("keep").disabled = true; $("hint").textContent = ""; }
const box = (k) => $("fields").querySelector(`[data-k="${k}"]`);
function put(k) { const b = box(k); if (!b) return; const i = b.lastElementChild, t = text(k); if (i.value === t) return; i.value = t; if (!calm.matches) { b.classList.add("new"); setTimeout(() => b.classList.remove("new"), 750); } }
function table() {
  const c = (r, k, i) => el("td", { class: "n", "data-c": `${i}.${k}` }, r[k] ? el("button", { type: "button", title: "Show it on the paper. Click twice to change it", onclick() { mark(r[k].words, "", false); }, ondblclick(e) { const td = e.currentTarget.parentNode, n = el("input", { value: r[k].value, size: 9, onblur() { const v = amount(n.value); if (v != null) { r[k].value = v; delete r[k].guess; } table(); verdict(); }, onkeydown(x) { if (x.key === "Enter") n.blur(); } }); td.replaceChildren(n); n.select(); } }, show(r[k].value)) : "");
  $("rows").replaceChildren(...(data.rows.length ? [el("thead", {}, el("tr", {}, el("th", {}, "What"), ...["Quantity", "Price", "Amount"].map((t) => el("th", { class: "n" }, t)))), el("tbody", {}, data.rows.map((r, i) => el("tr", { style: `animation-delay:${i * 90}ms` }, el("td", {}, r.text.value), c(r, "qty", i), c(r, "price", i), c(r, "amount", i))))] : []));
}
function change(k, v) {
  v = v.trim(); const x = v === "" ? null : MONEY.has(k) ? amount(v) : k === "date" || k === "due" ? date(v)?.iso ?? null : v;
  if (x == null) delete data.fields[k]; else data.fields[k] = { value: x, words: data.fields[k]?.words || [] };
  box(k).lastElementChild.value = text(k); verdict();
}
function verdict() {
  const c = checks(data, list); state = c.some((x) => x.ok === false) ? "stop" : c.some((x) => x.ok === null) ? "look" : "good";
  $("say").className = state; $("now").textContent = { good: "Everything adds up", look: "Please have a look at one thing", stop: "Something does not add up" }[state]; draw(c);
}
const at = (w) => { const [i, k] = w.split("."); return k ? data.rows[i][k] : data.fields[w]; };
function draw(c) {
  document.querySelectorAll("#fields .wrong,#fields .ask,#rows .wrong,#rows .ask").forEach((n) => n.classList.remove("wrong", "ask"));
  for (const x of c) if (!x.ok) for (const w of x.where) w.includes(".") ? $("rows").querySelector(`[data-c="${w}"]`)?.classList.add(x.ok === false ? "wrong" : "ask") : box(w)?.classList.add(x.ok === false ? "wrong" : "ask");
  $("checks").replaceChildren(...[...c].sort((a, b) => (a.ok === false ? 0 : a.ok === null ? 1 : 2) - (b.ok === false ? 0 : b.ok === null ? 1 : 2)).map((x, i) => { const s = sv("svg", { viewBox: "0 0 22 22", "aria-hidden": "true" }); s.append(sv("path", { d: x.ok ? "M6.500 11.500l3 3 6-7" : x.ok === false ? "M7.500 7.500l7 7M14.500 7.500l-7 7" : "M11 6v6M11 15.500v.1" })); return el("li", { class: x.ok ? "y" : x.ok === false ? "x" : "q", style: `animation-delay:${i * 80}ms` }, s, el("span", {}, x.text, x.guess ? el("button", { type: "button", onclick() { delete at(x.where[0]).guess; verdict(); } }, "It is right") : "")); }));
}
function say(t, mood) { const old = $("now").textContent; if (old && mood !== "first") { $("log").append(el("li", { class: $("now").dataset.mood || "" }, old)); while ($("log").children.length > 4) $("log").firstChild.remove(); } $("now").textContent = t; $("now").dataset.mood = mood === "first" ? "" : mood || ""; }

async function start(blob) {
  const me = ++run; data = null; state = ""; pages = []; blank(); $("pages").replaceChildren(); $("error").textContent = ""; $("hero").hidden = true; $("desk").hidden = false; $("other").hidden = false; $("now").textContent = ""; $("say").className = "reading"; say("I open the file", "first"); scrollTo({ top: 0 });
  const paper = $("paper"); paper.style.animation = "none"; void paper.offsetWidth; paper.style.animation = "";
  try {
    const got = await open(blob, (p) => { if (me === run) paint([...p]); }, () => { if (me === run) { say("This is a picture, so I read it letter by letter"); $("beam").hidden = false; } });
    if (me !== run) return; $("beam").hidden = false; await pause(got.photo ? 200 : 1000); $("beam").hidden = true;
    for await (const s of steps(got)) {
      if (me !== run) return;
      if (s.type === "end") { data = s.data; state = s.state; FIELDS.forEach(([k]) => put(k)); table(); draw(s.checks); say(s.text); $("say").className = s.state === "empty" ? "look" : s.state; if (s.state !== "stop") mark([]); break; }
      data = s.data || data; say(s.text, s.mood); mark(s.words, s.mood || ""); s.fields?.forEach(put); if (s.rows) table(); await pause(s.mood ? 1700 : 950);
    }
    document.querySelectorAll("#fields input").forEach((i) => { i.disabled = false; }); $("keep").disabled = state === "empty"; $("hint").textContent = queue.length ? `${queue.length} more to read` : "You can change every field.";
  } catch (e) { if (me !== run) return; $("beam").hidden = true; home(); $("error").textContent = e instanceof LoadError || e instanceof ModelError ? e.message : `This file could not be read (${e.message}).`; }
}
async function* steps(got) {
  const o = { photo: got.photo, before: list, reread: (w) => closer(got.pages, w) };
  if (model) try { yield* work(got.words, { ...o, model }); return; } catch (e) { if (!(e instanceof ModelError)) throw e; yield { type: "step", text: `${e.message} I go on with my own rules`, words: [], mood: "bad" }; }
  yield* work(got.words, o);
}
function home() { run++; queue = []; $("hero").hidden = false; $("desk").hidden = true; $("other").hidden = true; }
const next = () => { const f = queue.shift(); f ? start(f) : home(); };
const take = (files) => { queue = [...files]; if (queue.length) next(); };

// ---- the list ----
function ledger(fresh) {
  $("ledger").hidden = !list.length; const by = {}; for (const d of list) { const c = d.fields.currency?.value || ""; by[c] = (by[c] || 0) + (d.fields.total?.value || 0); }
  $("sum").textContent = `${list.length} invoice${list.length > 1 ? "s" : ""}, ${Object.entries(by).map(([c, n]) => `${c} ${show(Math.round(n * 100) / 100)}`).join(" and ")}`;
  const v = (d, k) => (d.fields[k]?.value == null ? "" : MONEY.has(k) ? show(d.fields[k].value) : d.fields[k].value);
  $("list").replaceChildren(...list.map((d, i) => { const tr = el("tr", { class: d === fresh ? "fresh" : null }, el("td", {}, el("b", {}, v(d, "vendor"))), el("td", {}, v(d, "number")), el("td", {}, v(d, "date")), el("td", {}, v(d, "due")), el("td", { class: "n" }, v(d, "tax")), el("td", { class: "n" }, el("b", {}, `${v(d, "currency")} ${v(d, "total")}`)), el("td", {}, el("span", { class: `tag ${d.state}` }, RESULT[d.state] || "")), el("td", {}, el("button", { type: "button", "aria-label": `Remove invoice ${v(d, "number")}`, onclick() { list.splice(i, 1); store(); ledger(); } }, "Remove"))); if (d === fresh) setTimeout(() => tr.classList.remove("fresh"), 900); return tr; }));
}
$("keep").onclick = async () => {
  const light = (c) => (c ? { value: c.value } : c), d = { state, fields: Object.fromEntries(Object.entries(data.fields).map(([k, c]) => [k, light(c)])), rows: data.rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, c]) => [k, light(c)]))) };
  $("keep").disabled = true; const from = $("paper").getBoundingClientRect(), pic = pages[0]?.canvas.toDataURL("image/jpeg", 0.5); list.push(d); store(); $("ledger").hidden = false; ledger(d);
  if (pic && !calm.matches) {
    const to = $("list").lastElementChild.getBoundingClientRect(), img = el("img", { class: "fly", src: pic, alt: "", style: `left:${from.left}px;top:${Math.max(0, from.top)}px;width:${from.width}px;height:${Math.min(from.height, innerHeight)}px;object-fit:cover;object-position:top` }); document.body.append(img); $("paper").style.visibility = "hidden";
    $("ledger").scrollIntoView({ block: "end", behavior: "smooth" });
    await img.animate([{ transform: "none", opacity: 1 }, { transform: "translateY(-26px) scale(.75) rotate(-5deg)", opacity: 1, offset: 0.35 }, { transform: `translate(${to.left - from.left}px,${Math.min(to.top, innerHeight - 90) - Math.max(0, from.top)}px) scale(.06) rotate(9deg)`, opacity: 0.4 }], { duration: 900, easing: "cubic-bezier(.45,0,.3,1)" }).finished; img.remove(); $("paper").style.visibility = "";
  }
  const more = queue.length; await pause(more ? 700 : 300); more ? next() : home();
};
const save = (t, name) => { const url = URL.createObjectURL(new Blob(["\ufeff" + t], { type: "text/csv" })); el("a", { href: url, download: name }).click(); setTimeout(() => URL.revokeObjectURL(url), 3000); };
$("csv").onclick = () => save(csv(list), "invoices.csv"); $("csv2").onclick = () => save(csv(list, true), "invoice-lines.csv");
let sure = 0; $("clear").onclick = (e) => { if (!sure) { e.target.textContent = "Click again to delete everything"; sure = setTimeout(() => { sure = 0; e.target.textContent = "Empty the list"; }, 3000); return; } clearTimeout(sure); sure = 0; e.target.textContent = "Empty the list"; list = []; store(); ledger(); };

// ---- files and settings ----
$("file").onchange = (e) => { take(e.target.files); e.target.value = ""; }; $("other").onclick = () => { home(); $("file").focus(); };
addEventListener("dragover", (e) => { e.preventDefault(); $("drop").classList.add("over"); }); addEventListener("dragleave", () => $("drop").classList.remove("over")); addEventListener("drop", (e) => { e.preventDefault(); $("drop").classList.remove("over"); take(e.dataTransfer.files); });
document.querySelectorAll("[data-s]").forEach((b) => { b.onclick = async () => { const r = await fetch(`samples/${b.dataset.s}`), blob = await r.blob(); take([new File([blob], b.dataset.s, { type: b.dataset.s.endsWith("pdf") ? "application/pdf" : "image/jpeg" })]); }; });
for (const [k, p] of Object.entries(PRESETS)) $("preset").append(el("option", { value: k }, p.label));
const typed = () => ({ base: $("base").value.trim(), model: $("mname").value.trim(), key: $("key").value.trim() });
$("preset").onchange = () => { const p = PRESETS[$("preset").value]; $("model").hidden = $("try").hidden = !p; $("tryout").textContent = ""; if (p) { $("base").value = p.base; $("mname").value = p.model; $("keyrow").hidden = !p.key; $("key").value = ""; } };
$("who").onclick = () => { $("tryout").textContent = ""; $("settings").showModal(); };
$("try").onclick = async () => { $("tryout").textContent = "Asking the model"; try { await chat(typed(), [{ role: "user", content: "Answer with the word ready." }]); $("tryout").textContent = "It works"; } catch (e) { $("tryout").textContent = e.message; } };
$("settings").onclose = () => { if ($("settings").returnValue !== "ok") return; model = $("preset").value ? typed() : null; $("who").querySelector("b").textContent = model ? model.model || "model" : "built-in rules"; };
ledger();
