#!/usr/bin/env python3
"""Fetch latest Mali news from verified RSS feeds into site/news.json.

Standard library only — runs anywhere (GitHub Actions, your computer).
Sources were verified live on 2026-12-28. Sources without a working
public feed (L'Essor, ORTM, aBamako, Maliweb, official Facebook pages)
are NOT scraped here; see README.
"""
import html
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

# kind: official = Malian state/official outlet, malian = Malian media
SOURCES = [
    {"name": "رئاسة الحكومة – Primature", "url": "https://primature.ml/feed/", "kind": "official"},
    {"name": "AMAP – وكالة الأنباء المالية", "url": "https://amap.ml/feed/", "kind": "official"},
    {"name": "Malijet", "url": "https://malijet.com/rss", "kind": "malian"},
    {"name": "Journal du Mali", "url": "https://journaldumali.com/feed/", "kind": "malian"},
    {"name": "Studio Tamani", "url": "https://www.studiotamani.org/feed", "kind": "malian"},
    {"name": "Bamada.net", "url": "https://bamada.net/feed", "kind": "malian"},
]

CATEGORY_KEYWORDS = {
    "sport": ["football", "sport", "aigles", "coupe", "championnat", "stade", "cyclisme",
              "basket", "athlétisme", "رياضة", "كرة", "منتخب"],
    "economy": ["économie", "economie", "finance", "budget", "or ", "mine", "minier",
                "commerce", "prix", "banque", "fcfa", "agriculture", "énergie", "energie",
                "اقتصاد", "ذهب", "مالية", "تجارة"],
    "politics": ["gouvernement", "président", "president", "ministre", "armée", "armee",
                 "fama", "sécurité", "securite", "terroriste", "aes", "conseil des ministres",
                 "primature", "défense", "defense", "police", "gendarmerie", "souveraineté",
                 "حكومة", "رئيس", "جيش", "أمن", "وزير"],
}

NS = {"content": "http://purl.org/rss/1.0/modules/content/",
      "dc": "http://purl.org/dc/elements/1.1/",
      "media": "http://search.yahoo.com/mrss/"}


def strip_html(text):
    if not text:
        return ""
    text = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", text, flags=re.S | re.I)
    text = re.sub(r"<[^>]+>", " ", text)
    text = html.unescape(text)
    return re.sub(r"\s+", " ", text).strip()


def guess_category(title, body):
    hay = (title + " " + body[:400]).lower()
    for cat, words in CATEGORY_KEYWORDS.items():
        if any(w in hay for w in words):
            return cat
    return "society"


def parse_date(raw):
    if not raw:
        return None
    try:
        dt = parsedate_to_datetime(raw.strip())
    except Exception:
        try:
            dt = datetime.fromisoformat(raw.strip().replace("Z", "+00:00"))
        except Exception:
            return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def fetch(source):
    import http.client
    data = b""
    for attempt in range(3):
        req = urllib.request.Request(source["url"], headers={
            "User-Agent": "AliJeedo-NewsFetcher/1.0 (+https://snapchat.com/t/rTGkRoa3)"})
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = resp.read()
            break
        except http.client.IncompleteRead as e:
            data = e.partial or b""
            if data.rstrip().endswith(b"</rss>"):
                break
            if attempt == 2 and not data:
                raise
    root = ET.fromstring(data)
    items = []
    for node in root.iter("item"):
        title = strip_html(node.findtext("title", ""))
        link = (node.findtext("link", "") or "").strip()
        if not title or not link:
            continue
        body_html = node.findtext("content:encoded", "", NS) or node.findtext("description", "")
        body = strip_html(body_html)
        # drop trailing boilerplate some feeds append
        body = re.split(r"(Lire la suite|The post .* appeared first on)", body)[0].strip()
        dt = parse_date(node.findtext("pubDate", "") or node.findtext("dc:date", "", NS))
        image = None
        enc = node.find("enclosure")
        if enc is not None and (enc.get("type", "").startswith("image")):
            image = enc.get("url")
        if not image:
            m = re.search(r'<img[^>]+src="([^"]+)"', body_html or "")
            if m:
                image = html.unescape(m.group(1))
        items.append({
            "title": title,
            "url": link,
            "source": source["name"],
            "sourceKind": source["kind"],
            "category": guess_category(title, body),
            "publishedAt": dt.isoformat() if dt else None,
            "snippet": body[:600],
            "body": body[:6000],
            "image": image,
            "lang": "fr",
        })
    return items


def main():
    out_path = Path(__file__).resolve().parent.parent / "site" / "news.json"
    all_items, seen, report = [], set(), []
    for source in SOURCES:
        try:
            items = fetch(source)
            report.append(f"OK   {source['name']}: {len(items)} items")
        except Exception as e:  # keep going; one dead feed must not kill the update
            report.append(f"FAIL {source['name']}: {type(e).__name__} {e}")
            continue
        for it in items:
            key = it["url"].split("?")[0].rstrip("/").lower()
            if key in seen:
                continue
            seen.add(key)
            all_items.append(it)

    all_items.sort(key=lambda x: x["publishedAt"] or "", reverse=True)
    all_items = all_items[:90]

    if not all_items:
        print("\n".join(report))
        print("No items fetched — keeping existing news.json untouched.", file=sys.stderr)
        return 1

    payload = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "items": all_items,
    }
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    print("\n".join(report))
    print(f"Wrote {len(all_items)} items to {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
