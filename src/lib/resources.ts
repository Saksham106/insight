import type { UserProfile } from "./auth/get-user-profile";

export const bucket = "teaching-library";
export type Staff = Pick<UserProfile, "id" | "role" | "is_active">;

export function libraryPath(user: Staff | null) {
  if (!user?.is_active || !["teacher", "admin"].includes(user.role) || !/^[a-zA-Z0-9-]+$/.test(user.id)) return null;
  return `${user.id}/index.json`;
}
export type Paper = { key: string; year: number; label: string; pages: number };
export type Lesson = { section: string; title: string; label: string; format: string; id: string; also?: string };
export type Library = { economics: Lesson[]; maths: Paper[] };

// Never derive public object names from an account or a request-supplied path.
export const edition = "published/ib-v1";

export function paperPath(papers: Paper[], key: string) {
  if (!/^\d{4}-(questions|solutions|papers)$/.test(key)) return null;
  return papers.some(p => p.key === key) ? `${edition}/${key}.pdf` : null;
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
