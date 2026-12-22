# Step 1b: merge body detection with the contents page (titles, blocks, printed pages) -> units.json
# Usage: python slm_units.py <dir>
import sys, os
os.chdir(sys.argv[1] if len(sys.argv) > 1 else ".")
import pymupdf, re, json, glob, statistics
S = json.load(open("structure.json", encoding="utf-8"))
def norm(s): return re.sub(r"\s+", " ", s).strip()
def toc(d, first_unit_page):
    out, cur, blk = [], None, 0
    for i in range(1, min(first_unit_page, 12)):
        for raw in d[i].get_text().splitlines():
            l = raw.strip()
            if not l: continue
            m = re.match(r"(?i)^unit[\s\-–—:]*(\d+)[\s\-–—:.]*(.*)$", l)
            b = re.match(r"(?i)^block\b", l)
            if m or b:
                if cur: out.append(cur)
                if b: blk += 1
                cur = {"n": int(m.group(1)), "title": m.group(2), "page": None, "block": blk or 1} if m else None
                if cur: l = m.group(2)
                else: continue
            elif cur is None: continue
            else: cur["title"] += " " + l if not re.fullmatch(r"\d+", l) else ""
            pm = re.search(r"\.{3,}\s*(\d+)\s*$", l) or (re.fullmatch(r"(\d+)", l) and re.fullmatch(r"(\d+)", l))
            if cur and pm:
                cur["page"] = int(pm.group(1)); out.append(cur); cur = None
            elif cur and re.search(r"\.{3,}", l): pass
        if cur: out.append(cur); cur = None
    clean = {}
    for e in out:
        t = norm(re.sub(r"\.{3,}.*$", "", e["title"])).strip(" -–—:.")
        t = re.sub(r"\s*\.{2,}\s*\d*\s*$", "", t); t = re.sub(r"\s+\d+\s*$", "", t)
        if e["n"] not in clean and t: clean[e["n"]] = {"title": t, "page": e["page"], "block": e["block"]}
    return clean
FIX = {r"\bMarkting\b": "Marketing", r"\bCopmetitive\b": "Competitive", r"\bTergetting\b": "Targeting", r"\bTargetting\b": "Targeting", r"\bInflaction\b": "Inflation", r"\bPlocies\b": "Policies", r"\bProtectionsim\b": "Protectionism", r"\bPrefernce\b": "Preference", r"Its’ Need": "Its Need", r"&(?=\S)": "& ", r"\bdecoding the difference\b": "Decoding the Difference"}
res = {}
for f in sorted(glob.glob("[A-Z]*[0-9].pdf")):
    code = f[:6]; d = pymupdf.open(f); s = S[code]
    units = {u["n"]: u for u in s["units"]}
    first = min(u["start"] for u in s["units"])
    # a repeated contents page later in the file means the book was pasted twice: stop there
    last = len(d) - 1
    for i in range(first + 20, len(d)):
        if d[i].get_text().count("....") > 5: last = i - 1; break
    s["units"] = [u for u in s["units"] if u["start"] <= last]
    t = toc(d, first + 1)
    offs = [units[n]["start"] - e["page"] for n, e in t.items() if n in units and e["page"]]
    off = statistics.median(offs) if offs else None
    allnums = sorted(set(units) | set(t))
    rows = []
    for n in allnums:
        u = units.get(n); e = t.get(n)
        title = (e and e["title"]) or (u and u["title"]) or f"Unit {n}"
        start = u["start"] if u else (int(e["page"] + off) if e and e["page"] and off is not None else None)
        src = "body" if u else ("toc" if start is not None else "none")
        block = (e and e["block"]) or (u["block"] if u else None)
        title = re.sub(r"\s*\.{2,}\s*\d*\s*$", "", title); title = re.sub(r"(?i)\s+\d+\s*$", "", title)
        title = re.sub(r"\s*\d+\.\d.*$", "", title)
        for a, b in FIX.items(): title = re.sub(a, b, title)
        rows.append({"n": n, "title": title.title() if title.isupper() else title, "start": start, "block": block, "src": src})
    rows = [r for r in rows if r["start"] is not None]
    rows.sort(key=lambda r: r["start"])
    for k, r in enumerate(rows):  # missing block -> previous unit's block
        if r["block"] is None: r["block"] = rows[k - 1]["block"] if k else 1
    for k, r in enumerate(rows):
        r["end"] = (rows[k + 1]["start"] - 1) if k + 1 < len(rows) else last
    res[code] = {"pages": len(d), "offset": off, "units": rows}
    print(f"== {code} offset {off}")
    for r in rows: print(f"  B{r['block']} U{r['n']:>2} p{r['start']+1}-{r['end']+1} [{r['src']}] {r['title'][:80]}")
json.dump(res, open("units.json", "w", encoding="utf-8"), indent=1, ensure_ascii=False)
