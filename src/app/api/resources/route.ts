import { readerFile } from "@/lib/resources";
import library from "@/lib/teaching-library.json";
import { createAdminClient } from "@/lib/supabase/admin";

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
const unavailable = (status: number) => new Response("Resource unavailable", { status, headers });
const items = [...library.economics, ...library.maths, ...library.aa, ...library.trig];

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const key = params.get("paper");
  if (key === null) return Response.json(library, { headers });
  const download = params.get("download") === "1";
  const file = readerFile(items, key, download);
  if (!file) return unavailable(404);
  const item = items.find(row => row.key === key)!;
  const name = ("number" in item ? item.label : `${item.title} - ${item.label}`).replace(/[^a-z0-9 .-]/gi, " ").replace(/ +/g, " ");
  const storage = createAdminClient().storage.from(file.bucket);
  const { data, error } = await storage.createSignedUrl(file.path, 3600,
    download ? { download: `${name}.${item.format.toLowerCase()}` } : undefined);
  if (error || !data) return unavailable(503);
  if (!download && params.get("view") === "1") return Response.json({ url: data.signedUrl }, { headers });
  return new Response(null, { status: 302, headers: { ...headers, Location: data.signedUrl } });
}
