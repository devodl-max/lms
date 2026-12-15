import { NextResponse, type NextRequest } from "next/server";
import { admissionsEnabled } from "@/lib/features";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/server";
import { getAdapters } from "@/lib/adapters-safe";
import { TRACKING_COOKIE } from "@/lib/apply";
import { applyKyc, loadIdentitySession } from "@/app/apply/[programCode]/draft";

/**
 * DigiLocker OAuth redirect target (ADAPTER_IDENTITY=digilocker). DigiLocker returns ?code&state (state = verificationRef);
 * we exchange the code, read the eAadhaar demographics, save them on the draft held by this browser and go back to the wizard.
 */
export async function GET(req: NextRequest) {
  if (!admissionsEnabled()) return new NextResponse("Not found", { status: 404 });
  const url = new URL(req.url);
  const code = url.searchParams.get("code") ?? "";
  const state = url.searchParams.get("state") ?? "";
  const denied = url.searchParams.get("error_description") ?? url.searchParams.get("error");
  const tid = (await cookies()).get(TRACKING_COOKIE)?.value;
  const admin = createAdminClient();
  const { data: app } = tid ? await admin.from("applications").select("id, applicant, status, programs(code)").eq("tracking_id", tid).maybeSingle() : { data: null };
  const back = (err?: string) => {
    const dest = new URL(app?.programs ? `/apply/${app.programs.code}` : "/apply/resume", url.origin);
    if (err) dest.searchParams.set("kyc_error", err);
    return NextResponse.redirect(dest, 303);
  };
  if (!app || app.status !== "DRAFT") return back("Your draft is not open in this browser. Resume the application and try DigiLocker again.");
  if (denied) return back(`consent was not given (${denied}).`);
  if (!code || !state) return back("DigiLocker did not return an authorisation code.");
  // One-time: the stored PKCE state is consumed whether or not the exchange succeeds.
  const session = await loadIdentitySession(state, app.id, true);
  if (!session) return back("the DigiLocker session expired or was already used. Please verify again.");
  try {
    const adapters = await getAdapters();
    const r = await adapters.identity.confirmOtp({ verificationRef: state, otp: code, state: session });
    if (!r.verified) return back(r.reason ?? "verification failed.");
    await applyKyc({ id: app.id, applicant: app.applicant }, r, "digilocker");
  } catch (e) {
    return back((e as Error).message.slice(0, 160));
  }
  return back();
}
