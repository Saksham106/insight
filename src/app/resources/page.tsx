import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { LibraryBrowser } from "./library-browser";
import styles from "./library.module.css";

export const metadata = { title: "Teaching resources · Insight Academy", robots: { index: false, follow: false } };

export default function ResourcesPage() {
  return (
    <main className={styles.shell}>
      <Link className={styles.back} href="/"><ArrowLeft size={16} /> Insight Academy</Link>
      <h1>Teaching resources</h1>
      <LibraryBrowser />
    </main>
  );
}
