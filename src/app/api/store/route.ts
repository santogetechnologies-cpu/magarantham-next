import { getStore } from "@/lib/store";
import { ok, failure } from "@/lib/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export async function GET() {
  try {
    const res = ok(await getStore());
    res.headers.set("Cache-Control", "public, s-maxage=15, stale-while-revalidate=60");
    return res;
  } catch (e) {
    return failure(e);
  }
}
