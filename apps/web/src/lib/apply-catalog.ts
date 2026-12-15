/**
 * Admission form catalogue — pure data + helpers shared by the wizard (client), the server actions and the upload route.
 * Programme-aware: entrance tests, academic levels and required documents depend on the programme (MBA, MCA, MA, BBA…).
 */

export const INDIAN_STATES = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir",
  "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya",
  "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
  "Uttar Pradesh", "Uttarakhand", "West Bengal",
] as const;

/* ------------------------------------------------------------------ entrance tests */
export type EntranceTest = { code: string; name: string; scoreLabel: string };
const T = (code: string, name: string, scoreLabel = "Percentile"): EntranceTest => ({ code, name, scoreLabel });

const MBA_TESTS = [
  T("CAT", "CAT — Common Admission Test (IIMs)"), T("XAT", "XAT — Xavier Aptitude Test"), T("MAT", "MAT — Management Aptitude Test (AIMA)"),
  T("CMAT", "CMAT — Common Management Admission Test (NTA)"), T("GMAT", "GMAT — Graduate Management Admission Test", "Total score"),
  T("NMAT", "NMAT by GMAC", "Score"), T("ATMA", "ATMA — AIMS Test for Management Admissions"), T("SNAP", "SNAP — Symbiosis National Aptitude Test"),
  T("OJEE", "OJEE — Odisha Joint Entrance Exam (MBA)", "Rank"), T("CUET-PG", "CUET-PG (Management)", "Percentile"), T("GRE", "GRE", "Total score"),
];
const MCA_TESTS = [T("NIMCET", "NIMCET — NIT MCA Common Entrance Test", "Rank"), T("CUET-PG", "CUET-PG (MCA)"), T("OJEE", "OJEE — Odisha Joint Entrance Exam (MCA)", "Rank"), T("MAH-MCA-CET", "MAH MCA CET")];
const PG_ARTS_TESTS = [T("CUET-PG", "CUET-PG — Common University Entrance Test (PG)"), T("UGC-NET", "UGC-NET / JRF", "Percentile"), T("SET", "State Eligibility Test (SET)", "Score"), T("GATE", "GATE", "Score")];
const UG_TESTS = [T("CUET-UG", "CUET-UG — Common University Entrance Test (UG)"), T("IPMAT", "IPMAT (IIM Indore / Rohtak)", "Score"), T("NPAT", "NPAT (NMIMS)", "Score"), T("SET-SYM", "SET (Symbiosis Entrance Test)", "Score"), T("OJEE", "OJEE — Odisha Joint Entrance Exam", "Rank")];
export const OTHER_TEST = T("OTHER", "Other national / state test", "Score");

/** Tests relevant to a programme. MBA → CAT/XAT/MAT/CMAT/GMAT…; MCA → NIMCET/CUET-PG; MA/M.Com/M.Sc → CUET-PG/UGC-NET; UG → CUET-UG/IPMAT. */
export function testsFor(programCode: string, level: string): EntranceTest[] {
  const c = programCode.toUpperCase();
  const list = c.startsWith("MBA") || c.startsWith("PGDM") ? MBA_TESTS : c.startsWith("MCA") ? MCA_TESTS : level === "PG" ? PG_ARTS_TESTS : UG_TESTS;
  return [...list, OTHER_TEST];
}
export const testName = (code: string, other?: string) => (code === "OTHER" ? other || "Other test" : [...MBA_TESTS, ...MCA_TESTS, ...PG_ARTS_TESTS, ...UG_TESTS].find((t) => t.code === code)?.name.split(" — ")[0] ?? code);
export const scorecardType = (code: string) => "scorecard_" + code.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 15);

/* ------------------------------------------------------------------ academics */
export type AcademicLevel = "10th" | "12th" | "graduation" | "post_graduation";
export const LEVEL_LABEL: Record<AcademicLevel, string> = { "10th": "Class 10 / Secondary", "12th": "Class 12 / Higher secondary (or Diploma)", graduation: "Graduation (Bachelor's degree)", post_graduation: "Post-graduation (if any)" };

/** Academic levels shown for a programme and which are mandatory. */
export function academicLevelsFor(level: string): { level: AcademicLevel; required: boolean }[] {
  return level === "PG"
    ? [{ level: "10th", required: true }, { level: "12th", required: true }, { level: "graduation", required: true }, { level: "post_graduation", required: false }]
    : [{ level: "10th", required: true }, { level: "12th", required: true }];
}

export const UG_DEGREES = ["B.A.", "B.Com.", "B.Sc.", "BBA", "BCA", "B.Tech / B.E.", "B.Ed.", "LLB", "MBBS / BDS", "B.Pharm", "B.Arch", "Other"];
export const PG_DEGREES = ["M.A.", "M.Com.", "M.Sc.", "MBA / PGDM", "MCA", "M.Tech / M.E.", "Other"];
export const BOARDS_12 = ["CHSE Odisha", "BSE Odisha", "CBSE", "CISCE (ICSE / ISC)", "NIOS", "State Board (other)", "Diploma (Polytechnic / SCTE&VT)", "Other"];

/** CGPA → percentage for the eligibility check. 10-point scale uses the CBSE/UGC ×9.5 rule; others scale linearly. */
export function cgpaToPercent(cgpa: number, scale: number): number {
  if (!cgpa || !scale) return 0;
  const pct = scale === 10 ? cgpa * 9.5 : (cgpa / scale) * 100;
  return Math.round(Math.min(pct, 100) * 100) / 100;
}

/* ------------------------------------------------------------------ documents */
export type DocType = { type: string; label: string; required: boolean; hint: string; group: "Identity" | "Academic" | "Entrance tests" | "Category & other" };

export type DocContext = {
  programLevel: string;
  category?: string | null;
  pwd?: boolean;
  academics?: { level: string; status?: string }[];
  tests?: { test: string; test_other?: string }[];
  hasWorkExperience?: boolean;
};

const STATIC_DOCS: DocType[] = [
  { type: "photo", label: "Passport-size photograph", required: true, hint: "JPG/PNG, plain light background, face clearly visible", group: "Identity" },
  { type: "signature", label: "Signature", required: true, hint: "Sign on white paper with a dark pen, then scan", group: "Identity" },
  { type: "id_proof", label: "Additional photo ID (optional)", required: false, hint: "PAN / Passport / Voter ID — Aadhaar is already verified through DigiLocker", group: "Identity" },
  { type: "marksheet_10", label: "Class 10 marksheet / certificate", required: true, hint: "Also serves as date-of-birth proof", group: "Academic" },
  { type: "marksheet_12", label: "Class 12 (or Diploma) marksheet", required: true, hint: "PDF or image", group: "Academic" },
  { type: "marksheet_grad", label: "Graduation marksheets (all semesters / consolidated)", required: false, hint: "Final-year students: marksheets up to the last semester", group: "Academic" },
  { type: "degree_cert", label: "Graduation degree / provisional certificate", required: false, hint: "Not needed if you are in the final year", group: "Academic" },
  { type: "marksheet_pg", label: "Post-graduation marksheet", required: false, hint: "Only if you declared a post-graduate degree", group: "Academic" },
  { type: "migration_cert", label: "Migration / transfer certificate", required: false, hint: "Can also be submitted after admission", group: "Academic" },
  { type: "category_cert", label: "Category certificate (SC / ST / OBC-NCL / EWS)", required: false, hint: "Issued by a competent authority; OBC/EWS must be current", group: "Category & other" },
  { type: "pwd_cert", label: "Disability certificate (UDID)", required: false, hint: "Required if you declared a disability", group: "Category & other" },
  { type: "experience_cert", label: "Work experience certificate", required: false, hint: "Offer / relieving letter or employer certificate", group: "Category & other" },
  { type: "abc_card", label: "ABC / APAAR ID card (optional)", required: false, hint: "Download from DigiLocker → Issued documents → ABC ID", group: "Identity" },
];

/** Documents for this applicant: requirements follow the programme and what they declared (category, PwD, tests, academics). */
export function docTypesFor(ctx: DocContext): DocType[] {
  const pg = ctx.programLevel === "PG";
  const grad = ctx.academics?.find((a) => a.level === "graduation");
  const hasPg = !!ctx.academics?.some((a) => a.level === "post_graduation");
  const out: DocType[] = [];
  for (const d of STATIC_DOCS) {
    if (!pg && ["marksheet_grad", "degree_cert", "marksheet_pg"].includes(d.type)) continue;
    if (d.type === "marksheet_pg" && !hasPg) continue;
    let required = d.required;
    if (d.type === "marksheet_grad") required = pg;
    if (d.type === "degree_cert") required = pg && grad?.status !== "appearing";
    if (d.type === "category_cert") required = !!ctx.category && ctx.category !== "GEN";
    if (d.type === "pwd_cert") { if (!ctx.pwd) continue; required = true; }
    if (d.type === "experience_cert" && !ctx.hasWorkExperience) continue;
    if (d.type === "category_cert" && (!ctx.category || ctx.category === "GEN")) continue;
    out.push({ ...d, required });
  }
  for (const t of ctx.tests ?? []) {
    if (!t.test) continue;
    out.push({ type: scorecardType(t.test === "OTHER" ? t.test_other || "other" : t.test), label: `${testName(t.test, t.test_other)} scorecard`, required: true, hint: "Official scorecard / result page", group: "Entrance tests" });
  }
  return out;
}

const KNOWN = new Set(STATIC_DOCS.map((d) => d.type));
/** Accepts the static document types and per-test scorecards (scorecard_cat, scorecard_cuetpg, …). */
export function isKnownDocType(type: string): boolean {
  return KNOWN.has(type) || /^scorecard_[a-z0-9]{2,15}$/.test(type);
}
export function docLabel(type: string): string {
  const d = STATIC_DOCS.find((x) => x.type === type);
  if (d) return d.label;
  if (type.startsWith("scorecard_")) return `${type.slice(10).toUpperCase()} scorecard`;
  if (type === "marksheet_grad") return "Graduation marksheet";
  return type.replace(/_/g, " ");
}

/* ------------------------------------------------------------------ ABC / APAAR */
export const ABC_ID_RE = /^\d{12}$/;
/** Test mode only: a stable, plausible ABC ID per draft for the simulated DigiLocker (not a real ID). */
export function demoAbcId(seed: string): string {
  let h = 7;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) % 1e11;
  return "8" + String(h).padStart(11, "0");
}
export const formatAbcId = (id: string) => id.replace(/\D/g, "").slice(0, 12).replace(/(\d{4})(?=\d)/g, "$1 ").trim();

export const ABC_ABOUT =
  "The Academic Bank of Credits (ABC) ID — called APAAR ID (Automated Permanent Academic Account Registry, \"One Nation One Student ID\") — is a 12-digit number issued under the National Education Policy 2020. UGC requires every learner in an online / ODL programme to have one: the University uploads your credits, marksheets and degree to it, and you can carry the credits to another university.";

export const ABC_STEPS: { title: string; body: string }[] = [
  { title: "Open DigiLocker or the ABC portal", body: "Go to www.abc.gov.in (My Account → Student) or open the DigiLocker app / www.digilocker.gov.in." },
  { title: "Sign in with your Aadhaar-linked mobile", body: "Sign up or sign in to DigiLocker with your Aadhaar number and the OTP sent to your Aadhaar-linked mobile." },
  { title: "Find \"ABC ID\" / \"APAAR ID\"", body: "In DigiLocker search for \"ABC\" → choose \"Academic Bank of Credits — ABC ID Card\" (school students may see \"APAAR ID\")." },
  { title: "Fill and give consent", body: "Your Aadhaar details are pre-filled. Choose the identity type, select your institution if asked (or leave it — you can link Sri Sri University later), tick the consent and click Get Document." },
  { title: "Note the 12-digit ID", body: "Your ABC / APAAR ID card appears in DigiLocker → Issued Documents. Copy the 12-digit number into this form and, optionally, upload the card." },
];
export const ABC_LINKS = [
  { label: "ABC portal", href: "https://www.abc.gov.in" },
  { label: "DigiLocker", href: "https://www.digilocker.gov.in" },
];
