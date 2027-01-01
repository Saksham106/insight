"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Minus, Plus, X } from "lucide-react";
import type { PDFDocumentProxy, PDFDocumentLoadingTask, RenderTask } from "pdfjs-dist";
import { openReaderKeys, type Resource } from "@/lib/resources";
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

function PdfReader({ item, active }: { item: Resource; active: boolean }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [error, setError] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    const root = holder.current;
    viewport.current?.scrollTo(0, 0);
    if (!pdf || !root) return;
    let stopped = false;
    let render: RenderTask | undefined;
    async function paint() {
      const sheet = await pdf!.getPage(page);
      if (stopped) return;
      const original = sheet.getViewport({ scale: 1 });
      const scale = Math.min(2200 / original.width, 2900 / original.height);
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
    void paint().catch(() => { if (!stopped) setError(true); });
    return () => { stopped = true; render?.cancel(); root.replaceChildren(); };
  }, [item, pdf, page]);

  useEffect(() => {
    if (!active) return;
    function key(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.altKey || e.metaKey || e.ctrlKey) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        setPage(n => Math.min(item.pages, Math.max(1, n + (e.key === "ArrowRight" ? 1 : -1))));
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [item, active]);

  return <>
    <div className={css.tools}>
      <button aria-label="Previous page" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft /></button>
      <form onSubmit={e => { e.preventDefault(); (e.currentTarget.elements.namedItem("page") as HTMLInputElement).blur(); }}>
        <input key={page} name="page" aria-label="Page number" inputMode="numeric" defaultValue={page}
          onFocus={e => e.currentTarget.select()} onBlur={e => {
            const n = Number(e.currentTarget.value);
            const next = Number.isInteger(n) && n > 0 && n <= item.pages ? n : page;
            e.currentTarget.value = String(next); setPage(next);
          }} /> / {item.pages}
      </form>
      <button aria-label="Next page" disabled={page === item.pages} onClick={() => setPage(page + 1)}><ChevronRight /></button>
      <span className={css.divider} />
      <button aria-label="Zoom out" disabled={zoom <= 50} onClick={() => setZoom(zoom - 25)}><Minus /></button>
      <button aria-label="Fit width" onClick={() => setZoom(100)}>{zoom}%</button>
      <button aria-label="Zoom in" disabled={zoom >= 300} onClick={() => setZoom(zoom + 25)}><Plus /></button>
    </div>
    <div ref={viewport} className={css.viewport}>
      {error && <p role="alert">Couldn’t load the full preview. Reopen the file or download it above.</p>}
      <div className={css.paper} style={{ width: `${zoom}%`, maxWidth: `${zoom * 10}px` }}>
        <div ref={holder} className={css.canvas} />
        {page === 1 ? /* eslint-disable-next-line @next/next/no-img-element */
          <img src={cover(item)} alt={`${item.title} · first page`} fetchPriority="high" /> : !error && <p role="status">Opening page {page}…</p>}
      </div>
    </div>
  </>;
}

export function ResourceReader({ item, related, select, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [visited, setVisited] = useState([item.key]);
  useEffect(() => {
    const node = dialog.current!;
    const before = document.body.style.overflow;
    const origin = document.activeElement;
    document.body.style.overflow = "hidden";
    node.showModal();
    return () => {
      node.close(); document.body.style.overflow = before;
      if (origin instanceof HTMLElement) origin.focus({ preventScroll: true });
    };
  }, []);
  return <dialog className={css.reader} ref={dialog} aria-labelledby="reader-title" onCancel={e => { e.preventDefault(); close(); }}>
    <header>
      <button aria-label="Close reader" onClick={close}><X /></button>
      <div className={css.title}>
        <strong id="reader-title">{item.title}</strong>
        {related.length > 1 ? <select aria-label="Related file" onChange={e => {
          const key = e.target.value;
          setVisited(previous => openReaderKeys(previous, key));
          select(key);
        }} value={item.key}>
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
