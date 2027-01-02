"use client";

import { useEffect, useState } from "react";
import { ArrowRight, FileText, Search } from "lucide-react";
import { findTrig, type Level, libraryScope, mathOrder, mathSections, order, sections, selectLessons, type Library, type Resource, type Section, type Subject } from "@/lib/resources";
import catalog from "@/lib/teaching-library.json";
import { ResourceReader, warmReader } from "./resource-reader";
import styles from "./library.module.css";

const library: Library = catalog;
const allFiles: Resource[] = [...library.economics, ...library.maths, ...library.aa, ...library.trig];

function readView() {
  const params = new URLSearchParams(location.hash.slice(1));
  const value = params.get("level");
  const level: Level = value === "sl" || value === "hl" ? value : "all";
  return { ...libraryScope(params), level, file: params.get("file") ?? "", query: (params.get("q") ?? "").slice(0, 90) };
}

export function LibraryBrowser() {
  const [view, setView] = useState<ReturnType<typeof readView>>({ section: "all", level: "all", subject: "economics", query: "", file: "" });
  const { section, subject, query, file } = view;
  const active = allFiles.find(item => item.key === file);
  const trig = subject === "trig";
  const topics = findTrig(library.trig, query, view.level);
  const classroom = subject === "aa";
  const pastPapers = subject === "maths";
  const materials = classroom ? library.aa : library.economics;
  const labels: Record<string, string> = classroom ? mathSections : sections;
  const units = classroom ? mathOrder : order;
  const searchLabel = pastPapers ? "Search by year" : classroom ? "Search Year 13 Maths" : "Search all Economics";

  useEffect(() => {
    function sync() { setView(readView()); }
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  function change(next: Omit<typeof view, "file" | "level"> & { file?: string; level?: Level }, replace = false) {
    const params = new URLSearchParams();
    if (next.subject !== "economics") params.set("subject", next.subject);
    if (next.section !== "all") params.set("unit", next.section);
    if (next.subject === "trig" && next.level && next.level !== "all") params.set("level", next.level);
    if (next.query) params.set("q", next.query);
    if (next.file) params.set("file", next.file);
    const url = location.pathname + (params.size ? `#${params}` : "");
    const state = { reader: Boolean(next.file && (!replace || history.state?.reader)) };
    if (replace) history.replaceState(state, "", url);
    else history.pushState(state, "", url);
    setView({ file: "", level: "all", ...next });
  }

  function close() {
    if (history.state?.reader) history.back();
    else change({ ...view, file: "" }, true);
  }

  function choice(item: Resource) {
    return <button key={item.key} onPointerEnter={() => warmReader(item)} onFocus={() => warmReader(item)}
      aria-haspopup="dialog" data-file={item.key} onClick={() => change({ ...view, file: item.key })}>
      <FileText size={16} aria-hidden /> {item.label} <small>{subject === "economics" ? item.format : `${item.pages} pp.`}</small>
    </button>;
  }

  const { maths: papers } = library;
  const lessons = selectLessons(materials, section, query, labels);
  const years = [...new Set(papers.map(p => p.year))].filter(year => String(year).includes(query.trim()));
  const choose = (unit: Section) => {
    change({ subject, section: unit, query: "" });
    if (window.scrollY > 160) window.scrollTo(0, 0);
  };
  const switchTo = (subject: Subject) => change({ subject, section: "all", query: "" });
  const count = (unit: Section) => selectLessons(materials, unit, "", labels).length;
  const noResults = pastPapers ? !years.length : !lessons.length;

  return (
    <>
      {active && <ResourceReader item={active} related={active.key.startsWith("trig-") ? library.trig : allFiles.filter(row => row.title === active.title)}
        select={key => change({ ...view, file: key }, true)} close={close} />}
      <nav className={styles.subjects} aria-label="Subject">
        <button aria-pressed={subject === "economics"} onClick={() => switchTo("economics")}>Economics HL <small>{library.economics.length}</small></button>
        <button aria-pressed={subject !== "economics"} onClick={() => switchTo("aa")}>Maths <small>{library.aa.length + papers.length + library.trig.length}</small></button>
      </nav>
      {subject !== "economics" && <nav className={styles.collections} aria-label="Maths collection">
        <button aria-pressed={classroom} onClick={() => switchTo("aa")}>Year 13 · AA SL <small>{library.aa.length}</small></button>
        <button aria-pressed={pastPapers} onClick={() => switchTo("maths")}>SL past papers <small>{papers.length}</small></button>
        <button aria-pressed={trig} onClick={() => switchTo("trig")}>Trigonometry <small>{library.trig.length}</small></button>
      </nav>}
      {trig ? <div className={styles.workspace}>
        <aside>
          <h2>Trigonometry</h2>
          <p>SL &amp; HL · 2013–2026<br /> Questions with worked solutions</p>
          <label className={styles.search}>
            <Search size={18} aria-hidden />
            <input type="search" maxLength={90} aria-label="Search trigonometry" placeholder="Search topics" value={query}
              onChange={event => change({ ...view, query: event.target.value }, true)} />
          </label>
          <div className={styles.levels} role="group" aria-label="Show topics containing these questions">
            {(["all", "sl", "hl"] as const).map(level => <button key={level} aria-pressed={level === view.level}
              onClick={() => change({ ...view, level })}>{level === "all" ? "All" : `Has ${level.toUpperCase()}`}</button>)}
          </div>
        </aside>
        <div className={styles.results}>
          <p aria-live="polite">{topics.length} {topics.length === 1 ? "section" : "sections"} · {topics.reduce((sum, row) => sum + row.questions, 0)} questions in these PDFs</p>
          {!topics.length && <button className={styles.reset} onClick={() => switchTo("trig")}>No matches. Show all topics</button>}
          {topics.map(row => <button className={styles.topic} key={row.key} data-file={row.key} aria-haspopup="dialog"
            onPointerEnter={() => warmReader(row)} onFocus={() => warmReader(row)} onClick={() => change({ ...view, file: row.key })}>
            <span className={styles.number}>{String(row.number).padStart(2, "0")}</span>
            <span><strong>{row.title}</strong>
              <small>{row.questions} questions · {row.sl ? "SL + HL" : "HL only"} · {row.pages} pages</small>
            </span>
            <ArrowRight size={18} aria-hidden />
          </button>)}
        </div>
      </div> : <div className={styles.workspace}>
        <aside>
          <label className={styles.search}>
            <Search size={18} aria-hidden />
            <input type="search" maxLength={90} aria-label={searchLabel}
              placeholder={searchLabel} value={query}
              onChange={event => change({ subject, section: "all", query: event.target.value }, true)} />
          </label>
          {pastPapers ? <p>Switch between questions and worked solutions in the reader. The 2014 set is a single PDF.</p> : <>
            <nav className={styles.units} aria-label={classroom ? "Maths sections" : "Economics sections"}>
              {units.map(unit => <button key={unit} aria-pressed={section === unit} onClick={() => choose(unit)}>
                {labels[unit]} <small>{count(unit)}</small>
              </button>)}
            </nav>
            <select className={styles.picker} aria-label={classroom ? "Maths section" : "Economics section"} value={section} onChange={event => choose(event.target.value as Section)}>
              {units.map(unit => <option key={unit} value={unit}>{labels[unit]} ({count(unit)})</option>)}
            </select>
          </>}
        </aside>
        <div className={styles.results}>
          <p aria-live="polite">{pastPapers ? `IB Maths SL · ${years.length} ${years.length === 1 ? "year" : "years"}` : `${classroom ? "Maths AA SL" : "BIS"} · Year 13 · ${lessons.length} ${lessons.length === 1 ? "file" : "files"}`}</p>
          {noResults && <div>No matches. <button className={styles.reset} onClick={() => change({ ...view, query: "" }, true)}>Clear search</button></div>}
          {pastPapers ? [true, false].map(aa => {
            const rows = years.filter(year => (year >= 2021) === aa);
            return rows.length ? <section key={String(aa)}>
              <h2>{aa ? "Analysis & Approaches SL" : "Mathematics SL · Earlier syllabus"}</h2>
              {rows.map(year => <div className={styles.row} key={year}>
                <h3>{year}</h3>
                <div>{papers.filter(p => p.year === year).map(choice)}</div>
              </div>)}
            </section> : null;
          }) : (section === "all" ? units.slice(1) : [section]).map(unit => {
            const docs = lessons.filter(item => item.section === unit || (section !== "all" && item.also === unit));
            if (!docs.length) return null;
            return <section key={unit}>
              <h2>{labels[unit]}</h2>
              {[...new Set(docs.map(d => d.title))].map(title => <div className={styles.row} key={title}>
                <h3>{title}</h3>
                <div>{docs.filter(item => item.title === title).map(choice)}</div>
              </div>)}
            </section>;
          })}
        </div>
      </div>}
    </>
  );
}
