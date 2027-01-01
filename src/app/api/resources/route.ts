import { createHash } from "node:crypto";
import { bucket, edition, paperPath, type Library } from "@/lib/resources";
import { createAdminClient } from "@/lib/supabase/admin";

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
const unavailable = (status: number) => new Response("Resource unavailable", { status, headers });

export async function GET(request: Request) {
  const index = `${edition}/index.json`;
  const storage = createAdminClient().storage.from(bucket);
  const { data, error } = await storage.download(index);
  if (error || !data) return unavailable(404);
  // Pin the reviewed release, so replacing the index cannot publish new files implicitly.
  const text = await data.text();
  if (createHash("sha256").update(text).digest("hex") !== "ddadc3b1a6dba98c07959b730529874d46e91786cb5371ab630be3fcb5705e27") {
    return unavailable(503);
  }
  const library: Library = JSON.parse(text);
  const paper = new URL(request.url).searchParams.get("paper");
  if (paper === null) return Response.json(library, { headers });

  const path = paperPath(library.maths, paper);
  if (!path) return unavailable(404);
  const { data: signed, error: signingError } = await storage.createSignedUrl(path, 300);
  if (signingError || !signed) return unavailable(503);
  return new Response(null, { status: 302, headers: { ...headers, Location: signed.signedUrl } });
}
