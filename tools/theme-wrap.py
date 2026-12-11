# Used once for SlothLynx 2.2 (run: python3 tools/theme-wrap.py <files>); kept for new screens.
"""Wraps the 'room' colours of the client in theme variables with the felt value as fallback.

The felt theme defines none of the --th-* variables, so every fallback applies and the felt look
is byte-for-byte what it was. OLED black and White define them (index.css).

Rules (applied to source text of TS/TSX files):
- rgba(244,239,224,A)  -> rgba(var(--th-ink-rgb, 244,239,224), A)      (ink at any alpha)
  except the ivory "selected" fill at 0.94 -> var(--th-pick, ...)
- rgba(255,255,255,A)  -> rgba(var(--th-hi-rgb, 255,255,255), A)       (hairlines, washes)
  but not inside a gradient or an inset shadow (gloss on buttons and tiles stays white)
- rgba(0,0,0,A)        -> rgba(var(--th-lo-rgb, 0,0,0), A)             (shadows, dark insets)
- dark green glass rgba (r<40, g<60, b<60, g>r, alpha>=0.6) -> var(--th-glass, ...)
- dark green scrim (same, alpha<0.6) -> var(--th-scrim, ...)
- the felt radial gradients -> var(--th-room, ...), solid felt greens as background -> var(--th-room-base, ...)
- text hexes (not gradient stops): #f4efe0 ink, #fff3c4/#f7f1de cream, #ffe3a1 gold-soft,
  #ffd978 gold, #f2b134 gold-deep, #fecaca danger, #bbf7d0 ok
- #12382d as a text colour -> var(--th-pick-ink, #12382d)
Skipped: CSS rule blocks for buttons (selectors with "btn" or "-start"), which keep their look.
"""
import re
import sys

INK = r"rgba\(\s*244\s*,\s*239\s*,\s*224\s*,\s*([0-9.]+)\s*\)"
HI = r"rgba\(\s*255\s*,\s*255\s*,\s*255\s*,\s*([0-9.]+)\s*\)"
LO = r"rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*([0-9.]+)\s*\)"
ANY_RGBA = r"rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([0-9.]+)\s*\)"
FELT_GREENS = ("#1f6b53", "#1c5a46", "#1f5a47", "#1f5f5a", "#6b2f45", "#4a3480")
HEX_TOKENS = {
    "#f4efe0": "ink",
    "#fff3c4": "cream",
    "#f7f1de": "cream",
    "#ffe3a1": "gold-soft",
    "#ffd978": "gold",
    "#f2b134": "gold-deep",
    "#fecaca": "danger",
    "#bbf7d0": "ok",
}


def in_gradient(text: str, pos: int) -> bool:
    """Whether pos sits inside an unclosed ...gradient( on the same logical value."""
    start = max(text.rfind('"', 0, pos), text.rfind("`", 0, pos), text.rfind(";", 0, pos), text.rfind("\n", 0, pos))
    seg = text[start + 1 : pos]
    depth = 0
    for m in re.finditer(r"gradient\(|\(|\)", seg):
        tok = m.group(0)
        if tok == "gradient(":
            depth += 1
        elif tok == ")":
            depth = max(0, depth - 1)
    # Only count opening of gradient; plain parens balance themselves roughly.
    opens = len(re.findall(r"gradient\(", seg))
    closes_after = 0
    # crude: inside if the last gradient( has more ( than ) after it
    last = seg.rfind("gradient(")
    if last < 0:
        return False
    tail = seg[last:]
    return tail.count("(") > tail.count(")")


def in_inset(text: str, pos: int) -> bool:
    start = max(text.rfind('"', 0, pos), text.rfind("`", 0, pos), text.rfind(";", 0, pos), text.rfind("\n", 0, pos), text.rfind(",", 0, pos) if not text[max(0, pos - 1)] == "(" else -1)
    # walk back over commas that sit inside parens
    seg_start = pos
    depth = 0
    i = pos - 1
    while i >= 0:
        c = text[i]
        if c == ")":
            depth += 1
        elif c == "(":
            if depth == 0:
                break
            depth -= 1
        elif c in "\"`;\n{" and depth == 0:
            break
        elif c == "," and depth == 0:
            break
        i -= 1
    seg = text[i + 1 : pos]
    return "inset" in seg


def skip_spans(text: str):
    """Spans of CSS rule blocks for buttons, which keep their own look."""
    spans = []
    for m in re.finditer(r"([^{}\n]*(?:btn|-start)[^{}\n]*)\{", text):
        sel = m.group(1)
        if "${" in sel or "=>" in sel or "(" in sel and ":" in sel and "@" not in sel and "." not in sel:
            continue
        if "." not in sel:
            continue
        # find the matching brace
        depth = 0
        j = m.end() - 1
        while j < len(text):
            if text[j] == "{":
                depth += 1
            elif text[j] == "}":
                depth -= 1
                if depth == 0:
                    break
            j += 1
        spans.append((m.start(), j))
    return spans


def transform(text: str, name: str) -> tuple[str, dict]:
    counts = {}
    spans = skip_spans(text)
    if name.endswith("overlay.ts"):
        k = text.find("/* Action buttons")
        if k >= 0:
            spans.append((k, len(text)))

    def skipped(pos):
        return any(a <= pos <= b for a, b in spans)

    out = []
    i = 0
    pat = re.compile("|".join([ANY_RGBA, r"radial-gradient\([^\"`;]*?\)(?=\s*[,\"`;])", r"#[0-9a-fA-F]{6}\b"]))
    for m in pat.finditer(text):
        s = m.group(0)
        pos = m.start()
        rep = None
        if skipped(pos):
            pass
        elif s.startswith("rgba"):
            r, g, b, a = (int(m.group(1)), int(m.group(2)), int(m.group(3)), m.group(4))
            if (r, g, b) == (244, 239, 224):
                if a in ("0.94", "0.95", "0.96"):
                    rep = f"var(--th-pick, {s})"
                else:
                    rep = f"rgba(var(--th-ink-rgb, 244,239,224), {a})"
            elif (r, g, b) == (255, 255, 255):
                if not in_gradient(text, pos) and not in_inset(text, pos):
                    rep = f"rgba(var(--th-hi-rgb, 255,255,255), {a})"
            elif (r, g, b) == (0, 0, 0):
                rep = f"rgba(var(--th-lo-rgb, 0,0,0), {a})"
            elif r < 40 and g < 60 and b < 60 and g > r:
                rep = f"var(--th-glass, {s})" if float(a) >= 0.6 else f"var(--th-scrim, {s})"
        elif s.startswith("radial-gradient"):
            low = s.lower()
            if any(gr in low for gr in FELT_GREENS) and "circle at" not in low:
                rep = f"var(--th-room, {s})"
        else:  # hex
            low = s.lower()
            after = text[m.end() : m.end() + 6]
            if re.match(r"\s*\d+(\.\d+)?%", after) or in_gradient(text, pos):
                pass
            elif low in HEX_TOKENS:
                rep = f"var(--th-{HEX_TOKENS[low]}, {s})"
            elif low in ("#12382d", "#0b2a21", "#0a241c"):
                before = text[max(0, pos - 40) : pos]
                if re.search(r"color\s*:\s*[\"']?\s*$", before) and "background" not in before[-14:]:
                    rep = f"var(--th-pick-ink, {s})"
                elif re.search(r"(background|background-color)\s*:\s*[\"']?\s*$", before) or re.search(r"\),\s*$", before):
                    rep = f"var(--th-room-base, {s})"
        if rep is not None:
            out.append(text[i:pos])
            out.append(rep)
            i = m.end()
            key = rep.split(",")[0]
            counts[key] = counts.get(key, 0) + 1
    out.append(text[i:])
    return "".join(out), counts


if __name__ == "__main__":
    total = {}
    for path in sys.argv[1:]:
        src = open(path).read()
        new, counts = transform(src, path)
        if new != src:
            open(path, "w").write(new)
        print(path, sum(counts.values()))
        for k, v in counts.items():
            total[k] = total.get(k, 0) + v
    print(total)
