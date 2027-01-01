import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getUserProfile } from "@/lib/auth/get-user-profile";
import { libraryPath } from "@/lib/resources";
import { LibraryBrowser } from "./library-browser";
import styles from "./library.module.css";

export const metadata = { title: "Teaching resources · Insight Academy", robots: { index: false, follow: false } };

export default async function ResourcesPage() {
  const profile = await getUserProfile();
  if (!profile?.is_active) redirect("/login?next=/resources");
  if (!libraryPath(profile)) notFound();
  return (
    <main className={styles.shell}>
      <Link className={styles.back} href={`/${profile.role}`}><ArrowLeft size={16} /> Insight Academy</Link>
      <h1>Teaching resources</h1>
      <LibraryBrowser />
    </main>
  );
}
