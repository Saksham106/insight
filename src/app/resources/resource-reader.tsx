"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Minus, Plus, X } from "lucide-react";
import type { PDFDocumentProxy, PDFDocumentLoadingTask, RenderTask } from "pdfjs-dist";
import { openReaderKeys, readerWindow, type Resource } from "@/lib/resources";
import jumps from "@/lib/trig-jumps.json";
import ratios from "@/lib/page-ratios.json";
import css from "./reader.module.css";

type Sheet = { title: string; rows: ([string, string?] | null)[][] };
type Props = { item: Resource; related: Resource[]; close: () => void; select: (key: string) => void };
const engine = () => import("pdfjs-dist/legacy/build/pdf.mjs");
const cover = (item: Resource) => `/reader-covers/${item.key}.webp`;
const endpoint = (item: Resource) => `/api/resources?paper=${item.key}`;

export function warmReader(item: Resource) {
  if (item.format === "XLSX") return;
  const preview = new Image();
  preview.src = cover(item);
  void engine().catch(() => undefined);
}

async function signedView(item: Resource, signal: AbortSignal): Promise<string> {
  const result = await fetch(`${endpoint(item)}&view=1`, { signal });
  if (!result.ok) throw new Error("Document unavailable");
  return (await result.json()).url;
}

function Workbook({ item }: { item: Resource }) {
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    signedView(item, signal).then(url => fetch(url, { signal })).then(async res => {
      if (!res.ok) throw new Error();
      setSheets(await res.json());
    }).catch(() => { if (!signal.aborted) setError(true); });
    return () => controller.abort();
  }, [item]);
  if (!sheets.length) return <p role="status">{error ? "Preview unavailable. Download the workbook above." : "Opening workbook…"}</p>;
  return <>
    <div className={css.tools}>
      <select aria-label="Worksheet" value={index} onChange={e => setIndex(Number(e.target.value))}>
        {sheets.map((sheet, i) => <option key={sheet.title} value={i}>{sheet.title}</option>)}
      </select>
    </div>
    <div className={css.viewport} key={index}>
      <table aria-label={sheets[index].title}><tbody>{sheets[index].rows.map((row, i) => <tr key={i}>
        {row.map((cell, j) => <td key={j}>{cell?.[1]?.startsWith("https://") ? <a href={cell[1]} rel="noreferrer">{cell[0]}</a> : cell?.[0]}</td>)}
      </tr>)}</tbody></table>
    </div>
  </>;
}

function SheetCanvas({ pdf, item, page }: { pdf?: PDFDocumentProxy; item: Resource; page: number }) {
  const holder = useRef<HTMLDivElement>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const root = holder.current;
    if (!pdf || !root) return;
    let stopped = false;
    let render: RenderTask | undefined;
    async function paint() {
      const sheet = await pdf!.getPage(page);
      if (stopped) return;
      const original = sheet.getViewport({ scale: 1 });
      const target = Math.min(2200, Math.max(1000, window.innerWidth * 2));
      const scale = Math.min(target / original.width, 2900 / original.height);
      const size = sheet.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(size.width);
      canvas.height = Math.ceil(size.height);
      canvas.setAttribute("aria-label", `${item.title}, page ${page}`);
      render = sheet.render({ canvas, viewport: size });
      await render.promise;
      if (!stopped) {
        canvas.dataset.rendered = String(page);
        root!.replaceChildren(canvas);
        sheet.cleanup();
      }
    }
    // Rapid wheel and scrollbar jumps should not queue hundreds of renders.
    const timer = window.setTimeout(() => {
      void paint().catch(() => { if (!stopped) setError(true); });
    }, page === 1 ? 0 : 75);
    return () => { stopped = true; clearTimeout(timer); render?.cancel(); root.replaceChildren(); };
  }, [item, pdf, page]);

  return <>
    <div ref={holder} className={css.canvas} />
    {page === 1 ? /* eslint-disable-next-line @next/next/no-img-element */
      <img src={cover(item)} alt={`${item.title} · first page`} fetchPriority="high" />
      : <p>{error ? `Couldn’t render page ${page}.` : `Opening page ${page}…`}</p>}
  </>;
}

function PdfReader({ item, active }: { item: Resource; active: boolean }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [visible, setVisible] = useState({ page: 1, first: 1, last: 1 });
  const { page } = visible;
  const entries = jumps[item.key as keyof typeof jumps];
  const current = entries?.findLast(entry => entry.page <= page);
  const [zoom, setZoom] = useState(100);
  const [error, setError] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);


  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let task: PDFDocumentLoadingTask | undefined;
    const fail = () => { if (!signal.aborted) setError(true); };
    async function open() {
      const [module, url] = await Promise.all([engine(), signedView(item, signal)]);
      if (signal.aborted) return;
      const assets = `${location.origin}/pdfjs/${module.version}/`;
      module.GlobalWorkerOptions.workerSrc = `${assets}worker.mjs`;
      // Storage supports byte ranges, but its CORS headers hide Accept-Ranges.
      // Request only the chunks needed to render the chosen page.
      const range = new module.PDFDataRangeTransport(item.bytes, null);
      // Slide decks have scattered resources; avoid dozens of small round trips.
      const chunkSize = item.key.startsWith("econ-") ? 1048576 : 262144;
      range.requestDataRange = async (begin, end) => {
        try {
          const res = await fetch(url, { signal, headers: { Range: `bytes=${begin}-${end - 1}` } });
          if (!res.ok) throw new Error();
          const data = new Uint8Array(await res.arrayBuffer());
          const part = res.status === 200 ? data.slice(begin, end) : data;
          if (part.length !== end - begin) throw new Error();
          if (!signal.aborted) range.onDataRange(begin, part);
        } catch { fail(); }
      };
      task = module.getDocument({ range, rangeChunkSize: chunkSize, disableAutoFetch: true, disableStream: true,
        cMapUrl: `${assets}cmaps/`, cMapPacked: true, standardFontDataUrl: `${assets}standard_fonts/`, wasmUrl: `${assets}wasm/` });
      const doc = await task.promise;
      if (doc.numPages !== item.pages) throw new Error();
      if (!signal.aborted) setPdf(doc);
    }
    void open().catch(fail);
    return () => { controller.abort(); void task?.destroy().catch(() => undefined); };
  }, [item]);

  // Reserve every page at its real aspect ratio. Only paint the visible window
  // plus a neighbor on each side, even in the 306-page paper.
  const sizes = useMemo(() => {
    const runs = (ratios as Record<string, number[][]>)[item.key];
    return runs.flatMap(([count, ratio]) => Array<number>(count).fill(ratio));
  }, [item.key]);
  const offsets = useRef<number[]>([0]);
  const anchor = useRef({ index: 0, fraction: 0 });
  const stack = useRef<HTMLDivElement>(null);
  const track = useCallback(() => {
    const view = viewport.current;
    if (!view?.clientHeight || !active) return;
    const starts = offsets.current;
    const next = readerWindow(starts, view.scrollTop, view.clientHeight);
    const index = next.page - 1;
    const span = (starts[index + 1] ?? stack.current!.offsetHeight) - starts[index];
    anchor.current = { index, fraction: (view.scrollTop - starts[index]) / Math.max(1, span) };
    setVisible(prev => prev.page === next.page && prev.first === next.first && prev.last === next.last ? prev : next);
  }, [active]);

  useLayoutEffect(() => {
    const view = viewport.current!;
    const list = stack.current!;
    if (!active) return;
    function measure() {
      if (!list.offsetWidth || !view.clientHeight) return;
      const starts = Array.from(list.children, el => (el as HTMLElement).offsetTop);
      offsets.current = starts;
      // A short final slide should be reachable at the top, too.
      const last = list.lastElementChild as HTMLElement;
      view.style.paddingBottom = `${Math.max(16, view.clientHeight - last.offsetHeight)}px`;
      const { index, fraction } = anchor.current;
      const span = (starts[index + 1] ?? list.offsetHeight) - starts[index];
      view.scrollTop = starts[index] + fraction * span;
      track();
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(view);
    observer.observe(list);
    return () => observer.disconnect();
  }, [active, track, zoom]);

  const go = useCallback((number: number) => {
    const view = viewport.current;
    const top = offsets.current[number - 1];
    if (view && top !== undefined) {
      view.scrollTo({ top, left: 0 });
      track();
    }
  }, [track]);

  useEffect(() => {
    if (!active) return;
    function key(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.altKey || e.metaKey || e.ctrlKey) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        go(page + (e.key === "ArrowRight" ? 1 : -1));
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [active, go, page]);

  return <>
    <div className={css.tools}>
      <button aria-label="Previous page" disabled={page === 1} onClick={() => go(page - 1)}><ChevronLeft /></button>
      <form onSubmit={e => { e.preventDefault(); (e.currentTarget.elements.namedItem("page") as HTMLInputElement).blur(); }}>
        <input key={page} name="page" aria-label="Page number" inputMode="numeric" defaultValue={page}
          onFocus={e => e.currentTarget.select()} onBlur={e => {
            const n = Number(e.currentTarget.value);
            const next = Number.isInteger(n) && n > 0 && n <= item.pages ? n : page;
            e.currentTarget.value = String(next);
            if (next !== page) go(next);
          }} /> / {item.pages}
      </form>
      <button aria-label="Next page" disabled={page === item.pages} onClick={() => go(page + 1)}><ChevronRight /></button>
      <span className={css.divider} />
      <button aria-label="Zoom out" disabled={zoom <= 50} onClick={() => setZoom(zoom - 25)}><Minus /></button>
      <button aria-label="Fit width" onClick={() => setZoom(100)}>{zoom}%</button>
      <button aria-label="Zoom in" disabled={zoom >= 300} onClick={() => setZoom(zoom + 25)}><Plus /></button>
    </div>
    {entries && <div className={css.jump}>
      <select aria-label="Jump to question" value={current?.page ?? 1} onChange={event => go(Number(event.target.value))}>
        <option value={1}>Index · Jump to question</option>
        {entries.map(q => <option key={q.id} value={q.page}>{q.id} · {q.topic} · {q.level}</option>)}
      </select>
      {current && <button onClick={() => go(page < current.solution ? current.solution : current.page)}>
        {page < current.solution ? "Solution" : "Question"}
      </button>}
    </div>}
    {error && <p role="alert">Couldn’t load the full preview. Reopen the file or download it above.</p>}
    <div ref={viewport} className={css.viewport} onScroll={track} tabIndex={0} role="region" aria-label="Document pages">
      <div className={css.stack} ref={stack} style={{ width: `${zoom}%`, maxWidth: `${zoom * 10}px` }}>
        {sizes.map((ratio, index) => {
          const n = index + 1;
          return <div key={n} className={css.paper} data-page={n} style={{ aspectRatio: `1 / ${ratio}` }}>
            {n >= visible.first && n <= visible.last && <SheetCanvas pdf={pdf} item={item} page={n} />}
            {entries && n < entries[0].page && entries.filter(q => q.index === n).map(question =>
              <button key={question.id} className={css.indexLink} tabIndex={-1}
                aria-label={`Question ${question.id}: ${question.topic}`} title={`${question.id} · ${question.topic}`}
                style={{ top: `${question.top}%`, height: `${question.height}%` }} onClick={() => go(question.page)} />)}
          </div>;
        })}
      </div>
    </div>
  </>;
}

export function ResourceReader({ item, related, select, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trig = item.key.startsWith("trig-");
  const [visited, setVisited] = useState([item.key]);
  useLayoutEffect(() => {
    const node = dialog.current!;
    // The root, not just body, scrolls on the public library page. Freeze both,
    // including drag/overscroll gestures on mobile and wheel events on the backdrop.
    const root = document.documentElement;
    const body = document.body;
    const { scrollX, scrollY } = window;
    const previous = { overflow: root.style.overflow, overscrollBehavior: root.style.overscrollBehavior };
    const bodyStyles = { position: body.style.position, top: body.style.top, width: body.style.width, overflow: body.style.overflow };
    const origin = document.activeElement;
    root.style.overflow = "hidden";
    root.style.overscrollBehavior = "none";
    Object.assign(body.style, { position: "fixed", top: `${-scrollY}px`, width: "100%", overflow: "hidden" });
    node.showModal();
    return () => {
      node.close();
      Object.assign(body.style, bodyStyles);
      Object.assign(root.style, previous);
      window.scrollTo({ left: scrollX, top: scrollY, behavior: "instant" });
      if (origin instanceof HTMLElement) origin.focus({ preventScroll: true });
    };
  }, []);
  return <dialog className={css.reader} ref={dialog} aria-labelledby="reader-title" onCancel={e => { e.preventDefault(); close(); }}>
    <header>
      <button aria-label="Close reader" onClick={close}><X /></button>
      <div className={css.title}>
        <strong id="reader-title">{item.title}</strong>
        {related.length > 1 ? <select aria-label={trig ? "Trigonometry section" : "Related file"} onChange={e => {
          const key = e.target.value;
          setVisited(previous => openReaderKeys(previous, key));
          select(key);
        }} value={trig ? "" : item.key}>
          {trig && <option disabled value="">Section {related.indexOf(item) + 1} of {related.length}</option>}
          {related.map(r => <option key={r.key} value={r.key}>{r.label}</option>)}
        </select> : <span>{item.label}</span>}
      </div>
      <a href={`${endpoint(item)}&download=1`} download aria-label={`Download ${item.format}`}><Download size={19} /><span>Download</span> {item.format}</a>
    </header>
    {related.filter(row => row.key === item.key || visited.includes(row.key)).map(row => {
      const active = row.key === item.key;
      return <div key={row.key} hidden={!active} className={css.document}>
        {row.format === "XLSX" ? <Workbook item={row} /> : <PdfReader item={row} active={active} />}
      </div>;
    })}
  </dialog>;
}
