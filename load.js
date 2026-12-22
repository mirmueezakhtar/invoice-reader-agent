// Turns a PDF or a picture into canvases and words. The libraries are loaded only when they are needed.
let worker, lib;
const here = (p) => new URL(p, import.meta.url).href;
export class LoadError extends Error {}

async function ocr() {
  if (!worker) {
    worker = (async () => { const { createWorker } = (await import("./vendor/tesseract.esm.min.js")).default; return createWorker("eng", 1, { workerPath: here("vendor/worker.min.js"), corePath: here("vendor"), langPath: here("vendor"), workerBlobURL: false, cacheMethod: "none" }); })();
    worker.catch(() => { worker = null; });
  }
  return worker;
}
async function read(canvas, page) {
  const w = await ocr(); await w.setParameters({ tessedit_char_whitelist: "", tessedit_pageseg_mode: "11" });
  const { data } = await w.recognize(canvas, {}, { blocks: true, text: false }), out = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs) for (const l of p.lines) for (const x of l.words) if (x.confidence > 25 && /[\p{L}\p{N}]/u.test(x.text)) out.push({ text: x.text.replace(/^[|_[\]]+|[|_[\]]+$/g, ""), x: x.bbox.x0, y: x.bbox.y0, w: x.bbox.x1 - x.bbox.x0, h: x.bbox.y1 - x.bbox.y0, page, conf: x.confidence });
  return out.filter((x) => x.text);
}
// The second look: only these numbers, three times as large.
export async function closer(pages, words) {
  const p = pages[words[0].page].canvas, x0 = Math.min(...words.map((w) => w.x)) - 9, y0 = Math.min(...words.map((w) => w.y)) - 8, x1 = Math.max(...words.map((w) => w.x + w.w)) + 9, y1 = Math.max(...words.map((w) => w.y + w.h)) + 8;
  const c = document.createElement("canvas"); c.width = (x1 - x0) * 3; c.height = (y1 - y0) * 3; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = "high"; g.drawImage(p, x0, y0, x1 - x0, y1 - y0, 0, 0, c.width, c.height);
  const w = await ocr(); await w.setParameters({ tessedit_char_whitelist: "0123456789.,", tessedit_pageseg_mode: "7" });
  const text = (await w.recognize(c)).data.text.trim(); if (text) return text;
  await w.setParameters({ tessedit_pageseg_mode: "10" }); return (await w.recognize(c)).data.text.trim();      // maybe a single digit
}

const canvasOf = (w, h) => { const c = document.createElement("canvas"); c.width = Math.round(w); c.height = Math.round(h); const g = c.getContext("2d", { willReadFrequently: true }); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); return [c, g]; };

export async function open(blob, onpage, onread) {
  const pages = []; let words = [], photo = false;
  if (blob.type === "application/pdf" || /\.pdf$/i.test(blob.name || "")) {
    if (!lib) { lib = await import("./vendor/pdf.min.mjs"); lib.GlobalWorkerOptions.workerSrc = here("vendor/pdf.worker.min.mjs"); }
    let pdf; try { pdf = await lib.getDocument({ data: await blob.arrayBuffer(), isEvalSupported: false }).promise; } catch (e) { throw new LoadError(e.name === "PasswordException" ? "This PDF has a password. Save a copy without it first." : "This PDF is damaged and can not be opened."); }
    for (let n = 1; n <= Math.min(pdf.numPages, 5); n++) {
      const page = await pdf.getPage(n), v0 = page.getViewport({ scale: 1 }), view = page.getViewport({ scale: 1500 / v0.width }), [c, g] = canvasOf(view.width, view.height);
      await page.render({ canvasContext: g, canvas: c, viewport: view }).promise; pages.push({ canvas: c }); onpage(pages);
      const text = await page.getTextContent(); let got = [];
      for (const it of text.items) {
        if (!it.str?.trim()) continue; const [, , , , x, y] = lib.Util.transform(view.transform, it.transform), h = Math.hypot(it.transform[2], it.transform[3]) * view.scale, w = it.width * view.scale;
        for (const m of it.str.matchAll(/\S+/g)) got.push({ text: m[0], x: x + (w * m.index) / it.str.length, y: y - h * 0.8, w: (w * m[0].length) / it.str.length, h: h * 0.95, page: n - 1, conf: 100 });
      }
      if (got.length < 5) { photo = true; onread(); got = await read(c, n - 1); }
      words = words.concat(got);
    }
  } else {
    let bmp; try { bmp = await createImageBitmap(blob, { imageOrientation: "from-image" }); } catch { throw new LoadError("This is no picture that the browser can open. Use JPG, PNG or PDF."); }
    const s = Math.min(2, Math.max(0.2, 1700 / bmp.width), 2600 / bmp.height), [c, g] = canvasOf(bmp.width * s, bmp.height * s); g.imageSmoothingQuality = "high"; g.drawImage(bmp, 0, 0, c.width, c.height);
    pages.push({ canvas: c }); onpage(pages); photo = true; onread(); words = await read(c, 0);
  }
  return { pages, words, photo };
}
