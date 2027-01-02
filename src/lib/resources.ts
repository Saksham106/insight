import type { UserProfile } from "./auth/get-user-profile";

export const bucket = "teaching-library";
export type Staff = Pick<UserProfile, "id" | "role" | "is_active">;

export function libraryPath(user: Staff | null) {
  if (!user?.is_active || !["teacher", "admin"].includes(user.role) || !/^[a-zA-Z0-9-]+$/.test(user.id)) return null;
  return `${user.id}/index.json`;
}
export type Resource = { key: string; title: string; label: string; format: string; pages: number; bytes: number };
export type Paper = Resource & { year: number };
export type Lesson = Resource & { section: string; also?: string };
export type TrigTopic = Resource & {
  number: number; firstPage: number; questions: number; sl: number; hl: number; summary: string;
};
export type Library = { economics: Lesson[]; maths: Paper[]; aa: Lesson[]; trig: TrigTopic[] };

// Only paths in this publication are addressable, never an account or an arbitrary object.
const edition = "published/ib-v1";
export function readerFile(items: Pick<Resource, "key" | "format">[], key: string, original: boolean) {
  const item = items.find(candidate => candidate.key === key);
  if (!item) return null;
  if (/^(?:\d{4}-(questions|solutions|papers)|(?:aa|trig)-[a-f0-9]{12})$/.test(key)) {
    return { bucket, path: `${edition}/${key}.pdf` };
  }
  if (!/^econ-[a-f0-9]{12}$/.test(key)) return null;
  if (original && ["DOCX", "PPTX", "XLSX"].includes(item.format)) {
    return { bucket: "teaching-originals", path: `${edition}/${key}.${item.format.toLowerCase()}` };
  }
  return { bucket, path: `${edition}/${key}.${item.format === "XLSX" ? "json" : "pdf"}` };
}

// Retain only the active document and its last companion while the reader is open.
export function openReaderKeys(previous: string[], key: string) {
  return [...previous.filter(id => id !== key), key].slice(-2);
}

// Page starts are zero-based pixel offsets. The toolbar and PDF.js use 1-based page numbers.
export function readerWindow(offsets: number[], top: number, height: number) {
  function at(y: number) {
    let lo = 0, hi = offsets.length;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (offsets[mid] <= y) lo = mid;
      else hi = mid;
    }
    return lo;
  }
  const start = at(top);
  const end = at(top + height - 1);
  // On short slides, a page jump must still select the page at the top.
  const guide = Math.min(height / 3, ((offsets[start + 1] ?? Infinity) - offsets[start]) / 2);
  return {
    page: at(top + guide) + 1,
    first: Math.max(1, start),
    last: Math.min(offsets.length, end + 2),
  };
}

export const sections = {
  all: "All Economics",
  "1": "Unit 1 · Introduction to economics",
  "2": "Unit 2 · Microeconomics",
  "3": "Unit 3 · Macroeconomics",
  "4": "Unit 4 · The global economy",
  exams: "Mocks, exams & tests",
  revision: "Revision & exam technique",
  ia: "Internal assessment (IA)",
};
export const mathSections = {
  all: "All Year 13 Maths",
  "14": "Unit 14 · Trigonometric functions",
  "15": "Unit 15 · Trig equations and identities",
  "16": "Unit 16 · Probability",
  "17": "Unit 17 · Discrete random variables",
  "18": "Unit 18 · Normal distribution",
  "19": "Unit 19 · Reasoning and proof",
  "20": "Unit 20 · Rules of differentiation",
  "21": "Unit 21 · Properties of curves",
  "22": "Unit 22 · Applications of differentiation",
  "23": "Unit 23 · Techniques of integration",
  "24": "Unit 24 · Definite integrals",
  "25": "Unit 25 · Kinematics",
  revision: "Revision sets and solutions",
  guide: "Notation guide",
};
export type Section = keyof typeof sections | keyof typeof mathSections;
export const mathOrder: Section[] = ["all", "14", "15", "16", "17", "18", "19", "20", "21", "22", "23", "24", "25", "revision", "guide"];
export const order: Section[] = ["all", "1", "2", "3", "4", "exams", "revision", "ia"];

export type Subject = "economics" | "maths" | "aa" | "trig";
export type Level = "all" | "sl" | "hl";

export function findTrig(items: TrigTopic[], query: string, level: Level) {
  const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f'’]/g, "").toLowerCase();
  const terms = normalize(query.trim()).split(/\s+/);
  return items.filter(item => {
    if (level !== "all" && !item[level]) return false;
    const text = normalize(`${item.number} ${item.title} ${item.summary}`);
    return terms.every(term => text.includes(term));
  });
}

export function libraryScope(params: URLSearchParams): {subject: Subject; section: Section} {
  const value = params.get("subject");
  if (value === "maths" || value === "trig") return { subject: value, section: "all" };
  const subject = value === "aa" ? "aa" : "economics";
  const units = subject === "aa" ? mathOrder : order;
  return { subject, section: units.find(s => s === params.get("unit")) ?? "all" };
}

export function selectLessons(items: Lesson[], section: Section, query: string, labels: Record<string, string> = sections) {
  const terms = query.trim().toLowerCase().split(/\s+/);
  return items.filter(item => {
    if (section !== "all" && item.section !== section && item.also !== section) return false;
    const text = [labels[item.section], item.title, item.label, item.format].join(" ").toLowerCase();
    return terms.every(term => text.includes(term));
  });
}
export function afterLogin(home: string, search: string) {
  return new URLSearchParams(search).get("next") === "/resources" ? "/resources" : home;
}
