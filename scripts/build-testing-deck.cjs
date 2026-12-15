// Builds the SSU Online LMS testing guide (one slide per user story).
const path = require("path");
const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const fa = require("react-icons/fa");
const { applyTheme } = require("C:/Users/user/.claude/skills/synced/ffb47c69-97e7-4fcf-aa2e-11b7a20ad101_69111c44-0185-4593-b24b-198874f702da/pptx/scripts/apply_theme.js");

const ROOT = "C:/Users/user/.gemini/antigravity-ide/scratch/ODL_LMS";
const OUT = process.argv[2] || path.join(ROOT, "docs", "SSU_LMS_Testing_Guide.pptx");
const URL = "http://localhost:3100";

const THEME = {
  name: "SSU Terracotta",
  headFontFace: "Cambria",
  bodyFontFace: "Calibri",
  colors: {
    dk1: "2A1A14", lt1: "FFFFFF", dk2: "6E2A20", lt2: "FBF6EE",
    accent1: "9A3B2E", accent2: "D99A3E", accent3: "1F5F4A", accent4: "24456F", accent5: "EADBC4", accent6: "6B5A52",
    hlink: "24456F", folHlink: "6E2A20",
  },
};
const HEX = THEME.colors;

async function icon(Comp, color, size = 256) {
  const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(Comp, { color: "#" + color, size: String(size) }));
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return "image/png;base64," + png.toString("base64");
}

/** "Click **Save**" → runs with bold UI labels. */
function rich(str, base = {}) {
  return str.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((part) =>
    part.startsWith("**") ? { text: part.slice(2, -2), options: { ...base, bold: true } } : { text: part, options: { ...base } },
  );
}
/** Paragraph list → one array of runs with breakLine on the last run of each paragraph except the last. */
function paras(items, paraOpts) {
  const out = [];
  items.forEach((it, i) => {
    const runs = rich(it);
    // A leading bold label would make the list number bold too: lead with a plain zero-width run.
    if (it.startsWith("**")) runs.unshift({ text: "​", options: {} });
    runs.forEach((r, j) => {
      r.options = { ...r.options };
      if (j === 0) Object.assign(r.options, paraOpts());
      if (j === runs.length - 1 && i < items.length - 1) r.options.breakLine = true;
    });
    out.push(...runs);
  });
  return out;
}

(async () => {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE"; // 13.33 x 7.5
  pres.title = "SSU Online LMS — Testing Guide (v3)";
  pres.author = "SSU Online (CDOE)";
  pres.company = "Sri Sri University";
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
  const C = pres.SchemeColor;

  const ICON = {
    applicant: await icon(fa.FaUserPlus, HEX.lt1), admin: await icon(fa.FaUserShield, HEX.lt1), student: await icon(fa.FaUserGraduate, HEX.lt1),
    faculty: await icon(fa.FaChalkboardTeacher, HEX.lt1), mentor: await icon(fa.FaHandsHelping, HEX.lt1), evaluator: await icon(fa.FaClipboardCheck, HEX.lt1),
    proctor: await icon(fa.FaVideo, HEX.lt1), graduate: await icon(fa.FaGraduationCap, HEX.lt1), superadmin: await icon(fa.FaCrown, HEX.lt1), student2: await icon(fa.FaUserGraduate, HEX.lt1),
    globe: await icon(fa.FaGlobe, HEX.lt1), key: await icon(fa.FaKey, HEX.lt1), chrome: await icon(fa.FaWindowRestore, HEX.lt1), check: await icon(fa.FaClipboardList, HEX.lt1),
    bug: await icon(fa.FaBug, HEX.lt1), lock: await icon(fa.FaLock, HEX.lt1), flag: await icon(fa.FaFlagCheckered, HEX.lt1),
  };
  const ICON_BIG = {
    applicant: await icon(fa.FaUserPlus, HEX.accent2), admissions: await icon(fa.FaFileSignature, HEX.accent2), student: await icon(fa.FaUserGraduate, HEX.accent2),
    staff: await icon(fa.FaChalkboardTeacher, HEX.accent2), admin: await icon(fa.FaUniversity, HEX.accent2),
  };

  const building = path.join(ROOT, "apps/web/public/brand/ssu-iconic-building.jpg");
  const meta = await sharp(building).metadata();
  // Cover-crop the building into a 5.6" x 7.5" panel.
  const panelW = 5.6, panelH = 7.5;
  const scale = Math.max(panelW / meta.width, panelH / meta.height);
  const imgW = meta.width * scale, imgH = meta.height * scale;
  const logo = path.join(ROOT, "apps/web/public/brand/ssu-logo.png");
  const lm = await sharp(logo).metadata();

  /* ---------------------------------------------------------------- layouts */
  pres.defineSlideMaster({
    title: "Title (dark)",
    background: { color: C.text2 },
    objects: [
      { placeholder: { options: { name: "title", type: "title", x: 0.7, y: 1.9, w: 6.6, h: 1.9, fontFace: THEME.headFontFace, fontSize: 40, bold: true, color: C.background1, valign: "bottom", align: "left", margin: 0 }, text: "" } },
      { placeholder: { options: { name: "body", type: "body", x: 0.7, y: 4.0, w: 6.6, h: 1.4, fontSize: 18, color: C.accent5, valign: "top", margin: 0 }, text: "" } },
    ],
  });
  pres.defineSlideMaster({
    title: "Section divider",
    background: { color: C.accent1 },
    objects: [
      { placeholder: { options: { name: "title", type: "title", x: 0.7, y: 3.0, w: 8.6, h: 1.1, fontFace: THEME.headFontFace, fontSize: 40, bold: true, color: C.background1, valign: "bottom", align: "left", margin: 0 }, text: "" } },
      { placeholder: { options: { name: "body", type: "body", x: 0.7, y: 4.25, w: 8.6, h: 1.3, fontSize: 18, color: C.accent5, valign: "top", margin: 0 }, text: "" } },
      { text: { text: "SSU Online LMS · Testing guide", options: { x: 0.7, y: 6.9, w: 6, h: 0.3, fontSize: 10, color: C.accent5, margin: 0 } } },
    ],
    slideNumber: { x: 12.1, y: 6.9, w: 0.6, h: 0.3, fontSize: 10, color: C.accent5, align: "right" },
  });
  pres.defineSlideMaster({
    title: "Title only",
    background: { color: C.background1 },
    objects: [
      { placeholder: { options: { name: "title", type: "title", x: 0.6, y: 0.35, w: 12.1, h: 0.75, fontFace: THEME.headFontFace, fontSize: 30, bold: true, color: C.text2, valign: "middle", align: "left", margin: 0 }, text: "" } },
      { text: { text: "SSU Online LMS · Testing guide · " + URL, options: { x: 0.6, y: 7.05, w: 7, h: 0.3, fontSize: 10, color: C.accent6, margin: 0 } } },
    ],
    slideNumber: { x: 12.1, y: 7.05, w: 0.6, h: 0.3, fontSize: 10, color: C.accent6, align: "right" },
  });

  /* ---------------------------------------------------------------- helpers */
  let section = "Introduction";
  const add = (masterName) => pres.addSlide({ masterName, sectionTitle: section });
  const circleIcon = (slide, data, x, y, d, fill, name) => {
    slide.addShape(pres.shapes.OVAL, { x, y, w: d, h: d, fill: { color: fill }, line: { color: fill }, objectName: name + " circle" });
    const p = d * 0.25;
    slide.addImage({ data, x: x + p, y: y + p, w: d - 2 * p, h: d - 2 * p, objectName: name + " icon" });
  };
  const card = (slide, x, y, w, h, fill, transparency, name) =>
    slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.12, fill: { color: fill, transparency }, line: { color: fill, transparency }, objectName: name });

  function divider(title, body, bigIcon) {
    const s = add("Section divider");
    s.addText(title, { placeholder: "title" });
    s.addText(body, { placeholder: "body" });
    s.addShape(pres.shapes.OVAL, { x: 9.9, y: 2.2, w: 2.6, h: 2.6, fill: { color: C.text2 }, line: { color: C.text2 }, objectName: "Section icon circle" });
    s.addImage({ data: bigIcon, x: 10.55, y: 2.85, w: 1.3, h: 1.3, objectName: "Section icon" });
    return s;
  }

  const ROLE_ACCOUNT = {
    admin: "admin.olcell@srisriuniversity.edu.in", student: "arjun.sem1@srisriuniversity.edu.in", student2: "kavya.sem2@srisriuniversity.edu.in",
    graduate: "student39@srisriuniversity.edu.in", faculty: "faculty.anjali@srisriuniversity.edu.in", mentor: "mentor.suresh@srisriuniversity.edu.in",
    evaluator: "evaluator.meera@srisriuniversity.edu.in", proctor: "proctor.ravi@srisriuniversity.edu.in", superadmin: "superadmin@srisriuniversity.edu.in",
  };
  const ROLE_FILL = { student2: C.accent3, admin: C.accent1, superadmin: C.accent1, student: C.accent3, graduate: C.accent3, faculty: C.text2, mentor: C.accent4, evaluator: C.accent6, proctor: C.accent6 };

  /**
   * Story slide: title, user-story sentence, numbered steps (left), and three cards (right): sign in, expected, also try.
   */
  function story({ id, title, as, role, start, steps, expected, also }) {
    const s = add("Title only");
    s.addText([{ text: id + "  ", options: { color: C.accent2 } }, { text: title }], { placeholder: "title" });
    s.addText(as, { x: 0.6, y: 1.12, w: 12.1, h: 0.45, fontSize: 15, italic: true, color: C.accent6, margin: 0, isTextBox: true, objectName: "User story" });

    // Steps
    s.addText("Steps", { x: 0.6, y: 1.8, w: 6.9, h: 0.35, fontSize: 13, bold: true, color: C.accent1, margin: 0, isTextBox: true, objectName: "Steps label" });
    s.addText(paras(steps, () => ({ bullet: { type: "number", style: "arabicPeriod" }, paraSpaceAfter: 7, indentLevel: 0 })), {
      x: 0.6, y: 2.2, w: 6.9, h: 4.35, fontSize: 14, color: C.text1, valign: "top", margin: [0, 2, 0, 0], isTextBox: true, objectName: "Steps",
    });
    s.addText([{ text: "Result:  ", options: { bold: true, color: C.accent1 } }, { text: "☐ Pass     ☐ Fail     Notes: ____________________________" }], {
      x: 0.6, y: 6.6, w: 6.9, h: 0.35, fontSize: 12, color: C.accent6, margin: 0, isTextBox: true, objectName: "Result line",
    });

    // Right column
    const rx = 7.85, rw = 4.85;
    card(s, rx, 1.8, rw, 1.0, C.accent5, 40, "Sign-in card");
    circleIcon(s, ICON[role], rx + 0.18, 1.98, 0.64, ROLE_FILL[role], "Role");
    s.addText([
      { text: role === "applicant" ? "Start at" : "Sign in as", options: { fontSize: 11, bold: true, color: C.accent1, breakLine: true } },
      { text: role === "applicant" ? start : ROLE_ACCOUNT[role], options: { fontSize: 13, color: C.text1, breakLine: true } },
      { text: role === "applicant" ? ROLE_ACCOUNT[role] : "Start at " + start, options: { fontSize: 11, color: C.accent6 } },
    ], { x: rx + 0.95, y: 1.86, w: rw - 1.05, h: 0.88, valign: "middle", margin: 0, isTextBox: true, objectName: "Sign-in text" });

    const ey = 2.95, eh = 2.15;
    card(s, rx, ey, rw, eh, C.accent3, 88, "Expected card");
    s.addText("Expected result", { x: rx + 0.25, y: ey + 0.12, w: rw - 0.5, h: 0.3, fontSize: 13, bold: true, color: C.accent3, margin: 0, isTextBox: true, objectName: "Expected label" });
    s.addText(paras(expected, () => ({ bullet: { code: "2713" }, paraSpaceAfter: 4 })), {
      x: rx + 0.25, y: ey + 0.45, w: rw - 0.45, h: eh - 0.55, fontSize: 14, color: C.text1, valign: "top", margin: 0, isTextBox: true, objectName: "Expected",
    });

    const ay = 5.25, ah = 1.7;
    card(s, rx, ay, rw, ah, C.accent2, 82, "Also-try card");
    s.addText("Also try (should be refused / handled)", { x: rx + 0.25, y: ay + 0.12, w: rw - 0.5, h: 0.3, fontSize: 13, bold: true, color: C.text2, margin: 0, isTextBox: true, objectName: "Also label" });
    s.addText(paras(also, () => ({ bullet: true, paraSpaceAfter: 3 })), {
      x: rx + 0.25, y: ay + 0.45, w: rw - 0.45, h: ah - 0.52, fontSize: 14, color: C.text1, valign: "top", margin: 0, isTextBox: true, objectName: "Also try",
    });
    return s;
  }

  /* ================================================================ 1. Title */
  pres.addSection({ title: section });
  {
    const s = add("Title (dark)");
    s.addImage({ path: building, x: 13.333 - panelW, y: 0, w: panelW, h: panelH, sizing: { type: "cover", w: panelW, h: panelH }, objectName: "SSU iconic building" });
    s.addImage({ path: logo, x: 0.7, y: 0.7, w: 0.9 * (lm.width / lm.height), h: 0.9, objectName: "SSU logo" });
    s.addText("Testing guide: learning, exams, promotion and degree", { placeholder: "title" });
    s.addText([
      { text: "SSU Online LMS · Admin, Faculty and Student", options: { breakLine: true } },
      { text: "Build of 19 Nov 2026 · open " + URL, options: { color: C.accent2 } },
    ], { placeholder: "body" });
    s.addText("Best of East and West", { x: 0.7, y: 6.55, w: 6, h: 0.4, fontSize: 14, italic: true, color: C.accent2, fontFace: THEME.headFontFace, margin: 0, isTextBox: true, objectName: "Tagline" });
    s.addNotes("Each test-case slide is a script: sign in as shown, follow the numbered steps, compare with the expected result, try the failure cases, tick Pass or Fail.");
  }

  /* ================================================================ 2. Requirements → where */
  {
    const s = add("Title only");
    s.addText("Your six requirements: where each one is", { placeholder: "title" });
    const hdr = (t) => ({ text: t, options: { bold: true, color: C.background1, fill: { color: C.accent1 } } });
    const rows = [
      [hdr("#"), hdr("Requirement"), hdr("Status"), hdr("Test case")],
      ["1", "Admission archived; students sign in with login ID + password; forgot / reset password", "Done", "TC-01, TC-02"],
      ["2", "Use cases for Admin, Faculty, Student with sample data", "Done", "TC-03 – TC-13"],
      ["3", "Credentials; 4 programmes; learners in semester 1 and 2", "Done", "Slides 4 – 5"],
      ["4", "Proctored exam → pass → next semester → degree → approval → download + email", "Done (proctoring simulated)", "TC-09 – TC-12"],
      ["5", "Admin configures programmes, semesters, courses, chapters; text, video, quiz, live class (admin and faculty); assign faculty; analytics", "Done", "TC-03 – TC-07"],
      ["6", "UGC guideline check + this guide", "Done", "Slides 24 – 25"],
    ];
    s.addTable(rows, { x: 0.6, y: 1.35, w: 12.1, colW: [0.6, 7.4, 2.4, 1.7], fontSize: 14, color: C.text1, border: { type: "solid", pt: 0.75, color: HEX.accent5 }, rowH: 0.62, valign: "middle", margin: [0.04, 0.12, 0.04, 0.12], objectName: "Requirements table" });
    s.addText("Only the third-party proctoring connection remains: it is simulated by lightweight code until the vendor is contracted.", { x: 0.6, y: 6.35, w: 12.1, h: 0.4, fontSize: 14, italic: true, color: C.accent6, margin: 0, isTextBox: true, objectName: "Remaining note" });
  }

  /* ================================================================ 3. Before you start */
  {
    const s = add("Title only");
    s.addText("Before you start", { placeholder: "title" });
    const cards = [
      { icon: ICON.globe, title: "Open the app", body: ["Go to **" + URL + "** (Chrome or Edge)", "Down? In the project folder run **scripts/serve-prod.ps1**", "Fresh test data any time: **pnpm db:seed:testing**"] },
      { icon: ICON.key, title: "Codes and emails", body: ["CAPTCHA: tick **I'm not a robot**", "No real emails in test mode: they are printed in **%TEMP%\\ssu-prod.log**", "Reset links appear there too"] },
      { icon: ICON.chrome, title: "Proctored exams", body: ["No webcam needed: a **simulated camera** starts automatically", "Answers cycle **A, B, C, D** (slide 22)", "Each attempt is 30 minutes"] },
      { icon: ICON.check, title: "One window per person", body: ["Use a private window for each account", "Tick Pass / Fail on each slide", "For failures: URL, account, step, screenshot"] },
    ];
    cards.forEach((c, i) => {
      const x = 0.6 + (i % 2) * 6.15, y = 1.5 + Math.floor(i / 2) * 2.75;
      card(s, x, y, 5.95, 2.5, C.accent5, 45, "Card " + c.title);
      circleIcon(s, c.icon, x + 0.3, y + 0.3, 0.75, C.accent1, c.title);
      s.addText(c.title, { x: x + 1.25, y: y + 0.3, w: 4.5, h: 0.75, fontSize: 18, bold: true, color: C.text2, valign: "middle", margin: 0, isTextBox: true, objectName: c.title + " title" });
      s.addText(paras(c.body, () => ({ bullet: true, paraSpaceAfter: 4 })), { x: x + 0.3, y: y + 1.15, w: 5.4, h: 1.25, fontSize: 14, color: C.text1, valign: "top", margin: 0, isTextBox: true, objectName: c.title + " body" });
    });
  }

  /* ================================================================ 4. Credentials */
  {
    const s = add("Title only");
    s.addText("Credentials", { placeholder: "title" });
    s.addText([{ text: "Password for every account: " }, { text: "Ssu@2026!", options: { bold: true, color: C.accent1 } }, { text: "   ·   all emails end in @srisriuniversity.edu.in" }], { x: 0.6, y: 1.12, w: 12.1, h: 0.4, fontSize: 15, color: C.text1, margin: 0, isTextBox: true, objectName: "Password note" });
    const hdr = (t) => ({ text: t, options: { bold: true, color: C.background1, fill: { color: C.accent1 } } });
    const rows = [
      [hdr("Role"), hdr("Login ID (email)"), hdr("Sign-in tab"), hdr("What it is for")],
      ["Admin (OL Cell)", "admin.olcell@", "Staff", "Programmes, content, results, degrees, analytics"],
      ["Super admin (Registrar)", "superadmin@", "Staff", "Approves degree certificates; users and roles"],
      ["Faculty", "faculty.anjali@  ·  faculty.priya@", "Staff", "Teach PGDBA101/201 and PGDBA102/202 (anjali also MBA101)"],
      ["Mentor · Evaluator · Proctor", "mentor.suresh@ · evaluator.meera@ · proctor.ravi@", "Staff", "Mentoring, blind marking, exam flags"],
      ["Student, Semester 1", "arjun.sem1@", "Student", "PGDBA, takes the Semester 1 exams, gets promoted"],
      ["Student, Semester 2", "kavya.sem2@", "Student", "PGDBA, takes the Semester 2 exams, gets the degree"],
      ["More PGDBA learners", "sneha.mohapatra@ · rahul.behera@ · pooja.nayak@ · deepak.sahoo@ · aditya.rath@ · ipsita.panda@ · manas.jena@ · subhashree.das@", "Student", "Different progress, risk and backlog states"],
      ["MBA learners", "student05@ (sem 1) · student30@ (sem 2) · student39@ (graduate)", "Student", "Larger cohorts, full history"],
    ];
    s.addTable(rows, { x: 0.6, y: 1.65, w: 12.1, colW: [2.6, 4.6, 1.3, 3.6], fontSize: 13, color: C.text1, border: { type: "solid", pt: 0.75, color: HEX.accent5 }, rowH: 0.5, valign: "middle", margin: [0.03, 0.1, 0.03, 0.1], objectName: "Credentials table" });
  }

  /* ================================================================ 5. Test data map */
  {
    const s = add("Title only");
    s.addText("Sample data: 4 programmes, learners at every stage", { placeholder: "title" });
    const progs = [
      { k: "PGDBA", t: "PG Diploma in Business Analytics", d: "2 semesters · 2 courses each · 3 chapters per course (video, text note, PDF, quiz) · live classes · exams open now", items: ["Jul-2026 batch: 5 learners in Semester 1 (arjun.sem1)", "Jan-2026 batch: 4 in Semester 2 (kavya.sem2), 1 in BACKLOG"] },
      { k: "MBA", t: "Master of Business Administration", d: "4 semesters · 6 courses in Sem 1, 3 in Sem 2 · 54 chapters", items: ["Jul-2026: 25 learners in Semester 1 (student05)", "Jan-2026: 5 in Semester 2, 1 in BACKLOG"] },
      { k: "MCA", t: "Master of Computer Applications", d: "4 semesters · 6 courses in Sem 1", items: ["Jul-2026: 3 learners in Semester 1"] },
      { k: "BBA", t: "Bachelor of Business Administration", d: "6 semesters · completed batch", items: ["Jan-2023: graduate (student39) and alumni (student40) with certificates"] },
    ];
    progs.forEach((p, i) => {
      const x = 0.6 + i * 3.08, y = 1.4;
      card(s, x, y, 2.9, 5.35, i === 0 ? C.accent2 : C.accent5, i === 0 ? 78 : 45, "Programme " + p.k);
      s.addText(p.k, { x: x + 0.25, y: y + 0.25, w: 2.4, h: 0.55, fontSize: 24, bold: true, color: C.accent1, fontFace: THEME.headFontFace, margin: 0, isTextBox: true, objectName: p.k + " code" });
      s.addText(p.t, { x: x + 0.25, y: y + 0.85, w: 2.45, h: 0.7, fontSize: 14, bold: true, color: C.text2, valign: "top", margin: 0, isTextBox: true, objectName: p.k + " name" });
      s.addText(p.d, { x: x + 0.25, y: y + 1.6, w: 2.45, h: 1.45, fontSize: 13, color: C.text1, valign: "top", margin: 0, isTextBox: true, objectName: p.k + " detail" });
      s.addText(paras(p.items, () => ({ bullet: true, paraSpaceAfter: 5 })), { x: x + 0.25, y: y + 3.1, w: 2.5, h: 2.1, fontSize: 13, color: C.text1, valign: "top", margin: 0, isTextBox: true, objectName: p.k + " learners" });
    });
  }

  /* ================================================================ A. Sign-in */
  section = "A · Sign-in and accounts";
  pres.addSection({ title: section });
  divider("A · Sign-in and accounts", "Admission now runs on the separate admissions portal. Learners arrive here with a login ID (email) and password.", ICON_BIG.student);

  story({
    id: "TC-01", title: "Sign in, forgot password, change password", role: "student", start: "/login",
    as: "As a learner, I sign in with the login ID and password from the admissions portal, and can recover it myself.",
    steps: [
      "Open **/login** → **Student** tab → email **arjun.sem1@…**, password **Ssu@2026!**, tick the CAPTCHA → **Sign in**",
      "Sign out (top-right menu). On /login click **Forgot password?** → enter the email → **Send reset link**",
      "Open the link printed in **%TEMP%\\ssu-prod.log** (subject \"Reset your SSU Online password\")",
      "Set a new password (8+ characters with a letter and a digit) → you return to /login with \"Password updated\"",
      "Sign in with the new password → **My profile → Security** → **Change password** back to **Ssu@2026!**",
    ],
    expected: ["Lands on the student dashboard (PGDBA, Semester 1)", "Reset link works once, expires in 1 hour", "Wrong current password is refused"],
    also: ["Forgot password for an unknown email → same generic message", "Reuse the reset link → \"expired\""],
  });

  story({
    id: "TC-02", title: "Admission archived; accounts come from the portal", role: "admin", start: "/admin/students",
    as: "As the OL Cell, I receive admitted learners from the admissions portal instead of running admissions here.",
    steps: [
      "Open **/apply** and **/admin/admissions** → both show \"not found\" (module archived, code kept)",
      "**Students → Import** → download the CSV template: note the optional **password** column",
      "Fill one row (programme **PGDBA**, batch **Jul-2026**, password e.g. **Welcome@2026**) → upload → **Import**",
      "Sign in as that learner with that password",
      "Automation: the portal calls **POST /api/v1/students/import** (API key) with the same fields",
    ],
    expected: ["Learner enrolled with an enrolment ID and mentor", "Without a password, a \"set your password\" email is sent", "No \"Apply\" buttons in the portal"],
    also: ["Password without a digit → row rejected", "Same learner imported twice → reported as already enrolled"],
  });

  /* ================================================================ B. Admin configures */
  section = "B · Programmes and content";
  pres.addSection({ title: section });
  divider("B · Programmes and content", "The OL Cell configures programmes, semesters, courses and chapters, and authors content together with faculty.", ICON_BIG.admin);

  story({
    id: "TC-03", title: "Configure a programme: semesters, courses, chapters", role: "admin", start: "/admin/programs",
    as: "As the OL Cell, I set up a programme with its semesters, courses per semester and chapters per course.",
    steps: [
      "**Programs → New program**: code **TEST1**, name, level, duration **2 semesters** → Create",
      "Tab **Semesters**: set credits per semester → Save",
      "Tab **Curriculum** → **Add subject** in Semester 1 (code, name, credits) and in Semester 2",
      "Add a **module** to the course (Unit 1) → **Manage content**",
      "In the content manager, under the module click **Add chapter** → set **Number of chapters** = 4 → Save",
    ],
    expected: ["Semesters created from the duration", "Courses appear under each semester", "Chapter 1…4 created and chained (each unlocks after the previous quiz)"],
    also: ["Duplicate course code in one programme → refused", "Programme code already in use → refused"],
  });

  story({
    id: "TC-04", title: "Chapter content by admin: text, video, quiz, live class", role: "admin", start: "Programs → PGDBA → Curriculum → Manage content",
    as: "As the OL Cell, I add every kind of chapter content myself, not only through faculty.",
    steps: [
      "Select a chapter → **Content** → Type **READING**, title **U1-My Notes-04**, write the **Text** → Add → **Publish**",
      "**Content** → Type **VIDEO**, title **U1-My Video-05**, tab Source: primary + backup URL → Add → **Publish**",
      "**Live class** → title, batch, date, start time (IST), minutes → **Schedule**",
      "Below the content manager: **New quiz** → pick the chapter, explicit questions or rules → **Publish**",
    ],
    expected: ["Text note publishes without a file", "Live class gets a Teams link; batch is notified", "Quiz appears in the Quizzes list"],
    also: ["Title not in U<unit>-<Topic>-<NN> form → refused", "Live class in the past → refused"],
  });

  story({
    id: "TC-05", title: "Assign a course to a faculty member", role: "admin", start: "Programs → PGDBA → Faculty tab",
    as: "As the OL Cell, I decide which faculty member teaches each course in each batch.",
    steps: [
      "Open **Programs → PGDBA** → tab **Faculty**",
      "In the matrix pick a faculty member for **PGDBA102 × Jul-2026** (e.g. change to faculty.anjali) → Save",
      "Sign in as that faculty member → **My Subjects** shows the course",
      "Change it back to **faculty.priya**",
    ],
    expected: ["One faculty per course per batch", "The course appears / disappears from the faculty workspace"],
    also: ["Faculty opens a course not assigned → refused"],
  });

  story({
    id: "TC-06", title: "Faculty authors the same chapter content", role: "faculty", start: "/faculty/subjects",
    as: "As faculty, I build chapters with text, recorded video, quizzes and live classes for my courses.",
    steps: [
      "**My Subjects → PGDBA101 Business Statistics**",
      "Pick a chapter → **Content**: add a text note and a video (as in TC-04) → **Publish**",
      "**Live class** → schedule one for tomorrow",
      "**Quizzes → New quiz** for the chapter; **Question Bank** to add questions",
      "**Class Sessions**: see the live classes, join link, attendance",
    ],
    expected: ["Same content manager as the admin", "Learners of the batch notified of the live class"],
    also: ["Open another faculty member's course by URL → refused"],
  });

  story({
    id: "TC-07", title: "Learner analytics per programme", role: "admin", start: "/admin/analytics",
    as: "As the OL Cell, I see the overall progress of every learner in each programme.",
    steps: [
      "Sidebar **Learner analytics** → programme tab **PGDBA**",
      "Read the cards: active learners, average completion, quiz score, attendance, at risk, CGPA",
      "Filter **Semester 2**; sort by **Risk (high first)**",
      "Click **Arjun Patnaik** → student page → **Learning progress** per course",
      "**Export CSV**",
    ],
    expected: ["Each learner: semester and programme completion, quiz avg, attendance, CGPA, risk", "Inactive learners rise to the top when sorted by risk"],
    also: ["A student opening /admin/analytics → sent away"],
  });

  /* ================================================================ C. Student learning */
  section = "C · Student learning";
  pres.addSection({ title: section });
  divider("C · Student learning", "Chapters unlock as the learner progresses: video, text note, PDF, chapter quiz, live class.", ICON_BIG.student);

  story({
    id: "TC-08", title: "Learn chapter by chapter", role: "student", start: "/student",
    as: "As a learner, I study each chapter and unlock the next by passing its quiz.",
    steps: [
      "Dashboard: programme PGDBA, Semester 1, today's classes, progress",
      "**My Subjects → Business Statistics** → Chapter 1: play the video (try **Use backup**), open the text note, **Mark as done**",
      "Chapter 2 → see the **Live class** card (Join opens 15 min before)",
      "Take the **chapter quiz** (answers: A, B, C, D in order) → pass ≥ 40%",
      "Chapter 3 is now unlocked; **Live Classes** shows the schedule and past recordings",
    ],
    expected: ["Progress updates on dashboard and admin analytics", "Locked chapter shows its unlock rule"],
    also: ["Open a locked chapter URL → blocked"],
  });

  /* ================================================================ D. Exam to degree */
  section = "D · Proctored exam to degree";
  pres.addSection({ title: section });
  divider("D · Proctored exam to degree", "Semester 1 exam → promotion opens Semester 2 → Semester 2 exam → degree → approval → download and email.", ICON_BIG.staff);

  story({
    id: "TC-09", title: "Proctored term-end exam (Semester 1)", role: "student", start: "/student/exams",
    as: "As a learner, I register and write a remotely proctored exam from home.",
    steps: [
      "**Exams** → \"Term-End Examination – Semester 1 (testing window)\" → **Register for 2 exams** → hall tickets",
      "Exam **PGDBA101** → **Start** → **Allow camera & microphone** (simulated camera if no webcam) → Continue",
      "**Capture photo** → **Verify identity** → Continue → tick both consents → Continue → **Start exam**",
      "Answer 10 questions with **Save & next** (A, B, C, D, A, B, C, D, A, B) → **Submit exam** → **Submit now**",
      "Repeat for **PGDBA102**",
    ],
    expected: ["Score 70/70 per exam (auto-graded)", "Proctor sees the attempt and flags (TC-13)"],
    also: ["Switch browser tab during the exam → flag recorded", "Leave it open past 30 minutes → auto-submitted"],
  });

  story({
    id: "TC-10", title: "Results and promotion: Semester 2 opens", role: "admin", start: "/admin/results",
    as: "As the Controller of Examinations, I publish results and the promotion engine moves passed learners on.",
    steps: [
      "**Results & Promotion** → programme **PGDBA**, batch **Jul-2026**, **Semester 1**",
      "**Compute results (preview)** → check Arjun: both courses pass",
      "**Publish results** → confirm",
      "**Run promotion engine** → confirm",
      "As **arjun.sem1**: **My Subjects** shows **Semester 2** courses; notification \"Promoted to semester 2\"",
    ],
    expected: ["Arjun: Semester 2, ACTIVE, SGPA shown in Results", "Learners who did not write → BACKLOG (rule: pass every course)"],
    also: ["Publish while scripts are unmarked → disabled"],
  });

  story({
    id: "TC-11", title: "Final semester: exam and degree eligibility", role: "student2", start: "/student/exams",
    as: "As a final-semester learner, passing my last exams makes me eligible for the degree.",
    steps: [
      "Sign in as **kavya.sem2@…** → **Exams** → Semester 2 (testing window) → **Register**",
      "Write **PGDBA201** and **PGDBA202** as in TC-09 (A, B, C, D … B)",
      "Admin: **Results** → PGDBA · **Jan-2026** · **Semester 2** → **Publish results** → **Run promotion engine**",
      "Kavya: **Certificates** says the degree is being issued",
    ],
    expected: ["Kavya → DEGREE_ELIGIBLE", "Notification \"You have completed …\""],
    also: ["Subhashree (backlog) is not eligible"],
  });

  story({
    id: "TC-12", title: "Degree: issue → approve → download + email", role: "superadmin", start: "Results → Degrees & alumni",
    as: "As the University, I release a degree only after a second person approves it; the learner then downloads it.",
    steps: [
      "Admin: **Results → Degrees & alumni** → status **Degree eligible** → Kavya → **Degree** → confirm",
      "Badge shows **awaiting approval**; the same admin's **Approve** is refused",
      "Sign in as **superadmin@…** → same page → **Approve**",
      "Kavya: **Certificates** → **PDF** downloads; **Notifications** \"Your degree certificate is ready\"",
      "Email: subject \"Your degree certificate is ready\" in the server log; scan / open the **verify** link",
    ],
    expected: ["Kavya → GRADUATED", "Verify page: \"Valid certificate\""],
    also: ["Before approval: no download, verify says \"Not yet issued\""],
  });

  /* ================================================================ 18. Answer key */
  {
    const s = add("Title only");
    s.addText("Exam and quiz answer key (test data)", { placeholder: "title" });
    s.addText("Every PGDBA term-end paper has 10 questions of 7 marks. In every course the answers follow the same order:", { x: 0.6, y: 1.2, w: 12.1, h: 0.4, fontSize: 15, color: C.text1, margin: 0, isTextBox: true, objectName: "Key intro" });
    const keys = ["A", "B", "C", "D", "A", "B", "C", "D", "A", "B"];
    keys.forEach((k, i) => {
      const x = 0.6 + i * 1.22, y = 1.95;
      card(s, x, y, 1.08, 1.5, i % 2 ? C.accent5 : C.accent2, i % 2 ? 40 : 75, "Answer " + (i + 1));
      s.addText(`Q${i + 1}`, { x, y: y + 0.12, w: 1.08, h: 0.35, fontSize: 13, color: C.accent6, align: "center", margin: 0, isTextBox: true, objectName: "Q label " + (i + 1) });
      s.addText(k, { x, y: y + 0.45, w: 1.08, h: 0.85, fontSize: 40, bold: true, color: C.accent1, fontFace: THEME.headFontFace, align: "center", margin: 0, isTextBox: true, objectName: "Q answer " + (i + 1) });
    });
    s.addText(paras([
      "Chapter quizzes (4 questions): **A, B, C, D**",
      "Pass mark: 40 out of 100 (external 70 + internal 30). 6 correct answers are enough.",
      "Want to test a failure? Answer only 2 – 3 correctly: the learner goes to **BACKLOG** and stays in the semester.",
      "Full key with question text: **docs/TEST_ANSWER_KEY.md**",
    ], () => ({ bullet: true, paraSpaceAfter: 6 })), { x: 0.6, y: 3.8, w: 12.1, h: 2.8, fontSize: 15, color: C.text1, valign: "top", margin: 0, isTextBox: true, objectName: "Key notes" });
  }

  /* ================================================================ E. Staff roles */
  section = "E · Other roles";
  pres.addSection({ title: section });

  story({
    id: "TC-13", title: "Mentor, evaluator and proctor", role: "proctor", start: "/proctor",
    as: "As exam and support staff, I see what my role needs and nothing more.",
    steps: [
      "**proctor.ravi@…** → **/proctor**: Arjun's / Kavya's attempts with flags → open one → timeline",
      "**Terminate** needs a reason (try on an MBA attempt only)",
      "**evaluator.meera@…** → script queue is anonymous; objective PGDBA papers need no marking",
      "**mentor.suresh@…** → **My Learners**: PGDBA learners by risk → log an interaction",
    ],
    expected: ["Each role sees only its own workspace", "Mentor's log appears on the learner's history"],
    also: ["A student opening /admin or /proctor → sent away"],
  });

  /* ================================================================ 21. UGC check */
  {
    const s = add("Title only");
    s.addText("UGC guideline check", { placeholder: "title" });
    const hdr = (t) => ({ text: t, options: { bold: true, color: C.background1, fill: { color: C.accent1 } } });
    const rows = [
      [hdr("Area (UGC Online / ODL Regulations, LMS checklist)"), hdr("In this LMS"), hdr("Status")],
      ["Role-based login, CAPTCHA, password recovery, MFA for staff", "/login, /forgot-password, /me/security", "Built"],
      ["Learner identity: Aadhaar + ABC / APAAR ID", "Captured by the admissions portal; Aadhaar flag at the exam check", "Via portal"],
      ["Four-quadrant content; chapter / unit structure; U-Topic-NN names", "Content manager (admin and faculty)", "Built"],
      ["Interactive video, backup video host, live classes", "Player checkpoints, backup URL, chapter live classes", "Built"],
      ["Assessment: quizzes, assignments, Turnitin, 30 / 70 weightage", "Quizzes, assignments; Turnitin adapter", "Built / stub"],
      ["Proctored exams: identity, AI flags, eye-tracking, 5-year retention", "Exam checks and room; proctor console", "Simulated"],
      ["Results, promotion, credits, SGPA / CGPA, degree with QR", "Results & Promotion; degrees with approval", "Built"],
      ["Analytics: progress, engagement, dropout risk; mentoring ≤ 250", "Learner analytics, faculty analytics, mentors", "Built"],
      ["Policies, data in India, accessibility, audit logs", "Compliance (UGC) page, 139 items", "Built"],
    ];
    s.addTable(rows, { x: 0.6, y: 1.3, w: 12.1, colW: [5.6, 4.9, 1.6], fontSize: 13, color: C.text1, border: { type: "solid", pt: 0.75, color: HEX.accent5 }, rowH: 0.5, valign: "middle", margin: [0.03, 0.1, 0.03, 0.1], objectName: "UGC table" });
    s.addText("Full matrix with evidence tests: Admin → Compliance (UGC) and docs/COMPLIANCE_MATRIX.md.", { x: 0.6, y: 6.5, w: 12.1, h: 0.35, fontSize: 13, italic: true, color: C.accent6, margin: 0, isTextBox: true, objectName: "UGC note" });
  }

  /* ================================================================ 22. Remaining + reset */
  section = "Wrap-up";
  pres.addSection({ title: section });
  {
    const s = add("Title only");
    s.addText("What remains, and how to reset", { placeholder: "title" });
    const items = [
      { ic: ICON.flag, t: "Remaining: vendors", b: ["**Proctoring** (e.g. Mettl): set ADAPTER_PROCTORING and keys; the simulation switches off", "Also mock today: payment, email, SMS, Teams, Turnitin, DigiLocker"] },
      { ic: ICON.check, t: "Reset test data", b: ["**pnpm db:seed:testing** recreates PGDBA learners, exams (open 30 days) and progress", "Run it after a full **pnpm db:seed**"] },
      { ic: ICON.bug, t: "If something fails", b: ["Server log: **%TEMP%\\ssu-prod.log**", "Free Supabase pauses after 7 idle days: resume it in the Supabase dashboard"] },
    ];
    items.forEach((c, i) => {
      const x = 0.6 + i * 4.1, y = 1.6;
      card(s, x, y, 3.9, 4.4, i === 0 ? C.accent2 : C.accent5, i === 0 ? 78 : 45, "Card " + c.t);
      circleIcon(s, c.ic, x + 0.3, y + 0.35, 0.8, C.accent1, c.t);
      s.addText(c.t, { x: x + 0.3, y: y + 1.35, w: 3.3, h: 0.5, fontSize: 20, bold: true, color: C.text2, fontFace: THEME.headFontFace, margin: 0, isTextBox: true, objectName: c.t + " title" });
      s.addText(paras(c.b, () => ({ bullet: true, paraSpaceAfter: 8 })), { x: x + 0.3, y: y + 2.0, w: 3.35, h: 2.3, fontSize: 15, color: C.text1, valign: "top", margin: 0, isTextBox: true, objectName: c.t + " body" });
    });
  }

  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("wrote", OUT);
})().catch((e) => { console.error(e); process.exit(1); });
