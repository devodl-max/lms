"""Builds docs/demo/SSU-LMS-Demo-and-Test-Guide.pdf (gitignored: it carries the demo password).

Reads the accounts from docs/demo/accounts.json (scripts/demo-accounts.mjs), the password from DEMO_PASSWORD in
the root .env, screenshots from docs/demo/shots (tests/e2e/demo-*.spec.ts with DEMO_SHOTS=1) and test results from
docs/demo/results.json if present.  Run:  python scripts/demo-guide.py
"""
import json, os, re, sys, datetime
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib import colors
from reportlab.lib.units import mm
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph, Table, TableStyle, Image, Spacer, Frame, KeepInFrame
from reportlab.pdfgen import canvas

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEMO = os.path.join(ROOT, "docs", "demo")
SHOTS = os.path.join(DEMO, "shots")
OUT = os.path.join(DEMO, "SSU-LMS-Demo-and-Test-Guide.pdf")
SITE = "https://lms-txx1.vercel.app"
TODAY = datetime.date.today().strftime("%d %b %Y")

def env(name):
    for line in open(os.path.join(ROOT, ".env"), encoding="utf-8"):
        m = re.match(rf"\s*{name}\s*=\s*(.*)\s*$", line)
        if m: return m.group(1).strip().strip('"').strip("'")
    return ""

PW = env("DEMO_PASSWORD")
if not PW: sys.exit("DEMO_PASSWORD missing from .env")
ACC = json.load(open(os.path.join(DEMO, "accounts.json"), encoding="utf-8"))
STUDENTS_XLSX = os.path.join(ROOT, "docs", "students", "student-logins.xlsx")
REAL_ROWS, REAL_N = [], 0
if os.path.exists(STUDENTS_XLSX):
    import openpyxl, collections
    _ws = openpyxl.load_workbook(STUDENTS_XLSX, read_only=True).worksheets[0]
    _r = list(_ws.iter_rows(values_only=True)); _h = _r[0]
    _c = collections.Counter((x[_h.index("Programme")], x[_h.index("Batch")], x[_h.index("Semester")]) for x in _r[1:] if not str(x[_h.index("Initial password")]).startswith("FAILED"))
    REAL_ROWS = sorted(_c.items()); REAL_N = sum(_c.values())
RES_PATH = os.path.join(DEMO, "results.json")
RESULTS = json.load(open(RES_PATH, encoding="utf-8")) if os.path.exists(RES_PATH) else {}

MAROON = colors.HexColor("#7A1F2B"); GOLD = colors.HexColor("#C9A227"); INK = colors.HexColor("#1F2937")
MUTED = colors.HexColor("#6B7280"); LIGHT = colors.HexColor("#F7F3EE"); LINE = colors.HexColor("#E5E0D8")
GREEN = colors.HexColor("#1B7F4B"); AMBER = colors.HexColor("#9A6700")

W, H = landscape(A4)
M = 14 * mm
S = {
    "body": ParagraphStyle("body", fontName="Helvetica", fontSize=10, leading=13.5, textColor=INK),
    "small": ParagraphStyle("small", fontName="Helvetica", fontSize=8.5, leading=11, textColor=INK),
    "tiny": ParagraphStyle("tiny", fontName="Helvetica", fontSize=7.5, leading=9.5, textColor=INK),
    "step": ParagraphStyle("step", fontName="Helvetica", fontSize=10, leading=13.5, textColor=INK, leftIndent=16, firstLineIndent=-16, spaceAfter=4),
    "h2": ParagraphStyle("h2", fontName="Helvetica-Bold", fontSize=12, leading=15, textColor=MAROON, spaceBefore=4, spaceAfter=4),
    "cell": ParagraphStyle("cell", fontName="Helvetica", fontSize=8, leading=10, textColor=INK),
    "cellb": ParagraphStyle("cellb", fontName="Helvetica-Bold", fontSize=8, leading=10, textColor=colors.white),
    "say": ParagraphStyle("say", fontName="Helvetica-Oblique", fontSize=9.5, leading=12.5, textColor=MAROON, backColor=LIGHT, borderPadding=5, spaceBefore=6),
}

def acc(role, prog=None):
    for a in ACC:
        if a["role"] == role and (prog is None or a.get("program") == prog): return a
    raise KeyError(role)

def accs(role, prog):
    return [a for a in ACC if a["role"] == role and a.get("program") == prog]

def shot(name):
    p = os.path.join(SHOTS, name + ".png")
    return p if os.path.exists(p) else None

class Deck:
    def __init__(self):
        self.c = canvas.Canvas(OUT, pagesize=(W, H))
        self.c.setTitle("SSU Online LMS: demo and test guide"); self.c.setAuthor("SSU Online Learning Cell")
        self.page = 0; self.toc = []

    def frame(self, title, kicker=""):
        c = self.c; self.page += 1
        c.setFillColor(MAROON); c.rect(0, H - 18 * mm, W, 18 * mm, stroke=0, fill=1)
        c.setFillColor(GOLD); c.rect(0, H - 19.2 * mm, W, 1.2 * mm, stroke=0, fill=1)
        c.setFillColor(colors.white); c.setFont("Helvetica-Bold", 16); c.drawString(M, H - 11.5 * mm, title)
        if kicker:
            c.setFont("Helvetica", 9); c.setFillColor(colors.HexColor("#F3D98B")); c.drawRightString(W - M, H - 11.5 * mm, kicker)
        c.setFillColor(MUTED); c.setFont("Helvetica", 7.5)
        c.drawString(M, 7 * mm, "Sri Sri University · Online LMS · demo and test guide · CONFIDENTIAL: contains demo sign-in details")
        c.drawRightString(W - M, 7 * mm, f"{self.page}")
        return H - 24 * mm

    def end(self): self.c.showPage()

    def flow(self, items, x, y_top, w, h):
        f = Frame(x, y_top - h, w, h, 0, 0, 0, 0, showBoundary=0)
        f.addFromList([KeepInFrame(w, h, items, mode="shrink")], self.c)

    def picture(self, path, x, y_top, w, h):
        from PIL import Image as PI
        iw, ih = PI.open(path).size
        s = min(w / iw, h / ih); dw, dh = iw * s, ih * s
        px, py = x + (w - dw) / 2, y_top - dh
        self.c.setStrokeColor(LINE); self.c.setLineWidth(0.8); self.c.rect(px - 1, py - 1, dw + 2, dh + 2, stroke=1, fill=0)
        self.c.drawImage(path, px, py, dw, dh)
        return py

    def text_page(self, title, items, kicker=""):
        top = self.frame(title, kicker); self.toc.append((title, self.page))
        self.flow(items, M, top, W - 2 * M, top - 12 * mm); self.end()

    def step_page(self, title, kicker, login, steps, shots, say=None, toc=True):
        top = self.frame(title, kicker)
        if toc: self.toc.append((title, self.page))
        left_w = 98 * mm
        items = []
        if login: items.append(Paragraph(f"<b>Sign in:</b> {login}", S["small"])); items.append(Spacer(1, 5))
        for i, s in enumerate(steps, 1): items.append(Paragraph(f"<b>{i}.</b> {s}", S["step"]))
        if say: items.append(Paragraph(f"<b>Say:</b> {say}", S["say"]))
        self.flow(items, M, top, left_w, top - 12 * mm)
        shots = [s for s in shots if shot(s)]
        x = M + left_w + 6 * mm; w = W - x - M; avail = top - 12 * mm
        if len(shots) == 1:
            self.picture(shot(shots[0]), x, top, w, avail)
        elif len(shots) >= 2:
            hh = (avail - 4 * mm) / 2
            self.picture(shot(shots[0]), x, top, w, hh)
            self.picture(shot(shots[1]), x, top - hh - 4 * mm, w, hh)
        self.end()

    def table(self, data, widths, header=True, zebra=True, size="cell"):
        rows = [[c if not isinstance(c, str) else Paragraph(c, S["cellb"] if (header and r == 0) else S[size]) for c in row] for r, row in enumerate(data)]
        t = Table(rows, colWidths=widths, repeatRows=1 if header else 0)
        st = [("GRID", (0, 0), (-1, -1), 0.4, LINE), ("VALIGN", (0, 0), (-1, -1), "TOP"),
              ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3), ("LEFTPADDING", (0, 0), (-1, -1), 4), ("RIGHTPADDING", (0, 0), (-1, -1), 4)]
        if header: st.append(("BACKGROUND", (0, 0), (-1, 0), MAROON))
        if zebra:
            for r in range(1 if header else 0, len(rows)):
                if r % 2 == 0: st.append(("BACKGROUND", (0, r), (-1, r), LIGHT))
        t.setStyle(TableStyle(st)); return t

    def table_pages(self, title, data, widths, per_page=14, kicker=""):
        head, body = data[0], data[1:]
        for i in range(0, len(body), per_page):
            part = [head] + body[i:i + per_page]
            top = self.frame(title + ("" if i == 0 else " (continued)"), kicker)
            if i == 0: self.toc.append((title, self.page))
            self.flow([self.table(part, widths)], M, top, W - 2 * M, top - 12 * mm); self.end()

d = Deck()
c = d.c

# ---------- Cover ----------
c.setFillColor(MAROON); c.rect(0, 0, W, H, stroke=0, fill=1)
c.setFillColor(GOLD); c.rect(0, H * 0.36, W, 2.2 * mm, stroke=0, fill=1)
logo = os.path.join(ROOT, "apps", "web", "public", "brand", "pdf-logo.png")
if os.path.exists(logo): c.drawImage(logo, M + 4 * mm, H - 50 * mm, 30 * mm, 30 * mm, mask="auto", preserveAspectRatio=True)
c.setFillColor(colors.white); c.setFont("Helvetica-Bold", 34); c.drawString(M + 4 * mm, H * 0.58, "SSU Online LMS")
c.setFont("Helvetica", 20); c.drawString(M + 4 * mm, H * 0.58 - 30, "Demo and test guide: BBA and MCA")
c.setFont("Helvetica", 12); c.setFillColor(colors.HexColor("#F3D98B"))
c.drawString(M + 4 * mm, H * 0.58 - 56, "Step-by-step demo for management, test cases for every role, and sign-in details")
c.setFillColor(colors.white); c.setFont("Helvetica", 11)
c.drawString(M + 4 * mm, H * 0.36 - 28, f"Site: {SITE}")
c.drawString(M + 4 * mm, H * 0.36 - 46, f"Prepared {TODAY} · Online Learning Cell, Sri Sri University")
c.setFont("Helvetica-Bold", 10); c.setFillColor(colors.HexColor("#F3D98B"))
c.drawString(M + 4 * mm, 16 * mm, "CONFIDENTIAL: this document contains sign-in details for the demo accounts. Do not forward outside the review team.")
d.page += 1; c.showPage()

# ---------- Contents placeholder: filled at the end (we draw contents last onto page 2 via a second pass) ----------
# Simpler: we collect the TOC and write it on page 2 by building twice. First pass below records page numbers.
def build_body(d):
    # ---------- Before the demo ----------
    d.text_page("Before the demo: checklist", [
        Paragraph("Do these once, the day before. Items marked <b>[IT]</b> need someone with Vercel access.", S["body"]), Spacer(1, 6),
        d.table([["#", "What", "Why", "Done"],
            ["1", "<b>[IT]</b> In Vercel, open project <i>lms</i> → Settings → Environment Variables → Import .env, choose the file <b>.env.vercel</b> from the project folder, then Deployments → Redeploy.",
             "Adds the Google Drive service-account key (lecture videos stream through the LMS) and switches proctoring to the in-house AI. Until this is done, videos on the live site show an error.", "[   ]"],
            ["2", f"Open {SITE}/api/health in a browser. It should say <i>ok</i>.", "Confirms the site and database are awake.", "[   ]"],
            ["3", "Use a <b>laptop or desktop with Chrome or Edge</b>, a webcam, and a stable connection. Close other video calls.", "The proctored exam needs camera, microphone and entire-screen sharing; phones are blocked by design.", "[   ]"],
            ["4", "Sign in once with each account you will use (page 4) so the first load is warm.", "First visit after a quiet period is slower.", "[   ]"],
            ["5", "If you rehearsed and want a clean slate, reset the demo data (last page).", "Payments, quiz attempts and submissions made during rehearsal are removed.", "[   ]"],
        ], [10 * mm, 105 * mm, 125 * mm, 14 * mm]),
        Spacer(1, 10),
        Paragraph("What is simulated in this build", S["h2"]),
        Paragraph("• <b>Payments</b> use the built-in test checkout (no money moves). Receipts and invoice numbers are real LMS records.<br/>"
                  "• <b>Email and SMS</b> are not sent (mock mode); notifications appear on the in-app dashboard.<br/>"
                  "• <b>Two-factor sign-in</b> is pre-set for the demo staff accounts so you are not asked to scan a QR code.<br/>"
                  "• <b>Admissions</b> (applicant portal) is switched off for this phase, so there is no applicant demo.<br/>"
                  "• <b>Live video proctoring</b> (a person watching cameras in real time through LiveKit) is planned; the AI proctoring and the proctor's incident review work today.", S["body"]),
    ])

    # ---------- Credentials ----------
    rows = [["Role", "Programme", "Name on the account", "Login ID (email)", "Password", "Sign-in tab", "Notes"]]
    order = [("super_admin", None), ("admin", None), ("helpdesk", None), ("proctor", None)]
    for role, prog in order:
        a = acc(role); rows.append([role.replace("_", " ").title(), "All", a["name"], a["email"], PW, "Staff", ""])
    for prog in ["BBA", "MCA"]:
        for role in ["student", "faculty", "mentor", "evaluator"]:
            for a in accs(role, prog):
                note = ""
                if role == "student":
                    note = f"{a['enrolment']} · {a.get('batch','Jul-2026')} batch, Semester 1 · " + ("fee paid" if a["email"].endswith("student1@srisriuniversity.edu.in") else "fee due (use for the payment demo)")
                elif role == "faculty": note = f"Teaches every {prog} subject"
                elif role == "mentor": note = f"Mentor of the {prog} demo students"
                else: note = f"Marks {prog} exam scripts"
                rows.append([role.title(), prog, a["name"], a["email"], PW, "Student" if role == "student" else "Staff", note])
    top = d.frame("Sign-in details", "All demo accounts share one password"); d.toc.append(("Sign-in details", d.page))
    d.flow([Paragraph(f"Open <b>{SITE}/login</b>. Choose the <b>Student</b> tab for learners and the <b>Staff</b> tab for everyone else, enter the login ID (students may also type their enrolment or roll number instead of the email) and password, tick the quick check, and press <b>Sign in</b>. "
                      "To switch person, use the avatar menu (top right) → <b>Sign out</b>. Tip: use a separate Chrome profile or an incognito window per role so you can switch without signing out.", S["small"]), Spacer(1, 6),
            d.table(rows, [21 * mm, 21 * mm, 37 * mm, 70 * mm, 30 * mm, 18 * mm, 72 * mm]), Spacer(1, 6),
            Paragraph("Demo exams (open for 60 days): <b>BBA</b> · BBC101 Environmental Studies · <b>MCA</b> · MCA101 Programming in C. 10 questions, 20 minutes, pass mark 4 of 10. Both demo students of each programme are registered.", S["small"])],
           M, top, W - 2 * M, top - 12 * mm)
    d.end()

    # ---------- Storyline ----------
    d.text_page("Recommended management demo (about 45 minutes)", [
        d.table([["#", "Segment", "Who", "Minutes", "What management sees"],
            ["1", "The university at a glance", "Admin", "5", "Dashboard, BBA and MCA programmes built from real SSU material, content coverage per subject"],
            ["2", "A learner's day", "BBA student (Ananya)", "12", "Dashboard, subjects, lecture video streamed from SSU Drive with an in-video question at 3:00, study material, unit quiz, assignment"],
            ["3", "Paying fees", "BBA student 2 (Rohit)", "3", "Fee due → secure checkout → instant receipt; admin sees the payment"],
            ["4", "Proctored online exam", "MCA student (Sneha)", "8", "Device and camera checks, face match with government-ID fallback, entire-screen share, AI proctoring flags"],
            ["5", "Teaching", "BBA faculty (Dr. Rath)", "6", "Subjects, question bank, quizzes, grading an assignment with a rubric, live class"],
            ["6", "Mentoring", "BBA mentor (Subhashree)", "3", "Learners at risk, messages from students"],
            ["7", "Exams back office", "Proctor, evaluator, admin", "5", "Proctor incidents, on-screen evaluation, results approval and publication"],
            ["8", "Governance", "Super admin, helpdesk", "3", "Users and roles, settings, audit log, compliance, support tickets"],
        ], [10 * mm, 52 * mm, 48 * mm, 18 * mm, 140 * mm]),
        Spacer(1, 8),
        Paragraph("Keep to this order: it follows one learner from first sign-in to results, then shows who supports them. Each segment has its own page with numbered steps and a screenshot.", S["body"]),
    ])

    b, mca = "BBA", "MCA"
    st1 = lambda p: acc("student", p)
    login = lambda a, tab="Staff": f"{a['email']} · {tab} tab"

    d.step_page("1 · Admin: the university at a glance", "Admin", login(acc("admin")), [
        "Open <b>Dashboard</b>: enrolments, active learners, fee collection and alerts for the Online Learning Cell.",
        "Go to <b>Programmes</b> → <b>BBA</b>. Show the semesters and subjects imported from SSU study material.",
        "Open a subject: modules, chapters, lecture videos, ELM PDFs and question banks.",
        "Open <b>Coverage</b> to show, per subject, how many chapters have video, reading and quiz.",
        "Go to <b>Students</b> and open <b>Ananya Das</b>: enrolment, fees, progress and the <b>Insights</b> tab.",
    ], ["admin-01-dashboard", "admin-05-coverage"], say="Everything you see here is our own BBA and MCA content, not sample data.")

    d.step_page("2 · Student: dashboard and subjects", "BBA student", login(st1(b), "Student"), [
        "Sign in as <b>Ananya</b>. The dashboard shows today's classes, due work, progress and announcements.",
        "Open <b>My subjects</b>, then <b>BBC101 Environmental Studies</b>.",
        "Point out modules and chapters, progress per chapter, and the study material (ELM) for each chapter.",
    ], ["bba-student-01-dashboard", "bba-student-03-subject"])

    d.step_page("3 · Student: lecture video with an in-video question", "BBA student", login(st1(b), "Student"), [
        "In BBC101 open <b>Lecture 1</b>. The video streams from SSU's Google Drive through the LMS; the learner never sees a Drive link.",
        "Press play and drag to just before <b>3:00</b>. At 3:00 the video pauses and a checkpoint question appears.",
        "Answer it: the video continues. Progress is recorded per learner.",
        "Show the reading material tab (ELM PDF) for the same chapter.",
    ], ["bba-student-04-lecture"], say="1,411 lectures (BBA 766, MCA 645) are wired the same way, each with in-video checkpoints.")

    d.step_page("4 · Student: unit quiz and assignment", "BBA student", login(st1(b), "Student"), [
        "From the subject, open a <b>quiz</b> → <b>Start quiz</b>. Answer, press <b>Submit</b>, confirm.",
        "The result page shows the score, the correct answers and whether the learner passed.",
        "Open <b>Assignments</b>, choose one, type an answer (or attach a file), press <b>Submit</b>.",
        "The status changes to <i>Submitted (attempt 1)</i>; a similarity check runs automatically.",
    ], ["bba-flow-06-quiz-result", "bba-flow-07-assignment"])

    d.step_page("5 · Student: paying fees", "BBA student 2", login(acc("student", b) if False else accs("student", b)[1], "Student"), [
        "Sign in as <b>Rohit Panda</b> (fee due). Open <b>Fees</b>.",
        "Press <b>Pay now</b> on the open invoice. The secure checkout opens (test mode).",
        "Press <b>Pay Rs. …</b>. You return to Fees with the invoice paid and a <b>Receipt</b> to download (PDF).",
        "Optional: in the admin account open <b>Fees → Payments</b> to see the payment arrive.",
    ], ["bba-flow-02-checkout", "bba-flow-03-paid"], say="In production this checkout is the payment gateway; the rest of the flow is identical.")

    d.step_page("6 · Student: proctored online exam", "MCA student", login(st1(mca), "Student"), [
        "Sign in as <b>Sneha</b> on a laptop with Chrome or Edge. Open <b>Exams</b>: <i>Demo exam MCA, MCA101 Programming in C</i>. Press <b>Enter exam</b>.",
        "System check: browser, camera, microphone and network are tested. Allow camera and microphone.",
        "Identity: a selfie is matched against the photo on record. If it does not match, the learner uploads a government ID (PAN, Voter ID, Driving licence or Passport; never Aadhaar) and accepts that <i>the proctor's decision is final</i>.",
        "Share the <b>Entire screen</b> when asked (a window or tab is refused). Read the rules and press <b>Start</b>.",
        "During the exam: look away, hold a phone up or let a second person into the frame to show the warnings. Then submit.",
    ], ["mca-student-22-exam-checks", "mca-student-06-exams"], say="The AI runs inside the learner's browser; only flagged moments and snapshots are saved, kept for 5 years.")

    d.step_page("7 · Faculty: teaching workspace", "BBA faculty", login(acc("faculty", b)), [
        "Sign in as <b>Dr. Priyanka Rath</b>. The dashboard lists her subjects, due grading, doubts and today's classes.",
        "Open <b>Subjects</b> → a subject: content, outcomes and learner progress.",
        "Open <b>Question bank</b> and <b>Quizzes</b> to show the imported SSU questions.",
        "Open <b>Sessions</b> to schedule a live class (Microsoft Teams meeting is created from here).",
    ], ["bba-faculty-01-dashboard", "bba-faculty-05-questions"])

    d.step_page("8 · Faculty: grading an assignment", "BBA faculty", login(acc("faculty", b)), [
        "Open <b>Assignments</b> → the assignment Ananya submitted → <b>Submissions</b>.",
        "Each row shows the similarity score. Press <b>Grade</b> on Ananya's row.",
        "Enter marks for each rubric criterion, write feedback, press <b>Save grade</b>.",
        "Marks flow into the learner's internal assessment and she gets a notification.",
    ], ["bba-flow-08-grading", "bba-faculty-07-assignments"])

    d.step_page("9 · Mentor: learners and messages", "BBA mentor", login(acc("mentor", b)), [
        "Sign in as <b>Subhashree Nayak</b>. The dashboard shows her learners, who is falling behind and recent messages.",
        "Open <b>Learners</b> → <b>Ananya Das</b>: progress, attendance, quiz scores and notes.",
        "Open <b>Messages</b>: the message Ananya sent from her <i>Mentor</i> page appears here. Reply.",
    ], ["bba-mentor-01-dashboard", "bba-flow-11-mentor-inbox"])

    d.step_page("10 · Proctor and evaluator", "Proctor · evaluator", f"{acc('proctor')['email']} and {acc('evaluator', b)['email']} · Staff tab", [
        "Proctor: open <b>Live</b> to see exams in progress, then <b>Incidents</b> to review AI flags with the evidence snapshot. Use <b>Note</b> or <b>Terminate</b>.",
        "Evaluator (<b>Prof. Manoj Mishra</b>): open <b>Scripts</b>, mark answers on screen, <b>Save draft</b> or <b>Submit</b>.",
        "Marks go to the admin for moderation and result processing.",
    ], ["proctor-02-incidents", "bba-evaluator-03-scripts"])

    d.step_page("11 · Admin: exams, results and fees", "Admin", login(acc("admin")), [
        "<b>Exams</b>: schedules, registrations and hall tickets per batch.",
        "<b>Results</b>: review marks, <b>Approve</b>, then <b>Publish results</b>; learners see them under <i>Results</i>.",
        "<b>Fees → Payments</b>: every payment and receipt, with refunds under <b>Refunds</b>.",
        "<b>Reports</b> and <b>Analytics</b>: downloadable reports for the university and regulators.",
    ], ["admin-15-results", "admin-18-payments"])

    d.step_page("12 · Super admin and helpdesk", "Super admin · helpdesk", f"{acc('super_admin')['email']} and {acc('helpdesk')['email']} · Staff tab", [
        "Super admin: <b>Users</b> (create staff, assign roles), <b>Settings</b> (integrations such as proctoring vendor, payments, Teams), <b>Audit log</b> (who did what) and <b>Compliance</b> (retention, documents, reviews).",
        "Helpdesk: the ticket queue. A learner raises a ticket from <b>Help → Raise a ticket</b>; it appears here, is assigned and answered.",
    ], ["superadmin-01-users", "helpdesk-flow-ticket-queue" if shot("helpdesk-flow-ticket-queue") else "helpdesk-01-queue"])

    d.step_page("MCA walk-through (same steps, MCA accounts)", "MCA", "MCA accounts on the sign-in page", [
        f"Student: <b>{st1(mca)['name']}</b> ({st1(mca)['email']}): MCA101 Programming in C, lecture 1 with an in-video question at 3:00.",
        f"Fee demo: <b>{accs('student', mca)[1]['name']}</b> ({accs('student', mca)[1]['email']}).",
        f"Faculty: <b>{acc('faculty', mca)['name']}</b> · Mentor: <b>{acc('mentor', mca)['name']}</b> · Evaluator: <b>{acc('evaluator', mca)['name']}</b>.",
        "Repeat pages 2 to 10 with these accounts if management asks to see MCA in detail.",
    ], ["mca-student-04-lecture", "mca-faculty-01-dashboard"])

    if REAL_N:
        d.text_page("Real students: how they sign in", [
            Paragraph(f"<b>{REAL_N}</b> BBA and MCA students from the university list now have accounts. Each student signs in on the <b>Student</b> tab with their <b>roll number</b> (for example the one printed on the ID card; capitals do not matter) and the initial password from <b>docs/students/student-logins.xlsx</b>, then changes it under Profile → Security.", S["body"]), Spacer(1, 6),
            d.table([["Programme", "Batch (intake)", "Current semester", "Students"]] + [[a, b, str(c), str(n)] for (a, b, c), n in REAL_ROWS], [40 * mm, 45 * mm, 40 * mm, 30 * mm]), Spacer(1, 8),
            Paragraph("Share each student's own row only (the sheet holds every initial password). For the management demo, use the demo accounts on page 4; to show a real student, pick one from the sheet.", S["body"]),
        ])

    # ---------- Test case catalogue ----------
    AUTO = f"Pass (automated {TODAY})"
    def status(key):
        v = RESULTS.get(key)
        if v is None: return "Manual: run before the demo"
        return AUTO if v == "passed" else f"FAILED ({v})"
    tc = [["ID", "Role", "Test case", "Steps", "Expected result", "Status"]]
    def add(i, role, name, steps, exp, key=None): tc.append([i, role, name, steps, exp, status(key) if key else "Manual: run before the demo"])
    for p in ["BBA", "MCA"]:
        k = p.lower(); s1 = st1(p)
        add(f"{p}-S01", "Student", "Sign in", f"Student tab, {s1['email']}, demo password", "Student dashboard opens with the learner's name", f"{k}-student")
        add(f"{p}-S02", "Student", "All student screens open", "Dashboard, subjects, subject, lecture, assignments, exams, results, progress, calendar, classes, fees, mentor, forums, groups, announcements, certificates, journal, feedback, support, guide, profile, exam checks", "Each page loads with no error", f"{k}-student")
        add(f"{p}-S03", "Student", "Lecture streams from Drive", "Open lecture 1 of the first subject and play", "Video plays; seeking works (byte ranges)", f"{k}-student")
        add(f"{p}-S04", "Student", "In-video checkpoint", "Play lecture 1 past 3:00", "Video pauses, question shown; stays paused until answered", None)
        add(f"{p}-S05", "Student", "Unit quiz", "Open quiz → Start quiz → answer → Submit → confirm", "Result page with score; attempt saved", f"{k}-quiz")
        add(f"{p}-S06", "Student", "Assignment submission", "Open assignment → type answer → Submit", "Submitted (attempt 1); similarity score computed", f"{k}-quiz")
        add(f"{p}-S07", "Student 2", "Fee payment and receipt", "Fees → Pay now → Pay Rs. … → Receipt", "Invoice paid; receipt PDF downloads", f"{k}-fee")
        add(f"{p}-S08", "Student", "Message mentor", "Mentor → type message → Send", "Message shown; mentor sees it in Messages", f"{k}-msg")
        add(f"{p}-S09", "Student", "Raise a support ticket", "Help → Raise a ticket → Title, Details → Send ticket", "Ticket listed as Open; helpdesk sees it", f"{k}-msg")
        add(f"{p}-S10", "Student", "Proctored exam: checks", "Exams → Enter exam → system, identity, screen share, rules", "All checks pass or ID fallback offered; Start enabled", None)
        add(f"{p}-S11", "Student", "Proctored exam: attempt and submit", "Answer questions; look away once; Submit", "Answers saved; warning shown; proctor sees the flag", None)
        add(f"{p}-F01", "Faculty", "All faculty screens open", "Dashboard, subjects, subject, outcomes, question bank, quizzes, assignments, sessions, students, evaluation, doubts, forums, groups, analytics, calendar, question papers, papers, tasks, announcements, guide", "Each page loads with no error", f"{k}-faculty")
        add(f"{p}-F02", "Faculty", "Grade an assignment", "Assignments → Submissions → Grade → rubric marks, feedback → Save grade", "\"Saved … marks\"; learner's marks updated", f"{k}-quiz")
        add(f"{p}-F03", "Faculty", "Schedule a live class", "Sessions → Create Teams meeting", "Session listed; learners see it under Classes", None)
        add(f"{p}-M01", "Mentor", "Mentor screens open", "Dashboard, learners, learner detail, messages, chat, interactions, sessions", "Each page loads; demo students listed", f"{k}-mentor")
        add(f"{p}-M02", "Mentor", "Read and reply to a learner", "Messages → open learner → reply", "Reply appears for the learner", f"{k}-msg")
        add(f"{p}-E01", "Evaluator", "Evaluator screens open", "Dashboard, papers, scripts", "Each page loads with no error", f"{k}-mentor")
        add(f"{p}-E02", "Evaluator", "Mark a script", "Scripts → open → enter marks → Save draft / Submit", "Marks saved; script status changes", None)
    add("ADM-01", "Admin", "All admin screens open", "25 screens: dashboard, programmes, subject, coverage, batches, students, student, insights, import, mentors, timetable, exams, question papers, results, degrees, fees, payments, refunds, analytics, reports, announcements, support, tasks, compliance", "Each page loads with no error", "admin")
    add("ADM-02", "Admin", "Bulk student import", "Students → Import → upload CSV (name, email, mobile, programme, batch, dob, …)", "Preview, then learners created and enrolled", None)
    add("ADM-03", "Admin", "Publish results", "Results → Approve → Publish results", "Learners see results; marksheets available", None)
    add("ADM-04", "Admin", "See a payment", "Fees → Payments after the fee demo", "Payment and receipt number listed", None)
    add("SA-01", "Super admin", "Governance screens open", "Users, API keys, settings, audit, grace marks, retention, compliance documents, reviews", "Each page loads with no error", "superadmin")
    add("SA-02", "Super admin", "Create a staff user", "Users → Add → name, email, role", "User created; can sign in after setting a password", None)
    add("PR-01", "Proctor", "Proctor screens open", "Live, incidents", "Each page loads with no error", "superadmin")
    add("PR-02", "Proctor", "Review an incident", "Incidents → open flag → view snapshot → Note / Terminate", "Decision recorded in the audit trail", None)
    add("HD-01", "Helpdesk", "Helpdesk screens open", "Queue, helpcenter", "Each page loads with no error", "superadmin")
    add("HD-02", "Helpdesk", "Ticket from a learner arrives", "Helpcenter → Team tickets after S09", "The learner's ticket is listed", "bba-msg")
    add("ST-01", "Real student", "Sign in with roll number", "Student tab → roll number (any capitals) → initial password", "Student dashboard for the right semester; a wrong roll number shows \"Incorrect login ID or password\"", "roll-login")
    add("ST-02", "Real student", "Correct subjects by semester", "Sign in as a semester-3 BBA student → My subjects", "Semesters 1–3 listed, semester 3 marked current", None)
    d.table_pages("Test case catalogue", tc, [18 * mm, 20 * mm, 40 * mm, 92 * mm, 62 * mm, 37 * mm], per_page=9)

    # ---------- Limitations ----------
    d.text_page("Known limitations and open items", [
        d.table([["Item", "Status", "Who"],
            ["Live site videos and in-house proctoring", "Need the .env.vercel import and a redeploy (checklist item 1). Works on the test server today.", "IT"],
            ["Real BBA and MCA learners", f"{REAL_N} students imported from the university list; they sign in with their roll number and an initial password (sheet: docs/students/student-logins.xlsx). The list had no email, mobile or fee status, so emails are LMS-only, no invoices were raised and mentors are not yet assigned.", "OL Cell"],
            ["Content for later semesters", "BBA has content for semesters 1–3 and MCA for 1, 2 and 4. BBA semester 5–6 and MCA semester 3 students can sign in but see no current-semester subjects until that material is imported.", "OL Cell"],
            ["MCA specialisations", "AI (Intel), Cyber Security (CSCD, SecurEyes) and Data Science (HVET) students are enrolled in MCA with the core MCA subjects; specialisation subjects need their material.", "Academics"],
            ["Email and SMS", "Mock mode: messages show in the app only. Needs the university mail and SMS provider details.", "IT"],
            ["Payment gateway", "Test checkout. Needs the gateway merchant keys for live payments.", "Finance"],
            ["Live video proctoring (LiveKit)", "Planned next; AI proctoring and incident review work now.", "Development"],
            ["Admissions portal", "Switched off for this phase.", "OL Cell"],
            ["Credits per subject", "To be confirmed by the university.", "Academics"],
            ["Security before go-live", "Rotate all keys and passwords used during development; remove demo accounts or change their password.", "IT"],
        ], [70 * mm, 150 * mm, 34 * mm]),
    ])

    d.text_page("Resetting the demo", [
        Paragraph("Rehearsals leave payments, quiz attempts, submissions, messages and tickets on the demo accounts. To start fresh, a developer runs, from the project folder:", S["body"]), Spacer(1, 6),
        Paragraph("<font face='Courier'>node scripts/demo-accounts.mjs --remove</font><br/><font face='Courier'>node scripts/demo-accounts.mjs</font>", S["body"]), Spacer(1, 6),
        Paragraph("The first command removes only the demo.* accounts and everything they created; the second recreates them with the same login IDs and password. Real learners and content are untouched.", S["body"]),
        Spacer(1, 10),
        Paragraph("Automated checks", S["h2"]),
        Paragraph("<font face='Courier'>tests/e2e/demo-accounts.spec.ts</font> signs in every demo account and opens every screen of its role; <font face='Courier'>tests/e2e/demo-flows.spec.ts</font> runs the payment, quiz, assignment, grading, mentor message and ticket flows. Test cases marked <i>Pass (automated)</i> were run by these checks on the date shown.", S["body"]),
    ])

# First pass to learn page numbers, second pass for real with contents.
import io
real_out = OUT
d.c = canvas.Canvas(io.BytesIO(), pagesize=(W, H)); d.page = 2
build_body(d)
toc = d.toc

d = Deck(); c = d.c
# cover again
c.setFillColor(MAROON); c.rect(0, 0, W, H, stroke=0, fill=1)
c.setFillColor(GOLD); c.rect(0, H * 0.36, W, 2.2 * mm, stroke=0, fill=1)
if os.path.exists(logo): c.drawImage(logo, M + 4 * mm, H - 50 * mm, 30 * mm, 30 * mm, mask="auto", preserveAspectRatio=True)
c.setFillColor(colors.white); c.setFont("Helvetica-Bold", 34); c.drawString(M + 4 * mm, H * 0.58, "SSU Online LMS")
c.setFont("Helvetica", 20); c.drawString(M + 4 * mm, H * 0.58 - 30, "Demo and test guide: BBA and MCA")
c.setFont("Helvetica", 12); c.setFillColor(colors.HexColor("#F3D98B"))
c.drawString(M + 4 * mm, H * 0.58 - 56, "Step-by-step demo for management, test cases for every role, and sign-in details")
c.setFillColor(colors.white); c.setFont("Helvetica", 11)
c.drawString(M + 4 * mm, H * 0.36 - 28, f"Site: {SITE}")
c.drawString(M + 4 * mm, H * 0.36 - 46, f"Prepared {TODAY} · Online Learning Cell, Sri Sri University")
c.setFont("Helvetica-Bold", 10); c.setFillColor(colors.HexColor("#F3D98B"))
c.drawString(M + 4 * mm, 16 * mm, "CONFIDENTIAL: this document contains sign-in details for the demo accounts. Do not forward outside the review team.")
d.page += 1; c.showPage()
top = d.frame("Contents")
half = (len(toc) + 1) // 2
for col, part in enumerate([toc[:half], toc[half:]]):
    y = top - 6 * mm; x = M + col * (W - 2 * M) / 2
    for title, pg in part:
        c.setFont("Helvetica", 11); c.setFillColor(INK); c.drawString(x, y, title)
        c.setFillColor(MAROON); c.drawRightString(x + (W - 2 * M) / 2 - 10 * mm, y, str(pg)); y -= 8.5 * mm
d.end()
build_body(d)
d.c.save()
print(f"wrote {os.path.relpath(OUT, ROOT)} · {d.page} pages · {sum(1 for f in os.listdir(SHOTS) if f.endswith('.png'))} screenshots available")
