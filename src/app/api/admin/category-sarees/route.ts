import { z } from "zod";
import { staff, ok, failure } from "@/lib/server";
import { uuid } from "@/lib/schemas";
import { categorySarees } from "@/lib/category-sarees";

/** The sarees inside a category, shown before it is deleted. Super admin only. */
export async function GET(req: Request) {
  try {
    await staff("superadmin");
    const id = z.object({ id: uuid }).parse({ id: new URL(req.url).searchParams.get("id") }).id;
    const { sarees } = await categorySarees(id);
    return ok({ sarees });
  } catch (e) {
    return failure(e);
  }
}
