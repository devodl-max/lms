import { describe, it, expect, vi, afterEach } from "vitest";
import { digilockerIdentity, findAbcId, parseEaadhaar } from "../../../../packages/adapters/src/identity/real";

const XML = `<Certificate><CertificateData><KycRes><UidData uid="xxxxxxxx1234">
  <Poi name="Ananya Mohanty" dob="14-08-1999" gender="F"/>
  <Poa co="D/O Prakash Mohanty" house="Plot 42" street="Sector 6" lm="" loc="CDA" vtc="Cuttack" dist="Cuttack" state="Odisha" pc="753014" country="India"/>
</UidData></KycRes></CertificateData></Certificate>`;

describe("DigiLocker adapter (real)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("parses eAadhaar demographics and never returns the UID", () => {
    const k = parseEaadhaar(XML);
    expect(k).toMatchObject({ name: "Ananya Mohanty", dob: "1999-08-14", gender: "female", careOf: "D/O Prakash Mohanty", address: { city: "Cuttack", state: "Odisha", pincode: "753014" } });
    expect(JSON.stringify(k)).not.toContain("1234");
  });

  it("finds the ABC / APAAR ID among issued documents", () => {
    expect(findAbcId([{ name: "Class X Marksheet", doctype: "SSCER", uri: "in.gov.cbse-SSCER-202012345678" }, { name: "ABC ID Card", doctype: "ABCID", uri: "in.gov.abc-ABCID-871234567890", issuer: "Academic Bank of Credits" }])).toBe("871234567890");
    expect(findAbcId([{ name: "PAN Verification Record", doctype: "PANCR", uri: "in.gov.pan-PANCR-ABCDE1234F" }])).toBeUndefined();
  });

  it("completes the callback from stored state alone — no shared memory between start and confirm (serverless)", async () => {
    process.env.DIGILOCKER_CLIENT_ID = "cid";
    process.env.DIGILOCKER_CLIENT_SECRET = "secret";
    const start = await digilockerIdentity.startVerification({ applicationId: "app-1", mobile: "9876543210", returnUrl: "https://ssu.example/api/apply/digilocker/callback" });
    expect(start.redirectUrl).toContain("code_challenge_method=S256");
    expect(start.redirectUrl).toContain(`state=${start.verificationRef}`);
    expect(start.redirectUrl).not.toContain(start.state!.codeVerifier); // the verifier stays server-side

    const calls: { url: string; body?: string }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, body: init?.body as string | undefined });
      if (url.endsWith("/token")) return new Response(JSON.stringify({ access_token: "tok", digilockerid: "dl-1", eaadhaar: "Y" }), { status: 200 });
      if (url.endsWith("/xml/eaadhaar")) return new Response(XML, { status: 200 });
      if (url.endsWith("/files/issued")) return new Response(JSON.stringify({ items: [{ name: "ABC ID Card", doctype: "ABCID", uri: "in.gov.abc-ABCID-871234567890" }] }), { status: 200 });
      return new Response("", { status: 404 });
    }));
    // A brand-new "instance": only what the app stored in identity_sessions is available.
    const state = JSON.parse(JSON.stringify(start.state));
    const r = await digilockerIdentity.confirmOtp({ verificationRef: start.verificationRef, otp: "auth-code", state });
    expect(r).toMatchObject({ verified: true, nameMatch: true, abcId: "871234567890", kyc: { name: "Ananya Mohanty", dob: "1999-08-14" } });
    expect(r.token).toMatch(/^idv_[0-9a-f]{64}$/);
    const tokenBody = new URLSearchParams(calls.find((c) => c.url.endsWith("/token"))!.body);
    expect(tokenBody.get("code_verifier")).toBe(state.codeVerifier);
    expect(tokenBody.get("redirect_uri")).toBe("https://ssu.example/api/apply/digilocker/callback");
  });

  it("refuses a callback whose session state is missing (expired / replayed)", async () => {
    const r = await digilockerIdentity.confirmOtp({ verificationRef: "kyc_x", otp: "code" });
    expect(r.verified).toBe(false);
    expect(r.reason).toMatch(/expired/);
  });
});
