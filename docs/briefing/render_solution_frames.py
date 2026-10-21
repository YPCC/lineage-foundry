#!/usr/bin/env python3
"""Solution briefing. Same paper-and-navy system as the problem film, with the real screens."""
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path

OUT = Path("/tmp/solution-frames")
OUT.mkdir(parents=True, exist_ok=True)
W, H = 1920, 1080
NAVY = (27, 58, 95)
INK = (23, 32, 51)
MUTED = (94, 104, 118)
PAPER = (243, 239, 230)
CARD = (251, 248, 242)
LINE = (221, 214, 200)
SIGNAL = (138, 75, 18)

REG = ImageFont.truetype("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf", 30)
REG_SM = ImageFont.truetype("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf", 22)
BOLD = ImageFont.truetype("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf", 58)
BOLD_MD = ImageFont.truetype("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf", 32)
BOLD_SM = ImageFont.truetype("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf", 24)
KICK = ImageFont.truetype("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf", 18)

ARCH = Image.open("/workspace/attachments/2223B290-7E35-42C7-8803-840A8E4BF65F").convert("RGB")
GRAPH = Image.open("/workspace/screenshots/graph-detail.png").convert("RGB")
AGENTS = Image.open("/workspace/screenshots/agents.png").convert("RGB")
TOTAL = 9


def base(index, kicker):
    img = Image.new("RGB", (W, H), PAPER)
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, 16, H), fill=NAVY)
    d.text((80, 48), kicker.upper(), font=KICK, fill=SIGNAL)
    d.rectangle((80, 1028, W - 80, 1036), fill=LINE)
    d.rectangle((80, 1028, 80 + int((W - 160) * (index + 1) / TOTAL), 1036), fill=NAVY)
    d.text((80, 1044), "Lineage Foundry  ·  the solution", font=REG_SM, fill=MUTED)
    label = f"{index + 1}  /  {TOTAL}"
    d.text((W - 80 - d.textlength(label, font=REG_SM), 1044), label, font=REG_SM, fill=MUTED)
    return img, d


def fit(src, box_w, box_h):
    scale = min(box_w / src.width, box_h / src.height)
    nw, nh = int(src.width * scale), int(src.height * scale)
    return src.resize((nw, nh), Image.Resampling.LANCZOS)


def paste_card(img, src, x, y, box_w, box_h):
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((x - 8, y - 8, x + box_w + 8, y + box_h + 8), 14, fill=CARD, outline=LINE, width=2)
    fitted = fit(src, box_w - 16, box_h - 16)
    ox = x + (box_w - fitted.width) // 2
    oy = y + (box_h - fitted.height) // 2
    img.paste(fitted, (ox, oy))


def title():
    img, d = base(0, "Companion briefing")
    d.text((80, 250), "From a gap\nto a fact.", font=BOLD, fill=NAVY, spacing=6)
    d.text((80, 470), "The same estate. This time, how the solution is shaped,\nand what that shape is for after lineage.", font=REG, fill=INK, spacing=8)
    d.rounded_rectangle((80, 640, 720, 730), 12, fill=NAVY)
    d.text((108, 668), "Read it. Defend it. Do not invent it.", font=BOLD_SM, fill=(246, 243, 236))
    img.save(OUT / "s00.png")


def problem():
    img, d = base(1, "The problem, once")
    d.text((80, 120), "Three things the last briefing left standing.", font=BOLD, fill=NAVY)
    cards = [
        ("The path", "We cannot yet name every pipeline from source to target."),
        ("The column", "Google's technical lineage is useful, and column lineage is missing on paths it does not draw."),
        ("The record", "Collibra is where this hospital records lineage. A Google-only link is invisible there."),
    ]
    for i, (h, b) in enumerate(cards):
        y = 300 + i * 210
        d.rounded_rectangle((80, y, 1840, y + 186), 14, fill=CARD, outline=LINE, width=2)
        d.rectangle((80, y, 96, y + 186), fill=NAVY if i < 2 else SIGNAL)
        d.text((130, y + 36), h, font=BOLD_MD, fill=NAVY)
        d.text((130, y + 100), b, font=REG, fill=INK)
    img.save(OUT / "s01.png")


def move():
    img, d = base(2, "The move")
    d.text((80, 110), "Not a new pipeline. A reader with a gate.", font=BOLD, fill=NAVY)
    steps = [
        ("01", "Read", "An adapter takes a manifest, a Fusion export, a Composer workflow, a script, or a Spark job."),
        ("02", "Parse", "Only code that is static. Dynamic SQL stops."),
        ("03", "Gate", "Publish an edge only when it can be defended."),
        ("04", "Hand off", "OpenLineage. Collibra harvests it. Dataplex links are imported, not redrawn."),
    ]
    for i, (n, h, b) in enumerate(steps):
        x = 80 + (i % 2) * 920
        y = 280 + (i // 2) * 320
        d.rounded_rectangle((x, y, x + 880, y + 280), 16, fill=CARD, outline=LINE, width=2)
        d.text((x + 36, y + 32), n, font=KICK, fill=SIGNAL)
        d.text((x + 36, y + 78), h, font=BOLD_MD, fill=NAVY)
        # wrap manually by length
        words, line, lines = b.split(), "", []
        for word in words:
            trial = (line + " " + word).strip()
            if d.textlength(trial, font=REG) < 780:
                line = trial
            else:
                lines.append(line)
                line = word
        if line:
            lines.append(line)
        d.multiline_text((x + 36, y + 150), "\n".join(lines), font=REG, fill=INK, spacing=8)
    img.save(OUT / "s02.png")


def shape():
    img, d = base(3, "The shape")
    d.text((80, 100), "Clarity stays outside.", font=BOLD, fill=NAVY)
    notes = [
        "Adapters read the estate.",
        "The assembler makes one fact.",
        "The gateway is the only door.",
        "The workbench looks. It does not decide.",
    ]
    for i, note in enumerate(notes):
        y = 250 + i * 150
        d.rounded_rectangle((80, y, 760, y + 124), 12, fill=CARD, outline=LINE, width=2)
        d.text((108, y + 42), note, font=BOLD_SM, fill=NAVY)
    paste_card(img, ARCH, 820, 230, 1000, 740)
    img.save(OUT / "s03.png")


def encounter():
    img, d = base(4, "A synthetic encounter")
    d.text((80, 96), "The path is visible. The gap stays visible.", font=BOLD, fill=NAVY)
    paste_card(img, GRAPH, 80, 210, 1760, 700)
    d = ImageDraw.Draw(img)
    d.text((80, 930), "Bucket, load, procedure, mart. The procedure that builds SQL at runtime is quarantined, not drawn as a success.", font=REG_SM, fill=MUTED)
    img.save(OUT / "s04.png")


def agent():
    img, d = base(5, "An agent asks")
    d.text((80, 96), "The answer is the fact. The model does not publish.", font=BOLD, fill=NAVY)
    paste_card(img, AGENTS, 80, 210, 1760, 700)
    d = ImageDraw.Draw(img)
    d.text((80, 930), "No evidence, or an edge the model merely inferred: the gate refuses it. A steward decides the exception.", font=REG_SM, fill=MUTED)
    img.save(OUT / "s05.png")


def foundation():
    img, d = base(6, "After lineage")
    d.text((80, 110), "One fact. Not a second graph.", font=BOLD, fill=NAVY)
    cards = [
        ("Metadata", "A column's meaning sits on the same identity as the column we can already trace."),
        ("Data quality", "A check is a result against that asset. It does not invent a path the parser could not read."),
        ("Observability", "The dashboard watches the factory: gaps, rejections, freshness. It does not keep its own lineage."),
    ]
    for i, (h, b) in enumerate(cards):
        x = 80 + i * 600
        d.rounded_rectangle((x, 320, x + 560, 860), 16, fill=CARD, outline=LINE, width=2)
        d.rectangle((x, 320, x + 560, 336), fill=NAVY if i < 2 else SIGNAL)
        d.text((x + 36, 390), h, font=BOLD_MD, fill=NAVY)
        words, line, lines = b.split(), "", []
        for word in words:
            trial = (line + " " + word).strip()
            if d.textlength(trial, font=REG) < 480:
                line = trial
            else:
                lines.append(line)
                line = word
        if line:
            lines.append(line)
        d.multiline_text((x + 36, 490), "\n".join(lines), font=REG, fill=INK, spacing=10)
    img.save(OUT / "s06.png")


def observe():
    img, d = base(7, "What the dashboard will read")
    d.text((80, 120), "Not built yet. The signals already have a home.", font=BOLD, fill=NAVY)
    rows = [
        ("Parse success", "By parser version, including what was quarantined."),
        ("Age of a gap", "How long a dynamic script has waited without an edge."),
        ("Facts published", "And the proposals still waiting for a steward."),
        ("Edges refused", "Forged writes, and inferences the gate would not accept."),
        ("Freshness", "Whether the fact is still inside its evidence window."),
    ]
    for i, (h, b) in enumerate(rows):
        y = 280 + i * 130
        d.rounded_rectangle((80, y, 1840, y + 112), 12, fill=CARD, outline=LINE, width=2)
        d.text((112, y + 36), h, font=BOLD_SM, fill=NAVY)
        d.text((560, y + 38), b, font=REG, fill=INK)
    img.save(OUT / "s07.png")


def close():
    img, d = base(8, "The aim")
    d.text((80, 260), "Read the pipelines.\nDo not rewrite them.", font=BOLD, fill=NAVY, spacing=8)
    d.text((80, 480), "Publish only what we can defend.\nLeave the unknown in the open.", font=REG, fill=INK, spacing=8)
    d.rounded_rectangle((80, 660, 1280, 780), 12, fill=NAVY)
    d.text((108, 696), "Metadata, quality, and the dashboard stand on that. Not beside it.", font=BOLD_SM, fill=(246, 243, 236))
    img.save(OUT / "s08.png")


if __name__ == "__main__":
    title(); problem(); move(); shape(); encounter(); agent(); foundation(); observe(); close()
    print("frames", len(list(OUT.glob('*.png'))))
