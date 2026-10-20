#!/usr/bin/env python3
"""Leadership briefing frames. Text is drawn, not generated, so it stays sharp."""
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path

OUT = Path("/tmp/briefing-frames")
OUT.mkdir(parents=True, exist_ok=True)
W, H = 1920, 1080
NAVY = (27, 58, 95)
INK = (23, 32, 51)
MUTED = (94, 104, 118)
PAPER = (243, 239, 230)
CARD = (251, 248, 242)
LINE = (221, 214, 200)
SIGNAL = (138, 75, 18)
SIGNAL_BG = (246, 231, 212)

REG = ImageFont.truetype("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf", 32)
REG_SM = ImageFont.truetype("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf", 24)
BOLD = ImageFont.truetype("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf", 64)
BOLD_MD = ImageFont.truetype("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf", 36)
BOLD_SM = ImageFont.truetype("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf", 26)
KICK = ImageFont.truetype("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf", 20)


def wrap(draw, text, font, width):
    lines, cur = [], ""
    for word in text.split():
        trial = (cur + " " + word).strip()
        if draw.textlength(trial, font=font) <= width:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


def base(index, total, kicker):
    img = Image.new("RGB", (W, H), PAPER)
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, 18, H), fill=NAVY)
    d.text((96, 64), kicker.upper(), font=KICK, fill=SIGNAL)
    # progress
    d.rectangle((96, 1020, W - 96, 1028), fill=LINE)
    d.rectangle((96, 1020, 96 + int((W - 192) * (index + 1) / total), 1028), fill=NAVY)
    d.text((96, 1040), "Lineage Foundry  ·  leadership briefing", font=REG_SM, fill=MUTED)
    d.text((W - 96 - d.textlength(f"{index + 1}  /  {total}", font=REG_SM), 1040), f"{index + 1}  /  {total}", font=REG_SM, fill=MUTED)
    return img, d


def title_slide():
    img, d = base(0, 10, "Academic hospital")
    d.text((96, 280), "Where did this\nnumber come from?", font=BOLD, fill=NAVY, spacing=8)
    d.text((96, 500), "Much of the estate has no lineage. What exists is often\nincomplete, or it was written down by hand.", font=REG, fill=INK, spacing=10)
    d.rounded_rectangle((96, 680, 760, 780), 12, fill=NAVY)
    d.text((124, 708), "A three-minute briefing for leadership", font=BOLD_SM, fill=(246, 243, 236))
    img.save(OUT / "s00.png")


def gap_slide():
    img, d = base(1, 10, "The problem")
    d.text((96, 140), "Three states of the estate", font=BOLD, fill=NAVY)
    cards = [
        ("No lineage", "The asset exists. Nothing records\nwhere it came from."),
        ("Incomplete lineage", "A table is named. The column\nthat changed is not."),
        ("Manual lineage", "Someone wrote it down. The next\nscript change makes it wrong."),
    ]
    for i, (h, b) in enumerate(cards):
        x = 96 + i * 580
        d.rounded_rectangle((x, 360, x + 540, 760), 16, fill=CARD, outline=LINE, width=2)
        d.rectangle((x, 360, x + 12, 760), fill=NAVY if i < 2 else SIGNAL)
        d.text((x + 40, 410), f"0{i + 1}", font=KICK, fill=MUTED)
        d.text((x + 40, 470), h, font=BOLD_MD, fill=NAVY)
        d.multiline_text((x + 40, 560), b, font=REG, fill=INK, spacing=8)
    img.save(OUT / "s01.png")


def impact_slide():
    img, d = base(2, 10, "Why a hospital feels it")
    d.text((96, 140), "This is an operational question.", font=BOLD, fill=NAVY)
    items = [
        ("Audit", "Show the source of a reported figure."),
        ("Research review", "Defend the cohort that was extracted."),
        ("Payer conversation", "Explain a charge that changed upstream."),
        ("A leader's question", "Can this number be trusted?"),
    ]
    for i, (h, b) in enumerate(items):
        y = 320 + i * 140
        d.rounded_rectangle((96, y, 1760, y + 116), 12, fill=CARD, outline=LINE, width=2)
        d.text((128, y + 28), h, font=BOLD_SM, fill=NAVY)
        d.text((620, y + 32), b, font=REG, fill=INK)
    img.save(OUT / "s02.png")


def path_slide():
    img, d = base(3, 10, "What we cannot yet name")
    d.text((96, 130), "Source to target is not one path.", font=BOLD, fill=NAVY)
    d.text((96, 230), "Clarity arrives in a bucket overnight. After that, we often cannot say which road was taken.", font=REG, fill=INK)
    nodes = ["Clarity", "Cloud bucket", "Which path?", "BigQuery"]
    xs = [96, 480, 900, 1360]
    for i, (label, x) in enumerate(zip(nodes, xs)):
        fill = SIGNAL_BG if i == 2 else NAVY
        color = SIGNAL if i == 2 else (246, 243, 236)
        d.rounded_rectangle((x, 360, x + 300, 460), 12, fill=fill if i == 2 else NAVY)
        tw = d.textlength(label, font=BOLD_SM)
        d.text((x + (300 - tw) / 2, 392), label, font=BOLD_SM, fill=color if i != 2 else SIGNAL)
        if i < 3:
            d.polygon([(x + 318, 400), (x + 350, 410), (x + 318, 420)], fill=NAVY)
    paths = ["Data Fusion", "BigQuery load", "Composer  ·  Airflow", "Stored procedure", "Dataproc  ·  Spark"]
    for i, name in enumerate(paths):
        x = 96 + (i % 5) * 350
        d.rounded_rectangle((x, 560, x + 320, 650), 12, fill=CARD, outline=LINE, width=2)
        tw = d.textlength(name, font=BOLD_SM)
        d.text((x + (320 - tw) / 2, 588), name, font=BOLD_SM, fill=NAVY)
    d.text((96, 740), "Built over years. Not built to declare where the data went.", font=REG, fill=MUTED)
    img.save(OUT / "s03.png")


def collibra_slide():
    img, d = base(4, 10, "Two gaps that leadership should hold apart")
    d.text((96, 140), "Google's line is not Collibra's line.", font=BOLD, fill=NAVY)
    blocks = [
        ("Google technical lineage", "Worth using. Not complete.\nColumn-level lineage is missing\non paths that matter."),
        ("Collibra is the record", "This institution governs lineage\nin Collibra. A link that lives only\nin Google Cloud is invisible there."),
    ]
    for i, (h, b) in enumerate(blocks):
        x = 96 + i * 880
        d.rounded_rectangle((x, 340, x + 820, 780), 16, fill=CARD, outline=LINE, width=2)
        d.rectangle((x, 340, x + 820, 352), fill=NAVY if i == 0 else SIGNAL)
        d.text((x + 40, 400), h, font=BOLD_MD, fill=NAVY)
        d.multiline_text((x + 40, 500), b, font=REG, fill=INK, spacing=12)
    img.save(OUT / "s04.png")


def bridge_slide():
    img, d = base(5, 10, "The only workable bridge")
    d.text((96, 150), "OpenLineage, then Collibra.", font=BOLD, fill=NAVY)
    d.text((96, 250), "Google can emit an event. Collibra can harvest the same event. The gaps are not automatic.", font=REG, fill=INK)
    steps = [
        ("1", "Google already\ndrew the link", "Import it.\nDo not redraw it."),
        ("2", "Google did not", "A parser must\nproduce the event."),
        ("3", "Collibra harvests", "One record for\nthe institution."),
    ]
    for i, (n, h, b) in enumerate(steps):
        x = 96 + i * 580
        d.rounded_rectangle((x, 400, x + 520, 820), 16, fill=NAVY if i == 1 else CARD, outline=LINE, width=2)
        fg = (246, 243, 236) if i == 1 else NAVY
        body = (230, 224, 214) if i == 1 else INK
        d.text((x + 36, 440), n, font=KICK, fill=fg)
        d.multiline_text((x + 36, 510), h, font=BOLD_MD, fill=fg, spacing=6)
        d.multiline_text((x + 36, 660), b, font=REG, fill=body, spacing=8)
    img.save(OUT / "s05.png")


def parse_slide():
    img, d = base(6, 10, "Parsing has to stay honest")
    d.text((96, 130), "Some code can be read. Some must be stopped.", font=BOLD, fill=NAVY)
    cols = [
        (NAVY, "Can be read", "A plain SQL script.\nA Fusion pipeline with\nsupported plugins.\nA load job."),
        (SIGNAL, "Cannot be read safely", "A stored procedure that\nbuilds SQL as text.\nDynamic SQL.\nSpark that chooses\nits path at runtime."),
        ((138, 40, 40), "Must not do", "Publish an empty success.\nThat hides the gap.\nOr guess.\nThat puts a false line\nin Collibra."),
    ]
    for i, (color, h, b) in enumerate(cols):
        x = 96 + i * 580
        d.rounded_rectangle((x, 300, x + 540, 900), 16, fill=CARD, outline=LINE, width=2)
        d.rectangle((x, 300, x + 540, 312), fill=color)
        d.text((x + 32, 350), h, font=BOLD_MD, fill=NAVY)
        d.multiline_text((x + 32, 450), b, font=REG, fill=INK, spacing=10)
    img.save(OUT / "s06.png")


def studio_slide():
    img, d = base(7, 10, "BigQuery Studio and Gemini")
    d.text((96, 180), "Useful. Not the system of record.", font=BOLD, fill=NAVY)
    rows = [
        ("What they are good for", "Helping an analyst ask a question of the warehouse."),
        ("What they are not", "A substitute for a governed lineage fact."),
        ("What does not follow", "A fluent answer is not evidence, and it does not arrive in Collibra by itself."),
    ]
    for i, (h, b) in enumerate(rows):
        y = 380 + i * 160
        d.rounded_rectangle((96, y, 1760, y + 136), 12, fill=CARD, outline=LINE, width=2)
        d.text((128, y + 28), h, font=BOLD_SM, fill=NAVY)
        for j, line in enumerate(wrap(d, b, REG, 1500)):
            d.text((128, y + 72 + j * 36), line, font=REG, fill=INK)
    img.save(OUT / "s07.png")


def proposal_slide():
    img, d = base(8, 10, "The proposal")
    d.text((96, 130), "Narrow on purpose.", font=BOLD, fill=NAVY)
    items = [
        ("01", "Import", "Take the lineage Google already has. Do not redraw it."),
        ("02", "Parse", "Read what is static: scripts, supported pipelines, load jobs."),
        ("03", "Stop", "Where SQL is dynamic, or Spark decides at runtime, say so."),
        ("04", "Publish", "Only defended edges, as OpenLineage, into Collibra."),
        ("05", "Propose", "A model suggestion waits for a steward. It is not a fact."),
    ]
    for i, (n, h, b) in enumerate(items):
        y = 280 + i * 130
        d.text((96, y + 8), n, font=BOLD_SM, fill=SIGNAL)
        d.text((200, y), h, font=BOLD_MD, fill=NAVY)
        d.text((480, y + 6), b, font=REG, fill=INK)
    img.save(OUT / "s08.png")


def close_slide():
    img, d = base(9, 10, "The aim")
    d.text((96, 300), "Show where the data\ncame from.", font=BOLD, fill=NAVY, spacing=10)
    d.text((96, 520), "And show where we honestly do not yet know.", font=REG, fill=INK)
    d.rounded_rectangle((96, 680, 980, 800), 12, fill=NAVY)
    d.text((124, 716), "Not a finer diagram. A fact the hospital can defend.", font=BOLD_SM, fill=(246, 243, 236))
    img.save(OUT / "s09.png")


if __name__ == "__main__":
    title_slide()
    gap_slide()
    impact_slide()
    path_slide()
    collibra_slide()
    bridge_slide()
    parse_slide()
    studio_slide()
    proposal_slide()
    close_slide()
    print("frames", len(list(OUT.glob("*.png"))))
