"""Assign each lecture video of a block to the unit it teaches, and give it a topic title.

Usage: python scripts/video-units/match.py <workdir>        (reads structure.json + intros.json, writes plan.json)

Signals: the opening ~90 s of each lecture (intros.json, Whisper, translated to English) vs each unit's study material
(unit title, key terms and the unit PDF), compared with TF-IDF cosine similarity. Lectures in a block are recorded in
unit order, so the assignment is monotonic (dynamic programming: unit never goes backwards). Revision videos are
matched freely and placed after the lectures. Each video is titled with the unit section heading it matches best.
Low-confidence decisions are marked "review" in plan.json and in the printed report.
"""
import json, math, os, re, sys
from collections import Counter
import pymupdf

W = sys.argv[1]
S = json.load(open(os.path.join(W, "structure.json"), encoding="utf-8"))
I = json.load(open(os.path.join(W, "intros.json"), encoding="utf-8"))

STOP = set("""a about above after again all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its itself just let me more most my no nor not now of off on once only or other our ours out over own same she should so some such than that the their them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours
okay ok yes so guys students student today lecture session class discuss discussion topic going let lets start started see know right also basically actually very one two three first second third part unit chapter module block concept concepts understand thing things like want come came well good morning hello welcome everyone thank thanks next last time already done mean means meaning call called behind subject basic important complete take describe content example real model wasting waste concern concerned far detail details proceed overall really definitely obviously particular point points give given make made way main try need able said say tell told talk talking little bit hope doing doing fine break video videos notice screen question questions answer answers exam exams syllabus course different type types various""".split())

def stem(w):
    for suf in ("ations", "ation", "ings", "ing", "ies", "es", "ed", "ly", "s"):
        if len(w) > len(suf) + 3 and w.endswith(suf):
            return w[: -len(suf)] + ("y" if suf == "ies" else "")
    return w

def toks(t):
    return [stem(w) for w in re.findall(r"[a-z]{3,}", (t or "").lower()) if w not in STOP]

SKIP_HEAD = re.compile(r"(?i)objective|introduction|summary|key\s*words|keywords|self[-\s]?assess|answers?|references|suggested|check your|further reading|glossary|exercise|questions|let us sum|activity|learning outcome|case study")

def pdf_text_and_heads(path, unit_no):
    if not path or not os.path.exists(path):
        return "", []
    d = pymupdf.open(path)
    text = "\n".join(p.get_text() for p in d)
    heads, lines = [], text.splitlines()
    pat = re.compile(r"^\s*%d\s*\.\s*(\d{1,2})(?:\s*\.\s*(\d{1,2}))?\s*[.:)-]?\s+([A-Za-z][^\n]{3,90})$" % unit_no)
    for i, l in enumerate(lines):
        m = pat.match(l)
        if not m:
            continue
        title = re.sub(r"\s+", " ", m.group(3)).strip(" .:")
        # A heading that wraps ("Case studies-environmental effects of" / "extracting and using mineral resources")
        nxt = lines[i + 1].strip() if i + 1 < len(lines) else ""
        if nxt and not re.match(r"^\d+\s*\.", nxt) and len(nxt) < 70 and (re.search(r"(?i)(\b(of|and|in|for|the|on|to|with|its|an?)|[,&-])$", title) or (title.isupper() and nxt.isupper())):
            title = (title + " " + nxt).strip(" .:")
        title = title.strip(" -")
        if SKIP_HEAD.search(title) or "...." in l or len(title.split()) > 12:
            continue
        body = " ".join(lines[i + 1 : i + 30])
        heads.append({"no": f"{unit_no}.{m.group(1)}" + (f".{m.group(2)}" if m.group(2) else ""), "title": title, "text": (title + " ") * 5 + body, "tvec_title": title})
    # keep the first occurrence of each number (contents pages repeat them)
    seen, out = set(), []
    for h in heads:
        if h["no"] in seen:
            continue
        seen.add(h["no"]); out.append(h)
    return text, out

def vec(tokens, idf):
    c = Counter(tokens)
    v = {w: (1 + math.log(n)) * idf.get(w, 0) for w, n in c.items()}
    norm = math.sqrt(sum(x * x for x in v.values())) or 1
    return {w: x / norm for w, x in v.items()}

def cos(a, b):
    if len(a) > len(b):
        a, b = b, a
    return sum(x * b.get(w, 0) for w, x in a.items())

def nice(t):
    t = re.sub(r"\s+", " ", t).strip()
    return t[:1].upper() + t[1:].lower() if t.isupper() else t

plan, report = [], []
for subj in S:
    units = [u for b in subj["blocks"] for u in b["units"]]
    for u in units:
        n = int(re.match(r"(?i)unit\s*(\d+)", u["title"]).group(1))
        u["no"] = n
        u["text"], u["heads"] = pdf_text_and_heads(u["pdf"], n)
        title = re.sub(r"(?i)^unit\s*\d+\s*[:.-]\s*", "", u["title"])
        u["tok"] = toks((title + " ") * 8 + u["keyterms"] * 2 + " " + u["text"])
    # idf over the subject's sections (and units without sections), so a word used in only a few sections weighs more
    docs = [set(toks(h["text"])) for u in units for h in u["heads"]] + [set(u["tok"]) for u in units if not u["heads"]]
    N = len(docs)
    df = Counter(w for d in docs for w in d)
    idf = {w: math.log((N + 1) / (n + 0.5)) for w, n in df.items()}
    for u in units:
        u["vec"] = vec(u["tok"], idf)
        for h in u["heads"]:
            h["vec"] = vec(toks(h["text"]), idf)

    # Every lecture of the subject, in recorded order (video folder, then file order).
    vids = [dict(v, block=b["order"]) for b in subj["blocks"] for v in sorted(b["videos"], key=lambda v: v["order"])]
    if not vids or not units:
        continue
    K = len(units)
    for v in vids:
        t = I.get(v["id"], {}).get("text", "")
        v["tvec"] = vec(toks(t), idf)
        v["has_text"] = len(t) > 80
        v["revision"] = v["title"].lower().startswith("revision")
        sec = [max([cos(v["tvec"], h["vec"]) for h in u["heads"]] or [0]) for u in units]
        whole = [cos(v["tvec"], u["vec"]) for u in units]
        v["sims"] = [sec[k] + 0.5 * whole[k] for k in range(K)] if v["has_text"] else [0.0] * K
    # Viterbi over the lecture sequence: stay in a unit for free, switching costs SWITCH. Untranscribed lectures
    # (no signal) simply follow their neighbours.
    SWITCH = 0.06
    lect = [v for v in vids if not v["revision"]]
    if lect:
        score = [[-1e9] * K for _ in lect]; back = [[0] * K for _ in lect]
        for i, v in enumerate(lect):
            for k in range(K):
                if i == 0:  # the subject's first lecture is usually its introduction (Unit 1)
                    score[i][k] = v["sims"][k] - 0.01 * k + (0.12 if k == 0 else 0)
                else:
                    j = max(range(K), key=lambda j: score[i - 1][j] - (0 if j == k else SWITCH))
                    score[i][k] = score[i - 1][j] - (0 if j == k else SWITCH) + v["sims"][k]
                    back[i][k] = j
        k = max(range(K), key=lambda k: score[-1][k])
        for i in range(len(lect) - 1, -1, -1):
            lect[i]["unit"] = k; k = back[i][k]
    for v in vids:
        if v["revision"]:
            v["unit"] = max(range(K), key=lambda k: v["sims"][k]) if v["has_text"] and max(v["sims"]) > 0.08 else None
    # Revision videos without a clear unit stay with the lecture before them.
    prev = 0
    for v in vids:
        if v.get("unit") is None: v["unit"] = prev
        prev = v["unit"]
    per_unit = Counter()
    for v in sorted(vids, key=lambda v: (v["unit"], v["revision"], v["block"], v["order"])):
        u = units[v["unit"]]
        per_unit[(v["unit"], v["revision"])] += 1
        n = per_unit[(v["unit"], v["revision"])]
        srt = sorted(v["sims"], reverse=True)
        argmax = max(range(K), key=lambda k: v["sims"][k])
        head = max(u["heads"], key=lambda h: cos(v["tvec"], h["vec"])) if u["heads"] and v["has_text"] else None
        hs = cos(v["tvec"], head["vec"]) if head else 0
        topic = nice(head["title"]) if head and hs >= 0.10 else nice(re.sub(r"(?i)^unit\s*\d+\s*[:.-]\s*", "", u["title"]))
        if len(topic) > 70:  # keep titles readable: cut at a word boundary
            topic = topic[:70].rsplit(" ", 1)[0].rstrip(",:;-") + "…"
        title = f"{'Revision' if v['revision'] else 'Lecture'} {n} · {topic}"
        review = (not v["has_text"]) or srt[0] < 0.10 or (argmax != v["unit"] and v["sims"][argmax] - v["sims"][v["unit"]] > 0.08)
        plan.append({"id": v["id"], "subject": subj["code"], "block": v["block"], "from_chapter": v["chapter_id"], "to_chapter": u["chapter_id"],
                     "unit": u["no"], "order": n + (1000 if v["revision"] else 0), "old_title": v["title"], "title": title,
                     "sim": round(v["sims"][v["unit"]], 3), "best_unit": units[argmax]["no"], "best_sim": round(srt[0], 3), "heading_sim": round(hs, 3), "review": review})
    for v in vids:
        p_ = next(p for p in plan if p["id"] == v["id"])
        report.append(f"{subj['code']} B{v['block']} {v['title'][:40]:40} -> U{p_['unit']:<2} {'REVIEW ' if p_['review'] else '       '}sim {p_['sim']:.2f} (best U{p_['best_unit']} {p_['best_sim']:.2f}) | {p_['title'][:66]}")

json.dump(plan, open(os.path.join(W, "plan.json"), "w", encoding="utf-8"), indent=1, ensure_ascii=False)
print("\n".join(report))
print(f"\n{len(plan)} videos, {sum(p['review'] for p in plan)} marked for review")
