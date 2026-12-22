# Step 1a: find unit start pages in each SLM PDF from the body ("UNIT n" + "n.1 Objectives").
# Usage: python slm_body.py <dir with <CODE>.pdf, e.g. BBC101.pdf>  -> writes structure.json in that dir
import sys, os
os.chdir(sys.argv[1] if len(sys.argv) > 1 else ".")
import pymupdf, re, json, glob
OBJ = r"^\s*{n}\s*\.\s*1\s*\.?\s*(learning\s+)?objectives?\b"
ANYOBJ = re.compile(r"(?im)^\s*(\d+)\s*\.\s*1\s*\.?\s*(learning\s+)?objectives?\b")
UNITH = r"(?im)^\s*unit\s*[-–—:]*\s*{n}\b"
BLOCKH = re.compile(r"(?im)^\s*block\s*[-–—:]*\s*(\d+|i{1,3}|iv)\b")
ROMAN = {"i": 1, "ii": 2, "iii": 3, "iv": 4}
def norm(s): return re.sub(r"\s+", " ", s).strip()
def listing(t):  # contents / block-intro pages list many units
    return len(set(ANYOBJ.findall(t) and [x[0] for x in ANYOBJ.findall(t)])) > 1 or t.count("....") > 3
def title_from(t, n):
    lines = [l.strip() for l in t.splitlines()]
    for i, l in enumerate(lines):
        if re.match(UNITH.format(n=n)[5:], l, re.I):
            parts = [re.sub(r"(?i)^unit\s*[-–—:]*\s*%d\s*[-–—:.]*\s*" % n, "", l)]
            for nl in lines[i + 1:i + 4]:
                if not nl or re.match(r"^\d+\s*\.\s*\d", nl): break
                parts.append(nl)
            return norm(" ".join(parts)).strip(" -–—:.")
    return None
def analyse(f):
    d = pymupdf.open(f)
    texts = [d[i].get_text() for i in range(len(d))]
    units, after, miss = [], 3, 0
    n = 1
    while n < 40 and miss < 3:
        start = None
        for i in range(after, len(d)):
            t = texts[i]
            if re.search(OBJ.format(n=n), t, re.I | re.M) and not listing(t):
                start = i; break
        if start is None:  # fallback: a page that opens with a UNIT n heading
            for i in range(after, len(d)):
                t = texts[i]; head = "\n".join(t.splitlines()[:8])
                if re.search(UNITH.format(n=n), head) and not listing(t):
                    start = i; break
        if start is None: miss += 1; n += 1; continue
        miss = 0
        # the heading may sit on the previous page when objectives start a new page
        title = title_from(texts[start], n) or (title_from(texts[start - 1], n) if start else None)
        if not title_from(texts[start], n) and start and re.search(UNITH.format(n=n), texts[start - 1]) and not listing(texts[start - 1]): start -= 1
        units.append({"n": n, "title": title, "start": start}); after = start + 1; n += 1
    # blocks: block-heading pages that are not contents pages
    marks = []
    for i, t in enumerate(texts[3:], 3):
        head = "\n".join(t.splitlines()[:6])
        m = BLOCKH.search(head)
        if m and t.count("....") < 3:
            v = m.group(1).lower(); marks.append((i, int(v) if v.isdigit() else ROMAN[v]))
    for u in units:
        prev = [b for (p, b) in marks if p <= u["start"]]
        u["block"] = prev[-1] if prev else 1
    for k, u in enumerate(units):
        nxt = units[k + 1]["start"] if k + 1 < len(units) else len(d)
        bstarts = [p for (p, b) in marks if u["start"] < p < nxt]
        u["end"] = (min(bstarts) if bstarts else nxt) - 1
    return {"pages": len(d), "units": units}
res = {}
for f in sorted(glob.glob("[A-Z]*[0-9].pdf")):
    code = f[:6]; r = analyse(f); res[code] = r
    us = r["units"]
    blocks = {}
    for u in us: blocks.setdefault(u["block"], []).append(u["n"])
    print(code, r["pages"], "p |", len(us), "units | blocks", {k: f"{v[0]}-{v[-1]}" for k, v in blocks.items()}, "| no title:", [u["n"] for u in us if not u["title"]])
json.dump(res, open("structure.json", "w", encoding="utf-8"), indent=1, ensure_ascii=False)
