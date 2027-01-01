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
export type Library = { economics: Lesson[]; maths: Paper[] };

// Only paths in this publication are addressable, never an account or an arbitrary object.
const edition = "published/ib-v1";
export function readerFile(items: Pick<Resource, "key" | "format">[], key: string, original: boolean) {
  const item = items.find(candidate => candidate.key === key);
  if (!item) return null;
  if (/^\d{4}-(questions|solutions|papers)$/.test(key)) {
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
export type Section = keyof typeof sections;
export const order: Section[] = ["all", "1", "2", "3", "4", "exams", "revision", "ia"];

export function selectLessons(items: Lesson[], section: Section, query: string) {
  const terms = query.trim().toLowerCase().split(/\s+/);
  return items.filter(item => {
    if (section !== "all" && item.section !== section && item.also !== section) return false;
    const text = [sections[item.section as Section], item.title, item.label, item.format].join(" ").toLowerCase();
    return terms.every(term => text.includes(term));
  });
}
export function afterLogin(home: string, search: string) {
  return new URLSearchParams(search).get("next") === "/resources" ? "/resources" : home;
}
