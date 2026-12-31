#!/usr/bin/env python3
"""Send automatic OneSignal push notifications for NEW Ali Jeedo stories.

Runs in GitHub Actions right after fetch_news.py. It compares the fresh
site/news.json with the previously committed one (passed as a file path,
or read from git HEAD), finds stories that were not there before, and
sends ONE push per interest group to readers who chose that interest
in the site Settings (OneSignal tags interest_important / _security /
_sport / _press / _all).

Safety rules (owner-approved design, 2026-12-30):
- Only stories published in the last 3 hours are notified (no old news).
- At most 3 pushes per run, newest first; extra stories stay silent.
- A story is notified once only (its URL is remembered in
  site/notified.json, committed back by the workflow).
- If the secret ONESIGNAL_API_KEY is missing, this script does nothing
  and exits 0 — the site and news update keep working exactly as before.
- Any failure here never breaks the news update or the deploy.

The API key lives ONLY in GitHub Actions secrets. It is never written
to the site, this repo, or any log line.
"""
import json
import os
import subprocess
import sys
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

APP_ID = "d3ffb150-c720-4172-b295-d3ecf6836288"
SITE_URL = "https://alijeedo9.github.io/ali-jeedo9/"
ICON_URL = SITE_URL + "assets/icon-192.png"
MAX_PUSHES_PER_RUN = 3
FRESH_HOURS = 3

ROOT = Path(__file__).resolve().parent.parent
NEWS_PATH = ROOT / "site" / "news.json"
STATE_PATH = ROOT / "site" / "notified.json"

# Words that mark a story as security/police/army news (French + Arabic).
SECURITY_WORDS = [
    "police", "gendarmerie", "armée", "armee", "fama", "sécurité", "securite",
    "terroriste", "attaque", "arrestation", "interpell", "opération", "operation",
    "défense", "defense", "ministère de la sécurité", "protection civile",
    "شرطة", "جيش", "أمن", "درك", "اعتقال", "عملية أمنية",
]


def url_key(url):
    return (url or "").split("?")[0].rstrip("/").lower()


def load_json(path, default):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except Exception:
        return default


def previous_urls():
    """URLs that were already in the committed news.json before this run."""
    try:
        out = subprocess.run(
            ["git", "show", "HEAD:site/news.json"],
            capture_output=True, text=True, timeout=30, cwd=ROOT)
        if out.returncode == 0 and out.stdout.strip():
            data = json.loads(out.stdout)
            return {url_key(it.get("url")) for it in data.get("items", [])}
    except Exception:
        pass
    return None  # unknown -> treat nothing as new (stay silent, be safe)


def interests_for(item):
    """Which reader interest tags this story belongs to."""
    tags = ["all"]  # «كل الأخبار» readers get every notified story
    kind = item.get("sourceKind")
    text = ((item.get("title") or "") + " " + (item.get("titleAr") or "")).lower()
    if kind == "official":
        tags.append("important")          # ⭐ الأخبار المهمة = الرسمية
    if kind == "press":
        tags.append("press")              # 📰 الصحف الخاصة
    if item.get("category") == "sport":
        tags.append("sport")              # ⚽ الرياضة
    if any(w in text for w in SECURITY_WORDS):
        tags.append("security")           # 🛡️ الأمن والشرطة
    return tags


def is_fresh(item, now):
    raw = item.get("publishedAt") or ""
    try:
        when = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if when.tzinfo is None:
            when = when.replace(tzinfo=timezone.utc)
    except Exception:
        return False
    return now - timedelta(hours=FRESH_HOURS) <= when <= now + timedelta(minutes=30)


def send_push(api_key, item):
    title = (item.get("titleAr") or item.get("title") or "خبر جديد من مالي").strip()
    if len(title) > 120:
        title = title[:117].rstrip() + "…"
    tags = interests_for(item)
    filters = []
    for i, tag in enumerate(tags):
        if i:
            filters.append({"operator": "OR"})
        filters.append({"field": "tag", "key": "interest_" + tag,
                        "relation": "=", "value": "1"})
    payload = {
        "app_id": APP_ID,
        "filters": filters,
        "headings": {"en": "علي_جدو | Ali_jeedo – أخبار مالي",
                     "ar": "علي_جدو | Ali_jeedo – أخبار مالي"},
        "contents": {"en": title, "ar": title},
        "url": SITE_URL,
        "chrome_web_icon": ICON_URL,
        "firefox_icon": ICON_URL,
        "collapse_id": "ali-jeedo-" + url_key(item.get("url"))[-60:],
    }
    req = urllib.request.Request(
        "https://api.onesignal.com/notifications",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json; charset=utf-8",
                 "Authorization": "Key " + api_key},
        method="POST")
    with urllib.request.urlopen(req, timeout=30) as res:
        body = json.loads(res.read().decode("utf-8", "replace"))
    return body.get("id"), body.get("recipients")


def send_absence_reminders(api_key, now):
    """Gentle win-back pushes (owner 2026-12-31): after 2 days away,
    then a final one after 7 days, then silence (owner confirmed both). Readers carry a
    last_visit unix-timestamp tag refreshed whenever they open the
    platform; the 2-hour window makes each reminder fire once."""
    reminders = [
        (2, "اشتقنا لك 🇲🇱 أخبار مالي الجديدة بانتظارك في منصة علي_جدو"),
        (7, "مرّ أسبوع 🇲🇱 عد إلى منصة علي_جدو لآخر أخبار مالي"),
        (14, "أسبوعان من الغياب 🇲🇱 أخبار مالي كثيرة فاتتك، عد إلى منصة علي_جدو"),
        (30, "مرّ شهر 🇲🇱 منصة علي_جدو بانتظارك لآخر أخبار مالي"),
    ]
    for days, message in reminders:
        upper = int((now - timedelta(days=days)).timestamp())
        lower = upper - 2 * 3600
        payload = {
            "app_id": APP_ID,
            "filters": [
                {"field": "tag", "key": "last_visit", "relation": "<", "value": str(upper)},
                {"operator": "AND"},
                {"field": "tag", "key": "last_visit", "relation": ">", "value": str(lower)},
            ],
            "headings": {"en": "علي_جدو | Ali_jeedo – أخبار مالي",
                         "ar": "علي_جدو | Ali_jeedo – أخبار مالي"},
            "contents": {"en": message, "ar": message},
            "url": SITE_URL,
            "chrome_web_icon": ICON_URL,
            "firefox_icon": ICON_URL,
            "collapse_id": f"ali-jeedo-absence-{days}d",
        }
        req = urllib.request.Request(
            "https://api.onesignal.com/notifications",
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json; charset=utf-8",
                     "Authorization": "Key " + api_key},
            method="POST")
        try:
            with urllib.request.urlopen(req, timeout=30) as res:
                body = json.loads(res.read().decode("utf-8", "replace"))
            print(f"absence {days}d reminder: id={body.get('id')} recipients={body.get('recipients')}")
        except Exception as e:
            print(f"absence {days}d reminder failed (ignored): {e}")


def main():
    api_key = os.environ.get("ONESIGNAL_API_KEY", "").strip()
    if not api_key:
        print("ONESIGNAL_API_KEY secret not set yet — skipping automatic "
              "notifications (site unchanged).")
        return 0

    send_absence_reminders(api_key, datetime.now(timezone.utc))

    news = load_json(NEWS_PATH, {"items": []})
    items = news.get("items", [])
    old_urls = previous_urls()
    if old_urls is None:
        print("Could not read previous news.json from git — staying silent.")
        return 0

    state = load_json(STATE_PATH, {"notified": []})
    already = set(state.get("notified", []))
    now = datetime.now(timezone.utc)

    # A story is eligible until notified, so one whose Arabic title
    # was not ready can go out on a later run once translated
    # (owner saw a French push title 2026-12-31).
    fresh_new = [it for it in items
                 if url_key(it.get("url")) not in already
                 and (it.get("titleAr") or "").strip()
                 and is_fresh(it, now)]
    fresh_new.sort(key=lambda x: x.get("publishedAt") or "", reverse=True)

    if not fresh_new:
        print("No new fresh stories — no notification sent.")
        return 0

    sent = 0
    for item in fresh_new[:MAX_PUSHES_PER_RUN]:
        try:
            nid, recipients = send_push(api_key, item)
            print(f"Push sent ({recipients} recipients): "
                  f"{(item.get('titleAr') or item.get('title') or '')[:70]}")
            already.add(url_key(item.get("url")))
            sent += 1
        except Exception as e:  # never break the update over a push
            print(f"Push failed ({type(e).__name__}); will retry next run.",
                  file=sys.stderr)

    # Remember notified stories (keep the list bounded).
    state["notified"] = sorted(already)[-400:]
    state["updatedAt"] = now.isoformat()
    STATE_PATH.write_text(json.dumps(state, ensure_ascii=False, indent=1),
                          encoding="utf-8")
    print(f"Automatic notifications: {sent} sent, "
          f"{len(fresh_new)} new fresh stories seen.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
