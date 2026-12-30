"""Decode bitmap subtitle packets locally, never screen-scrape the video."""
import io
import json
import os
import subprocess
import sys
import av
from PIL import Image, ImageOps

language = {"ger":"deu", "fre":"fra", "nob":"nor", "nno":"nor"}.get(sys.argv[3], sys.argv[3])
if language not in ("eng", "nor", "dan", "swe", "fin", "deu", "fra", "spa"):
    raise ValueError("Missing language pack")
os.environ["OMP_THREAD_LIMIT"] = "1"

def read(rect):
    w, h = rect.width, rect.height
    if not 0 < w * h <= 9000000:
        raise ValueError("Invalid bitmap dimensions")
    # PyAV exposes the index plane. The outer edge usually represents transparency.
    image = Image.frombytes("L", (w, h), bytes(rect.planes[0]))
    edge = image.crop((0, 0, w, 1)).histogram()
    bg = max(range(256), key=edge.__getitem__)
    mask = image.point([0 if i == bg else 255 for i in range(256)])
    bbox = mask.getbbox()
    if not bbox:
        return ""
    mask = mask.crop(bbox)
    if mask.height < 74:
        mask = mask.resize((mask.width * 2, mask.height * 2))
    text = ImageOps.expand(ImageOps.invert(mask), border=14, fill=255)
    buf = io.BytesIO()
    text.save(buf, format="PNG")
    result = subprocess.run(["tesseract", "stdin", "stdout", "-l", language, "--psm", "6"],
                            input=buf.getvalue(), capture_output=True, check=True, timeout=25)
    return "\n".join(line.strip() for line in result.stdout.decode().splitlines() if line.strip())

cues = []
with open(sys.argv[1], "rb") as source, av.open(source) as media:
    stream = next(s for s in media.streams.subtitles if s.index == int(sys.argv[2]))
    if stream.codec_context.name not in ("dvdsub","dvd_subtitle","pgssub","hdmv_pgs_subtitle","dvbsub","dvb_subtitle"):
        raise ValueError("Not a bitmap track")
    offset = (media.start_time or 0) / 1000000
    for packet in media.demux(stream):
        if packet.pts is None:
            continue
        for sub in packet.decode():
            base = float(packet.pts * packet.time_base) - offset
            start = max(0, base + sub.start_display_time / 1000)
            end = base + sub.end_display_time / 1000
            if cues and start > cues[-1]["start"]:
                cues[-1]["end"] = min(start, cues[-1]["end"])
            lines = [read(rect) for rect in sorted(sub, key=lambda r:(r.y,r.x))]
            text = "\n".join(filter(bool,lines))
            if text:
                if not start < end < start + 120:
                    duration = float((packet.duration or 0) * packet.time_base)
                    end = start + (duration if 0 < duration < 120 else 6)
                cues.append(dict(index=len(cues)+1,start=start,end=end,text=text))
                if len(cues)>5000:
                    raise ValueError("Too many cues")
json.dump(cues, sys.stdout, ensure_ascii=False)
