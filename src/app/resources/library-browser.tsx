"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Search } from "lucide-react";
import { order, sections, selectLessons, type Library, type Section } from "@/lib/resources";
import styles from "./library.module.css";

function readView() {
  const params = new URLSearchParams(location.hash.slice(1));
  const section = order.find(s => s === params.get("unit")) ?? "all";
  return { section, maths: params.get("subject") === "maths", query: (params.get("q") ?? "").slice(0, 90) };
}

export function LibraryBrowser() {
  const [library, setLibrary] = useState<Library>();
  const [error, setError] = useState("");
  const [view, setView] = useState({ section: "all" as Section, maths: false, query: "" });
  const { section, maths, query } = view;

  useEffect(() => {
    const controller = new AbortController();
    function sync() { setView(readView()); }
    sync();
    window.addEventListener("popstate", sync);
    fetch("/api/resources", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (response.status === 401) return location.replace("/login?next=/resources");
        if (response.status === 404) return setError("No resources are assigned to this account.");
        if (!response.ok) throw new Error();
        setLibrary(await response.json());
      })
      .catch(() => { if (!controller.signal.aborted) setError("Could not load the library. Please refresh to try again."); });
    return () => { controller.abort(); window.removeEventListener("popstate", sync); };
  }, []);

  function change(next: typeof view, replace = false) {
    const params = new URLSearchParams();
    if (next.maths) params.set("subject", "maths");
    else if (next.section !== "all") params.set("unit", next.section);
    if (next.query) params.set("q", next.query);
    const url = location.pathname + (params.size ? `#${params}` : "");
    if (replace) history.replaceState(null, "", url);
    else history.pushState(null, "", url);
    setView(next);
  }

  if (!library) return <p role="status">{error || "Loading resources…"}</p>;
  const { economics, maths: papers } = library;
  const lessons = selectLessons(economics, section, query);
  const years = [...new Set(papers.map(p => p.year))].filter(year => String(year).includes(query.trim()));
  const choose = (unit: Section) => change({ section: unit, maths: false, query: "" });
  const count = (unit: Section) => selectLessons(economics, unit, "").length;
  const noResults = maths ? !years.length : !lessons.length;

  return (
    <>
      <nav className={styles.subjects} aria-label="Subject">
        <button aria-pressed={!maths} onClick={() => choose("all")}>Economics HL <small>{economics.length}</small></button>
        <button aria-pressed={maths} onClick={() => change({ maths: true, section: "all", query: "" })}>Maths SL <small>{papers.length}</small></button>
      </nav>
      <div className={styles.workspace}>
        <aside>
          <label className={styles.search}>
            <Search size={18} aria-hidden />
            <input type="search" maxLength={90} aria-label={maths ? "Search by year" : "Search all Economics"}
              placeholder={maths ? "Search by year" : "Search all Economics"} value={query}
              onChange={event => change({ maths, section: "all", query: event.target.value }, true)} />
          </label>
          {maths ? <p>Open a year’s questions alongside the worked solutions. The 2014 set is a single PDF.</p> : <>
            <nav className={styles.units} aria-label="Economics sections">
              {order.map(unit => <button key={unit} aria-pressed={section === unit} onClick={() => choose(unit)}>
                {sections[unit]} <small>{count(unit)}</small>
              </button>)}
            </nav>
            <select className={styles.picker} aria-label="Economics section" value={section} onChange={event => choose(event.target.value as Section)}>
              {order.map(unit => <option key={unit} value={unit}>{sections[unit]} ({count(unit)})</option>)}
            </select>
          </>}
        </aside>
        <div className={styles.results}>
          <p aria-live="polite">{maths ? `IB Maths SL · ${years.length} ${years.length === 1 ? "year" : "years"}` : `BIS · Year 13 · ${lessons.length} ${lessons.length === 1 ? "file" : "files"} on Google Drive`}</p>
          {noResults && <div>No matches. <button className={styles.reset} onClick={() => change({ ...view, query: "" }, true)}>Clear search</button></div>}
          {maths ? [true, false].map(aa => {
            const rows = years.filter(year => (year >= 2021) === aa);
            return rows.length ? <section key={String(aa)}>
              <h2>{aa ? "Analysis & Approaches SL" : "Mathematics SL · Earlier syllabus"}</h2>
              {rows.map(year => <div className={styles.row} key={year}>
                <h3>{year}</h3>
                <div>{papers.filter(p => p.year === year).map(p => <a key={p.key} href={`/api/resources?paper=${p.key}`} target="_blank" rel="noreferrer">
                  {p.label} <small>{p.pages} pp.</small> <ArrowUpRight size={15} aria-hidden />
                </a>)}</div>
              </div>)}
            </section> : null;
          }) : (section === "all" ? order.slice(1) : [section]).map(unit => {
            const docs = lessons.filter(item => item.section === unit || (section !== "all" && item.also === unit));
            if (!docs.length) return null;
            return <section key={unit}>
              <h2>{sections[unit]}</h2>
              {[...new Set(docs.map(d => d.title))].map(title => <div className={styles.row} key={title}>
                <h3>{title}</h3>
                <div>{docs.filter(item => item.title === title).map(d => <a key={d.id} href={`https://drive.google.com/file/d/${encodeURIComponent(d.id)}/view`} target="_blank" rel="noreferrer">
                  {d.label} <small>{d.format}</small> <ArrowUpRight size={15} aria-hidden />
                </a>)}</div>
              </div>)}
            </section>;
          })}
        </div>
      </div>
    </>
  );
}
