#!/usr/bin/env python3
"""Build the SpecForge demo video from screenshots + gTTS narration.

Each scene becomes one MP4 (image with a slow zoom + burned-in caption + narration),
then the scenes are concatenated. Everything is deterministic and re-runnable.
"""
import json
import os
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from gtts import gTTS

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
AUDIO = ROOT / "audio"
OUT = ROOT / "out"
for d in (SRC, AUDIO, OUT):
    d.mkdir(exist_ok=True)

W, H = 1920, 1080
FPS = 30
FONT_BOLD = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
FONT_REG = "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"
BROWSER = Path("/workspace/browser")

SHOTS = {
    "issue": BROWSER / "vid-01-issue-top-2026-12-14-202251.png",
    "score": BROWSER / "vid-02-score-blocking-2026-12-14-202310.png",
    "criteria": BROWSER / "vid-04-zoom80-2026-12-14-202331.png",
    "modal": BROWSER / "vid-05-modal-2026-12-14-202341.png",
    "written": BROWSER / "vid-06-written-2026-12-14-202405.png",
}

SCENES = [
    dict(
        key="title",
        card=dict(
            kind="title",
            title="SpecForge for Jira & Rovo",
            subtitle="Verify the requirement. Then write the spec back.",
            footer="Codegeist 2026 · Apps for Software Teams · Best Agents (Rovo)",
        ),
        narration=(
            "SpecForge for Jira and Rovo. It verifies whether a requirement is ready to build, "
            "and then writes the approved spec back into the issue."
        ),
        caption="SpecForge for Jira & Rovo",
    ),
    dict(
        key="problem",
        shot="issue",
        narration=(
            "This is a familiar ticket. One paragraph of context, two acceptance criteria, and a "
            "dependency that is still in progress. Both criteria sound reasonable, and neither can "
            "be built: complete checkout means what, and shown appropriately means what? A person "
            "will guess. A coding agent will guess faster."
        ),
        caption="Two acceptance criteria nobody can build",
    ),
    dict(
        key="score",
        shot="score",
        narration=(
            "SpecForge reads the issue and the context around it: the parent, the comments, the "
            "linked work items and linked documents. Sixty-four out of one hundred. Needs work, "
            "two blocking gaps. The score comes from fourteen deterministic rules with no model "
            "call, so the same issue always produces the same number, and the same evidence."
        ),
        caption="64/100 · two blocking gaps, quoted evidence",
    ),
    dict(
        key="findings",
        shot="score",
        narration=(
            "The first gap: two of two criteria describe an intention, not an observable outcome, "
            "and it quotes them back. The second: the cart service change this issue depends on is "
            "still in progress. A perfect spec on top of a moving contract is not ready."
        ),
        caption="Blocking: testable criteria, and an open dependency",
    ),
    dict(
        key="criteria",
        shot="criteria",
        narration=(
            "It also proposes what is missing, and marks every generated criterion as proposed: a "
            "malformed request returns four hundred, a caller without permission gets four oh "
            "three, a repeated request with the same idempotency key creates one record, and a "
            "failed dependency returns five oh three within two seconds. The open questions stay "
            "with the author."
        ),
        caption="6 criteria · 4 proposed · open questions kept for the author",
    ),
    dict(
        key="modal",
        shot="modal",
        narration=(
            "Nothing is written until a person confirms. The dialog states every change before the "
            "button is enabled: which section is replaced, how many sub-tasks are created, which "
            "label is added, and that a comment will be posted. The action itself refuses to write "
            "without that confirmation, so the guard does not live in a prompt."
        ),
        caption="Nothing is written without an explicit confirmation",
    ),
    dict(
        key="written",
        shot="written",
        narration=(
            "After confirming, only the acceptance criteria section is rewritten: the rest of the "
            "description is preserved. Four sub-tasks are created, the label is added, and a "
            "comment records the score and a fingerprint of the run. Re-running the checks gives "
            "seventy-six, and the open dependency is the only gap left."
        ),
        caption="Written in place: criteria, 4 sub-tasks, label, audit comment",
    ),
    dict(
        key="close",
        card=dict(
            kind="close",
            title="Verify first. Write second.",
            subtitle="Deterministic checks · permissioned writes · Runs on Atlassian",
            footer="github.com/kdkrkwhr/specforge-for-jira-rovo",
        ),
        narration=(
            "SpecForge is open source, installs from the link in the submission, and runs entirely "
            "on Atlassian infrastructure. Verify first. Write second."
        ),
        caption="SpecForge — verify requirements, then write the spec back",
    ),
]


def font(size, bold=False):
    return ImageFont.truetype(FONT_BOLD if bold else FONT_REG, size)


def make_card(spec, path):
    img = Image.new("RGB", (W, H), (13, 20, 33))
    d = ImageDraw.Draw(img)
    # accent bar
    d.rectangle([0, 0, W, 10], fill=(38, 132, 255))
    d.text((120, 300), spec["title"], font=font(84, True), fill=(255, 255, 255))
    d.text((120, 430), spec["subtitle"], font=font(40), fill=(190, 205, 225))
    d.line([(120, 520), (620, 520)], fill=(38, 132, 255), width=4)
    d.text((120, 560), spec["footer"], font=font(32), fill=(140, 160, 190))
    if spec["kind"] == "close":
        d.text(
            (120, 900),
            "SpecForge · Jira & Rovo",
            font=font(28),
            fill=(110, 130, 160),
        )
    img.save(path)


def fit(path, out_path, cap):
    """Scale a screenshot into the frame and add a caption strip."""
    im = Image.open(path).convert("RGB")
    scale = min(W / im.width, (H - 96) / im.height)
    im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS)
    frame = Image.new("RGB", (W, H), (18, 22, 28))
    frame.paste(im, ((W - im.width) // 2, 0))
    d = ImageDraw.Draw(frame)
    d.rectangle([0, H - 130, W, H - 46], fill=(13, 20, 33))
    tw = d.textlength(cap, font=font(32, True))
    d.text(((W - tw) / 2, H - 112), cap, font=font(32, True), fill=(235, 242, 255))
    frame.save(out_path)


def run(cmd):
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        sys.stderr.write(res.stderr[-4000:])
        raise SystemExit(f"failed: {' '.join(cmd[:6])} ...")


def duration(path):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(path)],
        capture_output=True,
        text=True,
    ).stdout
    return float(json.loads(out)["format"]["duration"])


def main():
    pieces = []
    total = 0.0
    for i, scene in enumerate(SCENES, start=1):
        key = scene["key"]
        base = SRC / f"{key}.png"
        if "card" in scene:
            make_card(scene["card"], base)
        else:
            fit(SHOTS[scene["shot"]], base, scene["caption"])

        mp3 = AUDIO / f"{key}.mp3"
        if not mp3.exists():
            gTTS(scene["narration"], lang="en", tld="co.uk").save(str(mp3))
        dur = duration(mp3) + 0.9

        clip = OUT / f"{i:02d}-{key}.mp4"
        zoom = "z='min(zoom+0.0002,1.02)'"
        run(
            [
                "ffmpeg", "-y", "-loop", "1", "-i", str(base), "-i", str(mp3),
                "-filter_complex",
                f"[0:v]scale={W*2}:-2,zoompan={zoom}:d={int(dur*FPS)}:s={W}x{H}:fps={FPS},"
                f"format=yuv420p[v];[1:a]adelay=300|300,apad[a]",
                "-map", "[v]", "-map", "[a]", "-t", f"{dur:.2f}",
                "-c:v", "libx264", "-preset", "medium", "-crf", "20",
                "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2",
                "-r", str(FPS), str(clip),
            ]
        )
        pieces.append(clip)
        total += dur
        print(f"{key}: {dur:.1f}s")

    listing = OUT / "concat.txt"
    listing.write_text("".join(f"file '{p.name}'\n" for p in pieces))
    run(
        [
            "ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(listing),
            "-c", "copy", str(ROOT / "specforge-demo.mp4"),
        ]
    )
    print(f"total {total:.1f}s -> {ROOT / 'specforge-demo.mp4'}")


if __name__ == "__main__":
    main()
