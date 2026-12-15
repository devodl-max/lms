// SSU Online LMS — status deck for management: built use cases (screenshots) + next steps.
const path = require("path");
const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const fa = require("react-icons/fa");
const { applyTheme } = require("C:/Users/user/.claude/skills/synced/ffb47c69-97e7-4fcf-aa2e-11b7a20ad101_69111c44-0185-4593-b24b-198874f702da/pptx/scripts/apply_theme.js");

const ROOT = "C:/Users/user/.gemini/antigravity-ide/scratch/ODL_LMS";
const SHOTS = path.join(__dirname, "shots");
const OUT = process.argv[2] || path.join(ROOT, "docs", "SSU_LMS_Status_and_Next_Steps.pptx");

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
const shot = (n) => path.join(SHOTS, n + ".png");

(async () => {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE"; // 13.33 x 7.5
  pres.title = "SSU Online LMS — What we have built and the path to production";
  pres.author = "SSU Online (CDOE)";
  pres.company = "Sri Sri University";
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
  const C = pres.SchemeColor;

  const ROLE_ICON = {
    Admin: await icon(fa.FaUserShield, HEX.lt1), Faculty: await icon(fa.FaChalkboardTeacher, HEX.lt1), Student: await icon(fa.FaUserGraduate, HEX.lt1),
    Everyone: await icon(fa.FaUsers, HEX.lt1), Mentor: await icon(fa.FaHandsHelping, HEX.lt1), Evaluator: await icon(fa.FaClipboardCheck, HEX.lt1),
    Proctor: await icon(fa.FaVideo, HEX.lt1), Graduate: await icon(fa.FaGraduationCap, HEX.lt1),
  };
  const ROLE_COLOR = { Admin: C.accent1, Faculty: C.accent3, Student: C.accent4, Everyone: C.accent6, Mentor: C.accent3, Evaluator: C.accent4, Proctor: C.accent1, Graduate: C.accent4 };
  const JOURNEY = [
    ["Sign in", await icon(fa.FaKey, HEX.lt1)], ["Learn", await icon(fa.FaBookOpen, HEX.lt1)], ["Quizzes", await icon(fa.FaTasks, HEX.lt1)],
    ["Proctored exam", await icon(fa.FaVideo, HEX.lt1)], ["Results & promotion", await icon(fa.FaChartLine, HEX.lt1)], ["Degree", await icon(fa.FaGraduationCap, HEX.lt1)],
  ];
  const PHASE_ICON = [await icon(fa.FaServer, HEX.lt1), await icon(fa.FaPlug, HEX.lt1), await icon(fa.FaFlagCheckered, HEX.lt1)];
  const DECISION_ICON = [await icon(fa.FaServer, HEX.accent1), await icon(fa.FaVideo, HEX.accent1), await icon(fa.FaEnvelope, HEX.accent1), await icon(fa.FaFileContract, HEX.accent1), await icon(fa.FaUsers, HEX.accent1)];

  // Building photo, cover-cropped for the dark title / closing panel.
  const building = path.join(ROOT, "apps/web/public/brand/ssu-iconic-building.jpg");
  const meta = await sharp(building).metadata();
  const panelW = 5.4, panelH = 7.5;
  const ar = panelW / panelH;
  let cw = meta.width, ch = Math.round(meta.width / ar);
  if (ch > meta.height) { ch = meta.height; cw = Math.round(meta.height * ar); }
  const buildingCrop = "image/jpeg;base64," + (await sharp(building).extract({ left: Math.round((meta.width - cw) / 2), top: Math.round((meta.height - ch) / 2), width: cw, height: ch }).jpeg({ quality: 82 }).toBuffer()).toString("base64");

  // ---------- Layouts ----------
  pres.defineSlideMaster({
    title: "SSU_CONTENT",
    background: { color: C.background1 },
    objects: [
      { placeholder: { options: { name: "title", type: "title", x: 0.5, y: 0.3, w: 10.2, h: 0.75, fontFace: THEME.headFontFace, fontSize: 30, bold: true, color: C.text2, valign: "middle", align: "left", margin: 0 }, text: "" } },
      { placeholder: { options: { name: "body", type: "body", x: 0.5, y: 1.02, w: 10.2, h: 0.4, fontFace: THEME.bodyFontFace, fontSize: 15, color: C.accent6, valign: "top", align: "left", margin: 0 }, text: "" } },
      { text: { text: "SSU Online LMS · Status & next steps", options: { x: 0.5, y: 7.05, w: 6, h: 0.3, fontSize: 10, color: C.accent6, margin: 0 } } },
    ],
    slideNumber: { x: 12.33, y: 7.05, w: 0.5, h: 0.3, fontSize: 10, color: C.accent6, align: "right" },
  });
  pres.defineSlideMaster({
    title: "SSU_DARK",
    background: { color: C.text2 },
    objects: [
      { placeholder: { options: { name: "title", type: "title", x: 6.0, y: 2.2, w: 6.8, h: 1.8, fontFace: THEME.headFontFace, fontSize: 40, bold: true, color: C.background1, valign: "bottom", align: "left", margin: 0 }, text: "" } },
      { placeholder: { options: { name: "body", type: "body", x: 6.0, y: 4.2, w: 6.8, h: 1.4, fontFace: THEME.bodyFontFace, fontSize: 18, color: C.accent5, valign: "top", align: "left", margin: 0 }, text: "" } },
    ],
  });

  const role = (slide, r, x = 10.95, y = 0.42) => {
    slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: 1.88, h: 0.5, rectRadius: 0.25, fill: { color: ROLE_COLOR[r] }, line: { type: "none" }, objectName: "Role chip" });
    slide.addImage({ data: ROLE_ICON[r], x: x + 0.16, y: y + 0.11, w: 0.28, h: 0.28, altText: r + " icon" });
    slide.addText(r, { x: x + 0.5, y, w: 1.3, h: 0.5, fontSize: 14, bold: true, color: C.background1, valign: "middle", margin: 0, isTextBox: true, objectName: "Role label" });
  };
  const frame = (slide, file, x, y, w, alt) => {
    const h = w / 1.6;
    slide.addShape(pres.shapes.RECTANGLE, { x, y, w, h, fill: { color: C.background1 }, line: { color: HEX.accent5, width: 0.75 }, shadow: { type: "outer", color: "6B5A52", opacity: 0.25, blur: 8, offset: 2, angle: 90 }, objectName: "Screenshot frame" });
    slide.addImage({ path: shot(file), x, y, w, h, altText: alt, objectName: "Screenshot" });
    return h;
  };
  const caption = (slide, text, x, y, w) => slide.addText(text, { x, y, w, h: 0.35, fontSize: 12, italic: true, color: C.accent6, margin: 0, isTextBox: true, objectName: "Caption" });
  const points = (slide, items, x, y, w, h) => {
    const runs = [];
    items.forEach((it, i) => {
      const [head, rest] = it.split(" — ");
      runs.push({ text: head, options: { bold: true, color: C.text2, bullet: { indent: 14 }, paraSpaceBefore: i ? 10 : 0 } });
      runs.push({ text: rest ? " — " + rest : "", options: { color: C.text1, breakLine: i < items.length - 1 } });
    });
    slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.12, fill: { color: C.background2 }, line: { type: "none" }, objectName: "Points panel" });
    slide.addText(runs, { x: x + 0.25, y: y + 0.25, w: w - 0.5, h: h - 0.5, fontSize: 15, valign: "top", margin: 0, isTextBox: true, objectName: "Points" });
  };

  // One screenshot + points panel.
  const single = (sec, title, sub, r, file, alt, items, notes) => {
    const s = pres.addSlide({ masterName: "SSU_CONTENT", sectionTitle: sec });
    s.addText(title, { placeholder: "title" });
    s.addText(sub, { placeholder: "body" });
    role(s, r);
    frame(s, file, 0.5, 1.65, 8.3, alt);
    points(s, items, 9.15, 1.65, 3.68, 5.19);
    s.addNotes(notes);
  };
  // Two screenshots side by side, each with a caption.
  const double = (sec, title, sub, r, a, b, notes) => {
    const s = pres.addSlide({ masterName: "SSU_CONTENT", sectionTitle: sec });
    s.addText(title, { placeholder: "title" });
    s.addText(sub, { placeholder: "body" });
    role(s, r);
    const w = 6.0;
    const h = frame(s, a.file, 0.5, 1.75, w, a.alt);
    frame(s, b.file, 6.83, 1.75, w, b.alt);
    caption(s, a.cap, 0.5, 1.75 + h + 0.15, w);
    caption(s, b.cap, 6.83, 1.75 + h + 0.15, w);
    s.addText(a.more ? [{ text: a.more, options: {} }] : "", { x: 0.5, y: 1.75 + h + 0.6, w: 12.33, h: 0.9, fontSize: 15, color: C.text1, margin: 0, isTextBox: true, valign: "top", objectName: "Takeaway" });
    s.addNotes(notes);
  };

  // ---------- 1. Title ----------
  {
    const s = pres.addSlide({ masterName: "SSU_DARK" });
    s.addImage({ data: buildingCrop, x: 0, y: 0, w: panelW, h: panelH, altText: "Sri Sri University iconic building" });
    s.addText("SSU Online LMS", { placeholder: "title" });
    s.addText([{ text: "What we have built, and the path to production", options: { breakLine: true } }, { text: "Management review · December 2026", options: { fontSize: 14, color: C.accent2 } }], { placeholder: "body" });
    s.addNotes("Purpose: show management the working platform, screen by screen, and agree the steps and decisions needed to go live.");
  }

  // ---------- 2. At a glance ----------
  pres.addSection({ title: "Summary" });
  {
    const s = pres.addSlide({ masterName: "SSU_CONTENT", sectionTitle: "Summary" });
    s.addText("The platform is built and tested end to end", { placeholder: "title" });
    s.addText("Feature-complete for UGC online-degree delivery on demo data; not yet live", { placeholder: "body" });
    const stats = [["93", "end-to-end test journeys pass, first login to degree download"], ["139", "UGC compliance items tracked inside the admin panel"], ["6", "roles: admin, faculty, mentor, evaluator, proctor, learner"], ["4", "sample programmes: BBA, MBA, MCA, PGDBA"]];
    stats.forEach(([n, l], i) => {
      const x = 0.5 + i * 3.13;
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 1.75, w: 2.88, h: 2.1, rectRadius: 0.12, fill: { color: C.background2 }, line: { type: "none" }, objectName: "Stat card" });
      s.addText(n, { x: x + 0.25, y: 1.9, w: 2.4, h: 1.0, fontFace: THEME.headFontFace, fontSize: 54, bold: true, color: C.accent1, margin: 0, isTextBox: true, objectName: "Stat value" });
      s.addText(l, { x: x + 0.25, y: 2.9, w: 2.4, h: 0.85, fontSize: 14, color: C.text1, margin: 0, valign: "top", isTextBox: true, objectName: "Stat label" });
    });
    s.addText("The learner journey the platform runs today", { x: 0.5, y: 4.25, w: 12.3, h: 0.4, fontFace: THEME.headFontFace, fontSize: 20, bold: true, color: C.text2, margin: 0, isTextBox: true });
    const stepW = 1.78, gap = 0.33;
    JOURNEY.forEach(([label, ic], i) => {
      const x = 0.5 + i * (stepW + gap);
      s.addShape(pres.shapes.OVAL, { x: x + (stepW - 0.9) / 2, y: 4.85, w: 0.9, h: 0.9, fill: { color: i === 3 ? C.accent2 : C.accent1 }, line: { type: "none" }, objectName: "Journey step" });
      s.addImage({ data: ic, x: x + (stepW - 0.42) / 2, y: 5.09, w: 0.42, h: 0.42, altText: label });
      s.addText(label, { x, y: 5.85, w: stepW, h: 0.6, fontSize: 14, bold: true, color: C.text1, align: "center", valign: "top", margin: 0, isTextBox: true });
      if (i < JOURNEY.length - 1) s.addShape(pres.shapes.LINE, { x: x + (stepW + 0.9) / 2 + 0.08, y: 5.3, w: stepW + gap - 0.9 - 0.16, h: 0, line: { color: HEX.accent6, width: 1.5, endArrowType: "triangle" }, objectName: "Journey arrow" });
    });
    s.addText("Third-party services (proctoring, email, payments, video) currently run in safe test mode.", { x: 0.5, y: 6.5, w: 12.3, h: 0.35, fontSize: 13, italic: true, color: C.accent6, margin: 0, isTextBox: true });
    s.addNotes("Every step of this journey is covered by an automated test that passes today. The orange step, proctored exams, runs on a built-in simulation until the vendor is connected.");
  }

  // ---------- 3. Built use cases ----------
  const SEC = "What we have built";
  pres.addSection({ title: SEC });

  double(SEC, "Sign-in with email and password", "Learners arrive from the admissions portal with their login ID and password", "Everyone",
    { file: "01-login", alt: "Login page", cap: "Student and Staff sign-in, with CAPTCHA", more: "Forgot-password sends a one-time link valid for 1 hour; staff can add two-factor authentication. The admission module is archived here: it runs on the separate admissions portal." },
    { file: "02-forgot", alt: "Forgot password page", cap: "Self-service password reset by email" },
    "Admission is out of scope for the LMS. Admitted learners come in through the import API or CSV upload with their login ID and password.");

  single(SEC, "Admin sees the whole operation on one screen", "OL Cell dashboard", "Admin", "10-admin-dash", "Admin dashboard",
    ["Programmes and learners — live counts by programme", "At-risk learners — flagged for follow-up", "Recent status changes — promotions, backlogs, exam registrations", "System health — every external service shown with its mode"],
    "The admin landing page. Each tile links to the detailed screen.");

  double(SEC, "Admin configures programmes and curriculum", "Programme → semesters → courses → modules → chapters", "Admin",
    { file: "11-admin-programs", alt: "Programmes list", cap: "Programmes with semesters, credits, fees and batches", more: "Admin sets fees, eligibility, grading, weightage, promotion and degree rules per programme, and assigns faculty to each course." },
    { file: "12b-admin-curriculum", alt: "Curriculum tree", cap: "Curriculum tree: courses per semester, chapters per course" },
    "Each programme has tabs for details, semesters, fees, eligibility, grading, weightage, promotion rules, certificate, curriculum and faculty.");

  double(SEC, "Admin and faculty both author chapter content", "Text, recorded video, PDFs, quizzes and live-class schedule per chapter", "Faculty",
    { file: "13-admin-subject-content", alt: "Admin content manager", cap: "Admin view: chapter content and live classes", more: "Faculty author only the courses assigned to them; admin can author any course. Scheduling a live class notifies the whole batch." },
    { file: "31-faculty-content", alt: "Faculty content manager", cap: "Faculty view: same editor, limited to assigned courses" },
    "Videos have a primary and a backup host. Content is versioned and can be unpublished.");

  double(SEC, "Learners are added in bulk from the admissions feed", "CSV/Excel import, or automatically through the import API", "Admin",
    { file: "15-admin-import", alt: "Bulk import", cap: "Three-step import with validation before anything is created", more: "Import creates the account, enrolment, mentor assignment and fee schedule. If no password is supplied, the learner gets a set-password email." },
    { file: "14-admin-students", alt: "Students list", cap: "Student register with status, mentor, fees and risk" },
    "The import API is what the admissions portal will call once automated.");

  single(SEC, "Admin tracks every learner's progress by programme", "Learner analytics", "Admin", "16b-admin-analytics", "Learner analytics for PGDBA",
    ["Completion — share of published content each learner has finished", "Quizzes and attendance — averages per programme and batch", "Risk — learners flagged high, medium or low", "Export — download to CSV for review meetings"],
    "Filter by programme, batch and semester; sort by completion, risk or CGPA.");

  single(SEC, "Learners see today's work at a glance", "Student dashboard", "Student", "40-student-dash", "Student dashboard",
    ["Semester week — where the learner is in the term", "Next class — Join opens 15 minutes before start", "Due next — quizzes and assignments, with overdue count", "Mentor — named contact with message button"],
    "Shown as Arjun, a Semester 1 PGDBA learner from the test data.");

  double(SEC, "Chapters unlock as the learner progresses", "Video lectures, reading material, quizzes and faculty chat", "Student",
    { file: "42-student-subject", alt: "Subject page", cap: "Course page: chapters, readings and self-assessment", more: "Progress counts only real watch time, so it cannot be faked. The next chapter unlocks when the previous chapter's quiz is passed." },
    { file: "43-student-chapter", alt: "Chapter player", cap: "Chapter player with video index and faculty chat" },
    "Low-bandwidth mode switches video to audio-only for learners on weak connections.");

  double(SEC, "Proctored exams run end to end", "Scheduling, hall ticket, device and identity checks, then the exam room", "Student",
    { file: "20b-admin-exams", alt: "Exam management", cap: "Admin schedules exams per batch and semester", more: "The exam room enforces full-screen, autosaves answers and raises flags for the proctor. The camera is simulated until the proctoring vendor is connected." },
    { file: "45-exam-checks", alt: "Pre-exam checks", cap: "Pre-exam checks: device, identity, rules, start" },
    "This is the only workflow still waiting on a third-party service: Mercer Mettl is recommended and its integration is already built.");

  single(SEC, "Staff roles: proctoring, evaluation, mentoring", "Proctor live monitor", "Proctor", "52-proctor", "Proctor live monitor",
    ["Proctor — live grid of sessions with AI flags; termination needs a reason", "Evaluator — blind marking: scripts show no learner names", "Mentor — mentees by risk, with a logged interaction history"],
    "Evaluator and mentor screens are in the appendix of the testing guide.");

  double(SEC, "Passing learners move up a semester automatically", "Compute, publish, then run the promotion engine", "Admin",
    { file: "17b-admin-results", alt: "Results and promotion", cap: "Admin: results table, grade spread, promotion engine", more: "Passing learners are promoted and the next semester opens for them automatically; learners with backlogs are notified." },
    { file: "47-student-results", alt: "Student results", cap: "Learner: SGPA/CGPA and semester marksheet" },
    "Publishing is blocked while any script is still being marked.");

  double(SEC, "Degrees need a second approval before release", "Issue, approve (maker-checker), then download and email", "Graduate",
    { file: "18-admin-degrees", alt: "Degrees and alumni", cap: "Admin: eligibility checks, issue and approve", more: "A degree issued by one admin must be approved by another. Only then can the learner download it, an email is sent, and the public QR verification shows it as valid." },
    { file: "48-graduate-certs", alt: "Graduate certificates", cap: "Graduate: degree, provisional certificate, marksheets" },
    "Reissue revokes the old certificate; its QR then shows as revoked.");

  double(SEC, "Faculty see who is falling behind", "Faculty dashboard and course analytics", "Faculty",
    { file: "30-faculty-dash", alt: "Faculty dashboard", cap: "Today's classes and at-risk learners with reasons", more: "Faculty also run the question bank, quizzes, assignments with similarity check, and live-class attendance." },
    { file: "32-faculty-analytics", alt: "Faculty analytics", cap: "Content consumption and attendance trend per course" },
    "Fast and slow learners are identified automatically on the course page.");

  double(SEC, "UGC compliance is tracked inside the product", "Compliance checklist and audit trail", "Admin",
    { file: "19-admin-compliance", alt: "UGC compliance page", cap: "139-item checklist, each linked to its screen and test", more: "Proctoring recordings are kept 5 years with legal hold. Pages meet WCAG 2.1 AA accessibility in light and dark themes." },
    { file: "21-admin-audit", alt: "Audit log", cap: "Audit log: logins, downloads, exam and grade changes with IP" },
    "This is the screen to open first during a UGC inspection.");

  // ---------- 4. Next steps ----------
  const NEXT = "Next steps";
  pres.addSection({ title: NEXT });
  {
    const s = pres.addSlide({ masterName: "SSU_CONTENT", sectionTitle: NEXT });
    s.addText("Three phases to go live", { placeholder: "title" });
    s.addText("Each phase gates the next", { placeholder: "body" });
    const phases = [
      ["1. Foundations", ["Paid database plan and Indian-region hosting, with daily backups", "University email sender for all notifications", "Replace test passwords and keys; two-factor for all staff"]],
      ["2. Live services", ["Mercer Mettl proctoring: pilot exam on its trial", "Razorpay, SMS, video hosting, Turnitin, DigiLocker, meetings", "Automated learner feed from the admissions portal"]],
      ["3. Pilot and launch", ["Faculty upload real course content", "Pilot cohort runs one full cycle; external penetration test", "Load test at exam-day volume; OL Cell UGC sign-off; go-live"]],
    ];
    const colW = 3.85, gap = 0.39;
    phases.forEach(([head, items], i) => {
      const x = 0.5 + i * (colW + gap);
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 1.75, w: colW, h: 5.0, rectRadius: 0.12, fill: { color: C.background2 }, line: { type: "none" }, objectName: "Phase card" });
      s.addShape(pres.shapes.OVAL, { x: x + 0.3, y: 2.0, w: 0.8, h: 0.8, fill: { color: i === 2 ? C.accent3 : C.accent1 }, line: { type: "none" }, objectName: "Phase icon" });
      s.addImage({ data: PHASE_ICON[i], x: x + 0.5, y: 2.2, w: 0.4, h: 0.4, altText: head });
      s.addText(head, { x: x + 1.3, y: 2.0, w: colW - 1.5, h: 0.8, fontFace: THEME.headFontFace, fontSize: 20, bold: true, color: C.text2, valign: "middle", margin: 0, isTextBox: true });
      s.addText(items.map((t, j) => ({ text: t, options: { bullet: { indent: 14 }, paraSpaceAfter: 10, breakLine: j < items.length - 1 } })), { x: x + 0.3, y: 3.1, w: colW - 0.6, h: 3.4, fontSize: 15, color: C.text1, valign: "top", margin: 0, isTextBox: true });
      if (i < 2) s.addShape(pres.shapes.LINE, { x: x + colW + 0.05, y: 2.4, w: gap - 0.1, h: 0, line: { color: HEX.accent6, width: 1.5, endArrowType: "triangle" }, objectName: "Phase arrow" });
    });
    s.addNotes("Phase 1 can start as soon as budget is approved. Phase 2 depends on vendor accounts. Phase 3 needs faculty time and a pilot cohort.");
  }
  {
    const s = pres.addSlide({ masterName: "SSU_CONTENT", sectionTitle: NEXT });
    s.addText("Every integration is built; each needs an account", { placeholder: "title" });
    s.addText("Switching from test mode to live is a configuration change, not new development", { placeholder: "body" });
    const head = { bold: true, color: HEX.lt1, fill: { color: HEX.dk2 }, fontSize: 14 };
    const rows = [
      ["Service", "Used for", "Needed from SSU"],
      ["Mercer Mettl", "Proctored exams (UGC remote-proctoring norms)", "Contract or trial with API access"],
      ["Email", "All notifications: welcome, reset, results, degrees", "Sender mailbox; Gmail app password or domain records"],
      ["Razorpay", "Fee collection and receipts", "Merchant account and keys"],
      ["SMS gateway", "Exam and result alerts", "DLT-registered sender and templates"],
      ["Video hosting", "Recorded lectures (primary and backup)", "Hosting account"],
      ["Turnitin", "Assignment similarity check", "Institutional licence"],
      ["DigiLocker", "Aadhaar-based identity verification", "Partner registration"],
      ["Admissions portal", "Automatic learner accounts", "Portal team to call the import API"],
    ].map((r, i) => r.map((t) => (i === 0 ? { text: t, options: { ...head, fill: { color: HEX.dk2 } } } : { text: t, options: { fontSize: 14, color: HEX.dk1 } })));
    s.addTable(rows, { x: 0.5, y: 1.7, w: 12.33, colW: [2.8, 5.33, 4.2], rowH: 0.52, border: { type: "solid", color: HEX.accent5, pt: 0.75 }, fill: { color: HEX.lt1 }, valign: "middle", margin: [0, 0.1, 0, 0.1], objectName: "Services table" });
    s.addNotes("Each service already has a working connector in code with a test-mode stand-in. Going live means adding the account keys to the server configuration.");
  }

  // Pricing comparison: table + recommendation callout + source line.
  const pricing = (title, sub, cols, colW, body, recHead, recText, source, notes) => {
    const s = pres.addSlide({ masterName: "SSU_CONTENT", sectionTitle: NEXT });
    s.addText(title, { placeholder: "title" });
    s.addText(sub, { placeholder: "body" });
    const rows = [cols.map((t) => ({ text: t, options: { bold: true, color: HEX.lt1, fill: { color: HEX.dk2 }, fontSize: 14 } }))]
      .concat(body.map((r) => r.map((t, j) => ({ text: t, options: { fontSize: 13, color: HEX.dk1, bold: j === 0 } }))));
    s.addTable(rows, { x: 0.5, y: 1.65, w: 12.33, colW, rowH: 0.6, border: { type: "solid", color: HEX.accent5, pt: 0.75 }, fill: { color: HEX.lt1 }, valign: "middle", margin: [0.04, 0.1, 0.04, 0.1], objectName: "Pricing table" });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.5, y: 5.45, w: 12.33, h: 1.0, rectRadius: 0.12, fill: { color: C.background2 }, line: { type: "none" }, objectName: "Recommendation" });
    s.addText([{ text: recHead + "  ", options: { bold: true, color: C.accent1 } }, { text: recText, options: { color: C.text1 } }], { x: 0.75, y: 5.45, w: 11.83, h: 1.0, fontSize: 15, valign: "middle", margin: 0, isTextBox: true, objectName: "Recommendation text" });
    s.addText(source, { x: 0.5, y: 6.6, w: 12.33, h: 0.35, fontSize: 10, italic: true, color: C.accent6, margin: 0, isTextBox: true, objectName: "Source note" });
    s.addNotes(notes);
  };

  pricing("Proctoring options and estimated cost",
    "Estimate for ~10,000 exam sittings a year (about 1,000 learners × 5 exams × 2 semesters); $1 ≈ ₹88",
    ["Option", "Proctoring type", "Est. price per sitting", "Est. cost per year", "Fit for SSU"], [2.1, 2.5, 2.75, 1.75, 3.23],
    [
      ["Mercer Mettl", "AI + live proctors; Indian", "$2–5 (₹175–440), by quote", "₹18–44 lakh", "Recommended: integration built; widely used by Indian universities"],
      ["Talview", "AI + live proctors; Indian", "$1–3 (₹90–265), by quote; ~150 candidate minimum", "₹9–26 lakh", "Strong identity checks; integration to build"],
      ["Eklavvya", "Exam platform + AI proctoring; Indian", "$5–8 AI, $10–15 with review (published ranges); 25 free credits", "₹44–70 lakh", "Full exam platform, overlaps what we built"],
      ["AutoProctor", "AI only; Indian", "≈$0.10 (₹9) per attempt; API plan $60/month", "≈₹1.5 lakh", "Cheapest; good for a pilot; no live proctors"],
      ["ProctorU (Meazure)", "Live human proctor; US", "$8.75–30 by exam length (2022 list)", "₹1.7–2.2 crore (2–3 h exams)", "Premium; data held outside India"],
    ],
    "Recommendation:", "Mercer Mettl for term-end exams (UGC credibility, connector ready). AutoProctor is a low-cost option for the pilot and chapter quizzes.",
    "Estimates from vendor pages and third-party listings, December 2026; most vendors quote by volume. Get formal quotes before budgeting. Excludes 18% GST.",
    "Sources: Eklavvya pricing and AI proctoring guide; AutoProctor pricing and developer docs; Techjockey; Softwaresuggest; Guideflow; Scottsdale CC ProctorU plan (2022). UGC does not approve vendors; it sets requirements (webcam, screen capture, identity, encrypted traffic, 5-year retention), which all listed options meet.");

  pricing("SMS gateway options and estimated cost",
    "Estimate for ~1 lakh SMS a year (about 1,000 learners × 8 alerts a month: OTPs, class, exam and result alerts)",
    ["Provider", "Price per SMS (before GST)", "Est. cost per year", "Notes"], [2.3, 3.6, 2.2, 4.23],
    [
      ["MSG91", "₹0.16–0.25 by pack; custom from ₹0.13", "₹16,000–25,000", "Recommended: connector already built; Indian; DLT templates supported"],
      ["Fast2SMS", "₹0.25 falling to ₹0.11 with larger recharge", "₹11,000–25,000", "Low cost, prepaid; simple API"],
      ["SMSGatewayHub", "From ₹0.165 at top volume slab", "≈₹17,000–25,000", "Indian bulk SMS; volume slabs"],
      ["Twilio", "≈$0.083 (≈₹7.3)", "≈₹7.3 lakh", "Global; far costlier for Indian numbers"],
    ],
    "Recommendation:", "MSG91. Also budget the one-time DLT sender registration (≈₹5,900 incl. GST) required by TRAI for every Indian sender.",
    "Estimates from vendor pages and third-party listings, December 2026. Add 18% GST. Confirm rates with each vendor before purchase.",
    "Sources: Fast2SMS pricing page; SMSGatewayHub pricing; MSG91 rates via aggregators (official page not reachable); Twilio India rate via a November 2026 comparison page; DLT fee via MSG91 help and aggregators.");
  {
    const s = pres.addSlide({ masterName: "SSU_CONTENT", sectionTitle: NEXT });
    s.addText("Decisions needed from management", { placeholder: "title" });
    s.addText("These unblock Phase 1 and Phase 2", { placeholder: "body" });
    const d = [
      ["Hosting budget", "Paid database plan (from about $25/month) plus app hosting in India"],
      ["Proctoring vendor", "Approve Mercer Mettl (recommended): est. ₹18–44 lakh a year at 10,000 exam sittings"],
      ["Email sender", "Name the University sender address and authorise set-up"],
      ["Service accounts", "Payments, MSG91 SMS (≈₹20,000 a year), video hosting, Turnitin, DigiLocker"],
      ["People and date", "Faculty for content upload, a pilot cohort, and a target go-live date"],
    ];
    d.forEach(([h, t], i) => {
      const y = 1.75 + i * 1.0;
      s.addShape(pres.shapes.OVAL, { x: 0.5, y: y + 0.08, w: 0.7, h: 0.7, fill: { color: C.background2 }, line: { type: "none" }, objectName: "Decision icon" });
      s.addImage({ data: DECISION_ICON[i], x: 0.67, y: y + 0.25, w: 0.36, h: 0.36, altText: h });
      s.addText(h, { x: 1.5, y, w: 3.2, h: 0.85, fontFace: THEME.headFontFace, fontSize: 20, bold: true, color: C.text2, valign: "middle", margin: 0, isTextBox: true });
      s.addText(t, { x: 4.8, y, w: 8.0, h: 0.85, fontSize: 16, color: C.text1, valign: "middle", margin: 0, isTextBox: true });
    });
    s.addNotes("Costs other than the database are vendor quotes still to be obtained.");
  }
  {
    const s = pres.addSlide({ masterName: "SSU_DARK", sectionTitle: NEXT });
    s.addImage({ data: buildingCrop, x: 0, y: 0, w: panelW, h: panelH, altText: "Sri Sri University iconic building" });
    s.addText("Ready to move to production", { placeholder: "title" });
    s.addText("With the five decisions agreed, Phase 1 can start this month.", { placeholder: "body" });
  }

  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("wrote", OUT);
})();
