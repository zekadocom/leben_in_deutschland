#!/usr/bin/env python3
"""wortliste_pdf.json + tools/translations.jsonl -> words.json (oyunun okudugu dosya)."""
import json, os, random, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "wortliste_pdf.json")
TRN = os.path.join(ROOT, "tools", "translations.jsonl")
OUT = os.path.join(ROOT, "words.json")

REGION = re.compile(r"\((?:D|A|CH)(?:, ?(?:D|A|CH))*\)")
LETTERS = re.compile(r"[A-Za-zÄÖÜäöüß]{3,14}$")


def analyse(de):
    """Baslik satirindan gosterilecek kelimeyi, artikeli ve turu cikar."""
    s = REGION.sub("", de.split(" → ")[0]).strip()
    first = re.sub(r"\s+", " ", s.split(",")[0]).strip()
    m = re.match(r"(der|die|das)(/(?:der|die|das))?\s+(.+)", first)
    if m:
        art = "" if m.group(2) or "(Pl.)" in de or "(Plural)" in de else m.group(1)
        bare = re.sub(r"\s*\(Pl(?:\.|ural)\)", "", m.group(3)).strip()
        return first, art, "n", bare
    if re.search(r",.*\b(hat|ist)\b", s) and first[:1].islower() or first.startswith("("):
        bare = re.sub(r"^\(?sich\)?\s+", "", first)
        return first, "", "v", bare
    if first[:1].isupper():
        return first, "", "n", first
    return first, "", "o", first


def main():
    src = json.load(open(SRC, encoding="utf-8"))
    trn = {}
    if os.path.exists(TRN):
        for line in open(TRN, encoding="utf-8"):
            if line.strip():
                r = json.loads(line)
                trn[r["id"]] = r
    words, missing = [], 0
    for e in src:
        w, art, kind, bare = analyse(e["de"])
        t = trn.get(e["id"])
        if t is None:
            missing += 1
        ex = []
        for i, de in enumerate(e["examples"]):
            x = t["ex"][i] if t and i < len(t["ex"]) else {}
            c = x.get("c", "") or ""
            if c and c not in de:
                c = ""
            ex.append([de, x.get("tr", ""), c])
        item = {"i": e["id"], "d": e["de"], "w": w, "k": kind,
                "t": (t["tr"] if t else (e.get("tr_old") or "?")), "x": ex}
        if art:
            item["a"] = art
        if LETTERS.match(bare):
            item["b"] = bare
        if e.get("old_id") is not None:
            item["o"] = e["old_id"]
        words.append(item)
    order = [w["i"] for w in words]
    random.Random(2026).shuffle(order)
    json.dump({"v": 1, "words": words, "order": order}, open(OUT, "w", encoding="utf-8"),
              ensure_ascii=False, separators=(",", ":"))
    print(f"{len(words)} kelime, cevirisi eksik: {missing}, boyut: {os.path.getsize(OUT)//1024} KB")
    return 1 if missing and "--strict" in sys.argv else 0


if __name__ == "__main__":
    sys.exit(main())
