import { getUserProfile } from "@/lib/auth/get-user-profile";
import { bucket, libraryPath, paperPath, type Library } from "@/lib/resources";
import { createAdminClient } from "@/lib/supabase/admin";

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
const unavailable = (status: number) => new Response("Resource unavailable", { status, headers });

export async function GET(request: Request) {
  const profile = await getUserProfile();
  if (!profile?.is_active) return unavailable(401);
  const index = libraryPath(profile);
  if (!index) return unavailable(404);
  const storage = createAdminClient().storage.from(bucket);
  const { data, error } = await storage.download(index);
  if (error || !data) return unavailable(404);
  const library: Library = JSON.parse(await data.text());
  const paper = new URL(request.url).searchParams.get("paper");
  if (paper === null) return Response.json(library, { headers });

  const path = paperPath(profile, library.maths, paper);
  if (!path) return unavailable(404);
  const { data: signed, error: signingError } = await storage.createSignedUrl(path, 300);
  if (signingError || !signed) return unavailable(503);
  return new Response(null, { status: 302, headers: { ...headers, Location: signed.signedUrl } });
}
