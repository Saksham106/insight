import Link from "next/link";
import { BookOpen, ChevronRight } from "lucide-react";
import { getUserProfile } from "@/lib/auth/get-user-profile";
import { bucket, libraryPath } from "@/lib/resources";
import { createAdminClient } from "@/lib/supabase/admin";

export async function ResourceLink() {
  const path = libraryPath(await getUserProfile());
  if (!path) return null;
  const { data } = await createAdminClient().storage.from(bucket).exists(path);
  if (!data) return null;
  return (
    <Link href="/resources" className="mb-5 flex min-h-12 items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 font-semibold hover:bg-gold-light">
      <BookOpen size={20} aria-hidden /> Teaching resources <ChevronRight size={18} className="ml-auto" aria-hidden />
    </Link>
  );
}
