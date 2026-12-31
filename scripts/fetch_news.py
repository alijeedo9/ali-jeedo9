#!/usr/bin/env python3
"""Fetch latest Mali news from verified RSS feeds into site/news.json.

Standard library only — runs anywhere (GitHub Actions, your computer).
Sources were verified live on 2026-12-28. Sources without a working
public feed (L'Essor, ORTM, aBamako, Maliweb, official Facebook pages)
are NOT scraped here; see README.
"""
import html
import json
import os
import re
import sys
import time
import urllib.parse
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

# Private Malian newspapers (owner request 2026-12-30). NOT official:
# their items go to a "pressItems" list for the site section
# («📰 صحف مالية») AND into the main "items" list, so they appear on
# the home page mixed in by date — always with kind "press", which the
# site badges «صحيفة خاصة – ليست رسمية» on the card and in the reader.
# They are never counted or labelled as official.
# Feeds verified live 2026-12-30. Note: the domain printed on
# L'Indépendant's cover (lindependant-mali.net) now redirects to an
# unrelated site, so the paper's current site lindependant.ml is used.
PRESS_SOURCES = [
    {"name": "L'Indépendant", "url": "https://lindependant.ml/flux/articles.rss", "kind": "press"},
    {"name": "Nouvel Horizon", "url": "https://nouvelhorizonmalinews.com/feed/", "kind": "press"},
    {"name": "Le Soir de Bamako", "url": "https://lesoirdebamako.com/feed/", "kind": "press"},
]
PRESS_PER_SOURCE = 12

# AES allies + Africa (owner request 2026-12-30). Burkina Faso and Niger
# ONLY from official state sources (presidency, government information
# service, state news agencies) — never private or foreign media.
# Africa in general: only the African Union's own official statements
# (au.int), so nothing hostile to Mali/AES from foreign sources can enter.
# These items live in their own tab («🤝 التحالف وأفريقيا»), brief, and are
# NOT mixed into the Mali home feed. Feeds verified live 2026-12-30.
AES_SOURCES = [
    {"name": "رئاسة بوركينا فاسو – Présidence du Faso", "url": "https://www.presidencedufaso.bf/feed/", "kind": "aes", "country": "burkina"},
    {"name": "حكومة بوركينا فاسو – SIG", "url": "https://gouvernement.gov.bf/feed/", "kind": "aes", "country": "burkina"},
    {"name": "وكالة أنباء بوركينا فاسو – AIB", "url": "https://aib.bf/feed/", "kind": "aes", "country": "burkina"},
    {"name": "وكالة الأنباء النيجرية – ANP", "url": "https://anp.ne/feed/", "kind": "aes", "country": "niger"},
]
AES_PER_SOURCE = 8
AFRICA_SOURCES = [
    {"name": "الاتحاد الأفريقي – African Union", "url": "https://au.int/fr/rss.xml", "kind": "africa", "country": "africa"},
]
AFRICA_PER_SOURCE = 10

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

# Free translation endpoint (no key). News is mostly French; the site's
# audience reads Arabic, so title+body are translated at fetch time and
# stored in news.json as titleAr/bodyAr. Failures never break the fetch:
# the item simply keeps empty Arabic fields and the site offers a
# client-side «ترجم إلى العربية» button for it.
TRANSLATE_URL = "https://translate.googleapis.com/translate_a/single"
TRANSLATE_CHUNK = 1200       # chars per request, split on sentence bounds
TRANSLATE_PAUSE = 0.35       # seconds between requests (be polite)
TRANSLATE_MAX_FAILURES = 3   # consecutive failures -> stop for this run


def _is_mostly_arabic(text):
    letters = [c for c in text if c.isalpha()]
    if not letters:
        return True
    arabic = sum(1 for c in letters if "\u0600" <= c <= "\u06ff")
    return arabic / len(letters) > 0.4


def _chunk_text(text, limit=TRANSLATE_CHUNK):
    sentences = re.split(r"(?<=[.!?…])\s+", text.strip())
    chunks, current = [], ""
    for sentence in sentences:
        while len(sentence) > limit:  # very long sentence: split on spaces
            cut = sentence.rfind(" ", 0, limit)
            if cut <= 0:
                cut = limit
            head, sentence = sentence[:cut].strip(), sentence[cut:].strip()
            if current:
                chunks.append(current)
                current = ""
            if head:
                chunks.append(head)
        if not sentence:
            continue
        if current and len(current) + 1 + len(sentence) > limit:
            chunks.append(current)
            current = sentence
        else:
            current = f"{current} {sentence}".strip()
    if current:
        chunks.append(current)
    return chunks


class Translator:
    """French -> Arabic with pacing, one retry, and a circuit breaker."""

    def __init__(self):
        self.enabled = os.environ.get("ALIJEEDO_NO_TRANSLATE") != "1"
        self.consecutive_failures = 0
        self.requests = 0

    def _translate_chunk(self, chunk):
        query = urllib.parse.urlencode(
            {"client": "gtx", "sl": "fr", "tl": "ar", "dt": "t", "q": chunk})
        req = urllib.request.Request(
            f"{TRANSLATE_URL}?{query}",
            headers={"User-Agent": "Mozilla/5.0 (compatible; AliJeedo-NewsFetcher/1.0)"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        # [[["translated","original",...], ...], ...]
        return "".join(seg[0] for seg in data[0] if seg and seg[0])

    def translate(self, text):
        """Return Arabic text, the original if already Arabic, or '' on failure."""
        text = (text or "").strip()
        if not text:
            return ""
        if _is_mostly_arabic(text):
            return text
        if not self.enabled:
            return ""
        parts = []
        for chunk in _chunk_text(text):
            translated = None
            for attempt in range(4):
                try:
                    translated = self._translate_chunk(chunk)
                    self.requests += 1
                    self.consecutive_failures = 0
                    break
                except Exception:
                    self.requests += 1
                    self.consecutive_failures += 1
                    if self.consecutive_failures >= TRANSLATE_MAX_FAILURES:
                        self.enabled = False
                        return ""
                    time.sleep(8 * (attempt + 1))  # back off, then retry
            if not translated:
                return ""
            parts.append(translated.strip())
            time.sleep(TRANSLATE_PAUSE)
        return " ".join(parts).strip()


def _url_key(url):
    return (url or "").split("?")[0].rstrip("/").lower()


def load_previous_translations(out_path):
    """Reuse titleAr/bodyAr from the previous news.json, keyed by URL.

    Only reused when the French title/body is unchanged, so the hourly
    run translates just the new items instead of everything again.
    """
    try:
        previous = json.loads(out_path.read_text(encoding="utf-8"))
    except Exception:
        return {}
    reuse = {}
    for it in (previous.get("items", []) + previous.get("pressItems", [])
               + previous.get("aesItems", [])):
        if it.get("titleAr") or it.get("bodyAr"):
            reuse[_url_key(it.get("url"))] = it
    return reuse


def add_translations(items, reuse, translator):
    # Titles first for EVERY item (owner report 2026-12-30: AES/Africa
    # titles waited behind long Mali bodies). A reader sees Arabic
    # headlines immediately; bodies follow in the same run.
    translated = reused = missing = 0
    for it in items:
        old = reuse.get(_url_key(it["url"]), {})
        if old.get("titleAr") and old.get("title") == it["title"]:
            it["titleAr"] = old["titleAr"]
            reused += 1
        else:
            it["titleAr"] = translator.translate(it["title"])
            translated += bool(it["titleAr"])
    for it in items:
        old = reuse.get(_url_key(it["url"]), {})
        if old.get("bodyAr") and old.get("body") == it["body"]:
            it["bodyAr"] = old["bodyAr"]
        elif it["body"]:
            it["bodyAr"] = translator.translate(it["body"])
        else:
            it["bodyAr"] = ""
        if not it["titleAr"]:
            missing += 1
    return translated, reused, missing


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
            "country": source.get("country", "mali"),
            "category": guess_category(title, body),
            "publishedAt": dt.isoformat() if dt else None,
            "snippet": body[:600],
            "body": body[:6000],
            "image": image,
            "lang": "fr",
        })
    return items


def fetch_page_image(url):
    """Some feeds (AIB, press) send no image; take og:image or the first
    article photo from the story page itself (owner rule 2026-12-31:
    the story photo is always added)."""
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=20) as resp:
            page = resp.read(600000).decode("utf-8", "ignore")
    except Exception:
        return None
    # Dated article uploads first: og:image is sometimes a generic map.
    for m in re.finditer(r'https?://[^"\' ]+wp-content/uploads/20\d\d/\d\d/[^"\' ]+\.(?:jpg|jpeg|png)', page):
        u = m.group(0)
        if "logo" not in u.lower() and "cropped" not in u.lower() and "-150x" not in u and "carte" not in u.lower():
            return u
    for pat in (r'property="og:image"[^>]+content="([^"]+)"',
                r'content="([^"]+)"[^>]+property="og:image"',
                r'name="twitter:image"[^>]+content="([^"]+)"'):
        m = re.search(pat, page)
        if m:
            return html.unescape(m.group(1))
    return None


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

    # Private press: fetched separately, capped per paper, kind="press".
    press_items, press_seen = [], set()
    for source in PRESS_SOURCES:
        try:
            items = fetch(source)
            report.append(f"OK   [press] {source['name']}: {len(items)} items")
        except Exception as e:  # a dead press feed must not kill the update
            report.append(f"FAIL [press] {source['name']}: {type(e).__name__} {e}")
            continue
        items.sort(key=lambda x: x["publishedAt"] or "", reverse=True)
        for it in items[:PRESS_PER_SOURCE]:
            key = it["url"].split("?")[0].rstrip("/").lower()
            if key in press_seen or key in seen:
                continue
            press_seen.add(key)
            press_items.append(it)
    press_items.sort(key=lambda x: x["publishedAt"] or "", reverse=True)

    # AES allies + Africa: own tab only, brief, official sources only.
    aes_items, aes_seen = [], set()
    for source in AES_SOURCES + AFRICA_SOURCES:
        cap = AES_PER_SOURCE if source["kind"] == "aes" else AFRICA_PER_SOURCE
        try:
            items = fetch(source)
            report.append(f"OK   [{source['kind']}] {source['name']}: {len(items)} items")
        except Exception as e:  # a dead feed must not kill the update
            report.append(f"FAIL [{source['kind']}] {source['name']}: {type(e).__name__} {e}")
            continue
        items.sort(key=lambda x: x["publishedAt"] or "", reverse=True)
        for it in items[:cap]:
            key = it["url"].split("?")[0].rstrip("/").lower()
            if key in aes_seen or key in seen or key in press_seen:
                continue
            aes_seen.add(key)
            aes_items.append(it)
    aes_items.sort(key=lambda x: x["publishedAt"] or "", reverse=True)

    if not all_items:
        print("\n".join(report))
        print("No items fetched — keeping existing news.json untouched.", file=sys.stderr)
        return 1

    # Home feed: press mixed in chronologically (badged in the UI via
    # sourceKind="press"); the 90-item cap above applies to non-press
    # items only, so press never pushes official/Malian news out.
    home_items = sorted(all_items + press_items,
                        key=lambda x: x["publishedAt"] or "", reverse=True)

    # Fill missing story photos from the article pages (capped).
    filled = 0
    for it in home_items + aes_items:
        if filled >= 150:
            break
        if not it.get("image"):
            img = fetch_page_image(it["url"])
            if img:
                it["image"] = img
                filled += 1
    report.append(f"images filled from article pages: {filled}")

    reuse = load_previous_translations(out_path)
    translator = Translator()
    translated, reused, missing = add_translations(home_items + aes_items, reuse, translator)
    report.append(
        f"AR   titles translated now: {translated}, reused: {reused}, "
        f"without Arabic title: {missing} (requests: {translator.requests})")

    payload = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "items": home_items,
        "pressItems": press_items,
        "aesItems": aes_items,
    }
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    print("\n".join(report))
    print(f"Wrote {len(home_items)} home items (incl. {len(press_items)} badged press) "
          f"+ {len(press_items)} press-tab + {len(aes_items)} AES/Africa items to {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
