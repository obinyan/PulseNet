import { NextResponse } from "next/server";
import { AdminError, requirePlatform, voucherAdvice, voucherLookup, type VoucherLookup } from "@/lib/adminData";
import { adminFailed } from "@/lib/adminRoute";
import { DEMO_MODE, demoVoucher } from "@/lib/demo";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

// Everything about one voucher, plus a plain-language reason it may not be working.
export async function GET(_request: Request, { params }: { params: { code: string } }) {
  try {
    const db = await createSupabaseServerClient();
    await requirePlatform(db);
    let v: VoucherLookup | null;
    if (DEMO_MODE) {
      v = demoVoucher(decodeURIComponent(params.code)) as VoucherLookup | null;
      if (!v) throw new AdminError(`No voucher with the code ${decodeURIComponent(params.code).toUpperCase()}.`, 404);
    } else {
      v = await voucherLookup(db, decodeURIComponent(params.code));
    }
    return NextResponse.json({ voucher: v, advice: voucherAdvice(v) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return adminFailed(error, "Could not look up the voucher.");
  }
}
