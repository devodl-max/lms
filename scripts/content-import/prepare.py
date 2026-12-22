# Step 2: build the import bundle for one programme from the SSU content folders.
#
#   python prepare.py <work dir> <programme config json>
#
# <work dir> holds, per subject code: <CODE>.pdf (SLM), <CODE>.xls/.xlsx (question bank), plus units.json
# (from slm_body.py + slm_units.py) and videos.json ({code: [{id, title, size}]} from the Drive listing).
# Writes <work dir>/out/<CODE>/unit-NN.pdf (one PDF per unit) and <work dir>/out/bundle.json.
import json, os, random, re, sys
import pymupdf
from qbread import sheets

work, cfg_path = sys.argv[1], sys.argv[2]
cfg = json.load(open(cfg_path, encoding="utf-8"))
units_all = json.load(open(os.path.join(work, "units.json"), encoding="utf-8"))
videos_all = json.load(open(os.path.join(work, "videos.json"), encoding="utf-8"))
out_dir = os.path.join(work, "out")
os.makedirs(out_dir, exist_ok=True)

def norm(s): return re.sub(r"\s+", " ", str(s if s is not None else "")).strip()
def num(v):
    m = re.search(r"\d+", str(v if v is not None else ""))
    return int(m.group()) if m else None
ROMAN = {"I": 1, "II": 2, "III": 3, "IV": 4, "V": 5, "VI": 6}

def bloom(v):
    s = norm(v).lower()
    if not s: return None
    m = re.search(r"l\s*(\d)", s) or re.fullmatch(r"(\d)(\.0)?", s)
    if m: return f"L{m.group(1)}"
    for k, n in [("remember", 1), ("understand", 2), ("apply", 3), ("analy", 4), ("evaluat", 5), ("creat", 6)]:
        if k in s: return f"L{n}"
    return None
def difficulty(b): return {None: "medium", "L1": "easy", "L2": "easy", "L3": "medium"}.get(b, "hard")

def header_row(rows, must):
    for i, r in enumerate(rows[:8]):
        h = [norm(c).lower() for c in r]
        if any(must in x for x in h): return i, h
    return None, None
def col(h, *keys, exclude=()):
    for i, x in enumerate(h):
        if any(k in x for k in keys) and not any(e in x for e in exclude): return i
    return None

def read_bank(path):
    sh = sheets(path)
    get = lambda pfx: next((v for k, v in sh.items() if k.strip().upper().startswith(pfx)), [])
    # MCQs: first answer column is the right option
    mcq, rows = [], get("MCQ")
    i, h = header_row(rows, "option")
    if h:
        q = col(h, "question"); r = col(h, "right", "correct"); u = col(h, "unit", "chap", "block", "module")
        co = col(h, "corresponding"); bt = col(h, "bloom", "bt level"); mk = col(h, "mark")
        opts = [k for k, x in enumerate(h) if "option" in x and k != r]
        for row in rows[i + 1:]:
            row = list(row) + [None] * 12
            text = norm(row[q])
            choices = [norm(row[r])] + [norm(row[k]) for k in opts[:3]]
            if not text or not choices[0] or sum(1 for c in choices if c) < 2: continue
            b = bloom(row[bt]) if bt is not None else None
            mcq.append({"text": text, "choices": [c for c in choices if c], "unit": num(row[u]) if u is not None else None,
                        "co": num(row[co]) if co is not None else None, "bloom": b})
    # Descriptive questions (no answers): kept for teachers' papers and block assignments
    desc, rows = [], get("DESCRIPTIVE")
    i, h = header_row(rows, "question")
    if h:
        q = col(h, "question"); u = col(h, "unit", "chap", "block", "module"); mk = col(h, "mark")
        co = col(h, "corresponding"); bt = col(h, "bloom", "bt level"); ev = col(h, "evaluation")
        for row in rows[i + 1:]:
            row = list(row) + [None] * 12
            text = norm(row[q])
            if not text: continue
            desc.append({"text": text, "unit": num(row[u]) if u is not None else None, "marks": num(row[mk]) or 5,
                         "co": num(row[co]) if co is not None else None, "bloom": bloom(row[bt]) if bt is not None else None,
                         "pointer": norm(row[ev]) if ev is not None else ""})
    glossary, rows = [], get("GLOSSARY")
    i, h = header_row(rows, "glossary")
    if h:
        w = col(h, "glossary"); m = col(h, "meaning")
        for row in rows[i + 1:]:
            row = list(row) + [None] * 4
            if norm(row[w]) and norm(row[m]): glossary.append({"term": norm(row[w]), "meaning": norm(row[m])})
    # Syllabus units (UNIT-I .. ) give block titles when their count matches the SLM blocks
    syl, cells = [], [str(c).strip() for r in get("SYLLABUS") for c in r if c is not None and str(c).strip()]
    label = re.compile(r"(?i)^(?:unit|module|block)\s*[-–:]?\s*([IVX]+|\d+)\b\s*[:.\-–]?\s*(.*)$", re.S)
    for k, c in enumerate(cells):
        m = label.match(c)
        if not m: continue
        rest = m.group(2).strip()
        if not rest and k + 1 < len(cells) and not label.match(cells[k + 1]): rest = cells[k + 1]
        first = norm(rest.split("\n")[0]).strip(" :-–")
        syl.append(first[:90] if first and len(first) <= 90 else (first[:87].rsplit(" ", 1)[0] + "…" if first else ""))
    return mcq, desc, glossary, syl

def video_block(code, title, nblocks):
    t = title
    for pat in cfg.get("videoTopics", {}).get(code, []):  # topic-named lectures, in syllabus order
        if pat["match"].lower() in t.lower(): return pat["block"]
    rules = [r"(?i)unit[\s_]*0?(\d)\b", r"(?i)unit[\s_]*0?(\d)(?=_)", r"(?i)(?:^|[_\s])U\s*(\d)\b", r"(?i)REV(?:ISION)?[\s_]*0?(\d)(?=_)",
             r"(?i)MODULE_(\d)", r"(?i)_REV_0?(\d)", r"(?i)DATA_ANAL_0?(\d)_", r"(?i)STUDIES_0?(\d)_", r"(?i)unit_0?(\d)_", r"(?i)VDO_0?(\d)_"]
    for r in rules:
        m = re.search(r, t)
        if m: return min(int(m.group(1)), nblocks)
    for pat in cfg.get("videoDefault", {}).get(code, []):
        if pat["match"].lower() in t.lower(): return pat["block"]
    return None

def video_order(title):
    nums = [int(x) for x in re.findall(r"\d+", re.sub(r"(?i)\b(1080p|mp4)\b", "", title))]
    return nums[-1] if nums else 0

bundle = {"programme": cfg["programme"], "subjects": []}
report = []
random.seed(2026)
for s in cfg["subjects"]:
    code = s["code"]
    u = units_all.get(code)
    bank_file = next((os.path.join(work, code + e) for e in (".xlsx", ".xls") if os.path.exists(os.path.join(work, code + e))), None)
    mcq, desc, glossary, syl = read_bank(bank_file) if bank_file else ([], [], [], [])
    subj = {**s, "blocks": [], "mcq": mcq, "descriptive": desc, "glossary": glossary, "notes": []}
    if not u:
        subj["notes"].append("Study material (SLM PDF) not available: structure taken from the question bank units.")
        n_units = max([q["unit"] or 0 for q in mcq + desc] + [1])
        titles_cfg = cfg.get("unitTitles", {}).get(code, {})
        blocks_cfg = cfg.get("unitBlocks", {}).get(code, {})
        n_units = max(n_units, *[int(k) for k in titles_cfg] or [0])
        blk = lambda n: next((int(b) for b, (a, z) in blocks_cfg.items() if a <= n <= z), 1 + (n - 1) * 4 // n_units)
        u = {"units": [{"n": n, "title": titles_cfg.get(str(n), f"Unit {n}"), "block": blk(n), "start": None, "end": None} for n in range(1, n_units + 1)]}
    # units the PDF scan missed: {"n", "title", "start" (0-based page), "block"}; ends are recomputed from the next start
    fixes = cfg.get("unitFix", {}).get(code, [])
    if fixes and u.get("units"):
        have = {x["n"] for x in u["units"]}
        u["units"] += [{**f, "end": None} for f in fixes if f["n"] not in have]
        u["units"].sort(key=lambda x: x["start"])
        last = u["units"][-1]["end"]
        for x, nxt in zip(u["units"], u["units"][1:] + [None]):
            x["end"] = nxt["start"] - 1 if nxt else (last if last is not None else x["start"])
        assert [x["n"] for x in u["units"]] == sorted(x["n"] for x in u["units"]), f"{code}: unit order after fixes"
    pdf = pymupdf.open(os.path.join(work, code + ".pdf")) if os.path.exists(os.path.join(work, code + ".pdf")) else None
    os.makedirs(os.path.join(out_dir, code), exist_ok=True)
    nblocks = max(x["block"] for x in u["units"])
    blocks = {b: {"n": b, "units": []} for b in range(1, nblocks + 1)}
    gl_lower = [(g, re.compile(r"(?i)\b" + re.escape(g["term"]) + r"\b")) for g in glossary]
    for x in u["units"]:
        title = re.sub(r"\s*Page \d+ of \d+.*$", "", x["title"]).strip(" \"'“”")  # page footers caught by the contents scan
        title = cfg.get("unitTitleFix", {}).get(code, {}).get(str(x["n"]), title)
        unit = {"n": x["n"], "title": title, "pdf": None, "pages": 0, "keyterms": []}
        if pdf is not None and x["start"] is not None:
            part = pymupdf.open(); part.insert_pdf(pdf, from_page=x["start"], to_page=x["end"])
            rel = f"{code}/unit-{x['n']:02d}.pdf"
            part.save(os.path.join(out_dir, rel), garbage=3, deflate=True)
            unit["pdf"], unit["pages"] = rel, x["end"] - x["start"] + 1
            text = " ".join(pdf[p].get_text() for p in range(x["start"], x["end"] + 1))
            unit["keyterms"] = [g for g, rx in gl_lower if rx.search(text)][:15]
        blocks[x["block"]]["units"].append(unit)
    titles = syl if len(syl) == nblocks else []
    for b in blocks.values():
        first, last = b["units"][0]["n"], b["units"][-1]["n"]
        t = (titles[b["n"] - 1] if titles else "").rstrip(".").strip()
        if t.isupper(): t = t.title()
        b["title"] = f"Block {b['n']}: {t}" if t and len(t) <= 60 and "…" not in t else f"Block {b['n']} (Units {first}–{last})"
        b["videos"] = []
    unit_block = {x["n"]: x["block"] for x in u["units"]}
    by_block = code in cfg.get("qbUnitIsBlock", [])  # the bank's "unit" column holds the block number
    for q in mcq + desc:
        if by_block: q["block"], q["unit"] = (q["unit"] if q["unit"] in blocks else None), None
        elif q["unit"] not in unit_block: q["unit"] = None
    if by_block: subj["notes"].append("The question bank is tagged by block, not unit: unit quizzes draw from the whole block.")
    unmatched = []
    for v in videos_all.get(code, []):
        bn = video_block(code, v["title"], nblocks)
        if bn is None: unmatched.append(v["title"]); bn = nblocks
        rev = bool(re.search(r"(?i)rev(ision)?|summary", v["title"]))
        blocks[bn]["videos"].append({"id": v["id"], "title": v["title"], "size": v["size"], "revision": rev, "order": video_order(v["title"])})
    for b in blocks.values():
        b["videos"].sort(key=lambda v: (v["revision"], v["order"], v["title"]))
        k = r = 0
        for v in b["videos"]:
            if v["revision"]: r += 1; v["label"] = f"Revision {r}"
            else: k += 1; v["label"] = f"Lecture {k}"
    if unmatched: subj["notes"].append(f"{len(unmatched)} video(s) without a unit number were added to the last block: " + ", ".join(unmatched))
    if not videos_all.get(code): subj["notes"].append("No video folder for this subject.")
    subj["blocks"] = list(blocks.values())
    lab = os.path.join(work, "lab", code + ".pdf")
    if os.path.exists(lab):
        import shutil; shutil.copy(lab, os.path.join(out_dir, code, "lab-manual.pdf")); subj["lab"] = f"{code}/lab-manual.pdf"
    alm = os.path.join(work, "alm", code + ".xlsx")
    if os.path.exists(alm):
        links = [norm(c) for r in next(iter(sheets(alm).values()))[1:] for c in r if re.match(r"https?://", norm(c))]
        subj["links"] = list(dict.fromkeys(links))
    bundle["subjects"].append(subj)
    per_unit = {}
    for q in mcq: per_unit[q["unit"]] = per_unit.get(q["unit"], 0) + 1
    report.append(f"{code}: {nblocks} blocks, {len(u['units'])} units, {sum(1 for x in u['units'] if x['start'] is not None)} unit PDFs, "
                  f"{len(mcq)} MCQ ({per_unit.get(None, 0)} untagged), {len(desc)} descriptive, {len(glossary)} glossary, "
                  f"{sum(len(b['videos']) for b in blocks.values())} videos, block titles from syllabus: {bool(titles)}")
json.dump(bundle, open(os.path.join(out_dir, "bundle.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("\n".join(report))
