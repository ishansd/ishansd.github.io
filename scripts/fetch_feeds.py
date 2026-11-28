#!/usr/bin/env python3
"""
Fetches NASA hero feeds (APOD, IOTD, Earth Observatory) and all permanent RSS
feeds from config.js, writing a same-origin feeds-cache.json for GitHub Pages.
Uses only Python 3 standard library.
"""

import html
import json
import os
import re
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_FILE = ROOT / "feeds-cache.json"
NATGEO_RSS_FILE = ROOT / "natgeo-pod.xml"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
}

RSS_FEEDS = [
    ("bbc-science", "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml", 5),
    ("bbc-tech", "https://feeds.bbci.co.uk/news/technology/rss.xml", 5),
    ("live-science", "https://www.livescience.com/feeds/all", 5),
    ("ieee-robotics", "https://spectrum.ieee.org/feeds/topic/robotics.rss", 5),
    ("robot-report", "https://www.therobotreport.com/feed/", 5),
    ("smithsonian", "https://www.smithsonianmag.com/rss/latest_articles/", 5),
    ("quanta", "https://api.quantamagazine.org/feed/", 5),
]


def fetch_text(url: str, timeout: int = 15) -> str:
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def strip_tags(raw: str) -> str:
    text = re.sub(r"<[^>]+>", " ", raw or "")
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def extract_img(raw: str) -> str:
    m = re.search(r'<img[^>]+src=["\']([^"\']+)["\']', raw or "", re.I)
    if not m:
        return ""
    return html.unescape(m.group(1)).replace("http://", "https://")


def extract_first_para(raw: str) -> str:
    for m in re.finditer(r"<p[^>]*>(.*?)</p>", raw or "", re.I | re.S):
        txt = strip_tags(m.group(1))
        if len(txt) > 50 and not txt.lower().startswith("the post "):
            return txt
    return strip_tags(raw)


def sanitize_xml(xml_text: str) -> str:
    # NASA's science.nasa.gov RSS occasionally omits spaces before xmlns attributes
    return re.sub(r'"(xmlns(?::[a-zA-Z0-9_-]+)?=)', r'" \1', xml_text)


def parse_rss(xml_text: str, limit: int = 10) -> list[dict]:
    root = ET.fromstring(sanitize_xml(xml_text))
    items = []

    ns = {
        "content": "http://purl.org/rss/1.0/modules/content/",
        "dc": "http://purl.org/dc/elements/1.1/",
        "media": "http://search.yahoo.com/mrss/",
        "atom": "http://www.w3.org/2005/Atom",
    }

    rss_items = root.findall(".//item")
    for el in rss_items[:limit]:
        title = (el.findtext("title") or "Untitled").strip()
        link = (el.findtext("link") or "#").strip()
        pub = (el.findtext("pubDate") or el.findtext("dc:date", namespaces=ns) or "").strip()
        desc = el.findtext("description") or ""
        content = el.findtext("content:encoded", namespaces=ns) or ""

        enc = el.find("enclosure")
        enc_url = enc.attrib.get("url", "") if enc is not None else ""
        media_nodes = el.findall("media:content", ns) + el.findall("media:thumbnail", ns)
        media_url = ""
        if media_nodes:
            def _width(node):
                try:
                    return int(node.attrib.get("width", "0"))
                except ValueError:
                    return 0
            best = max(media_nodes, key=_width)
            media_url = best.attrib.get("url", "")

        img = enc_url or media_url or extract_img(content) or extract_img(desc)
        img = html.unescape(img).replace("http://", "https://") if img else ""
        summary = extract_first_para(content) if content else strip_tags(desc)

        items.append({
            "title": html.unescape(title),
            "link": link,
            "pubDate": pub,
            "image": img,
            "summary": summary,
        })

    return items


def fetch_apod() -> dict | None:
    api_key = os.environ.get("NASA_API_KEY", "DEMO_KEY")
    try:
        raw = fetch_text(f"https://api.nasa.gov/planetary/apod?api_key={api_key}&thumbs=true")
        data = json.loads(raw)
        url = data.get("url", "")
        title = (data.get("title") or "").strip()
        if url and "nasa-logo" not in url.lower() and title.lower() != "nasa science":
            return data
    except Exception:
        pass

    # Primary reliable source: NASA Science WP JSON API for APOD image-articles
    try:
        raw = fetch_text("https://science.nasa.gov/wp-json/wp/v2/image-article?search=APOD&per_page=5")
        posts = json.loads(raw)
        for post in posts:
            title = html.unescape((post.get("title") or {}).get("rendered") or "").strip()
            if not re.match(r"^APOD\b", title, re.I):
                continue
            content = (post.get("content") or {}).get("rendered") or ""
            img = extract_img(content)
            if not img or "nasa-logo" in img.lower():
                continue
            exp = ""
            for m in re.finditer(r"<p[^>]*>(.*?)</p>", content, re.I | re.S):
                t = strip_tags(m.group(1))
                if re.match(r"^Explanation:", t, re.I):
                    exp = re.sub(r"^Explanation:\s*", "", t, flags=re.I)
                    exp = re.sub(r"Tomorrow[’']s picture:.*$", "", exp, flags=re.I).strip()
                    break
            clean_title = re.sub(r"^APOD:\s*\d{4}\s+\w+\s+\d{1,2}\s*[–—-]\s*", "", title).strip()
            return {
                "title": clean_title or title,
                "date": (post.get("date") or "")[:10] or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                "explanation": exp or extract_first_para(content),
                "media_type": "image",
                "url": img,
                "hdurl": img,
                "copyright": "NASA APOD",
            }
    except Exception as e:
        print(f"APOD WP-JSON fallback error: {e}")
    return None


def fetch_astronomy_potd() -> list[dict]:
    raw = fetch_text("https://www.astronomy.com/wp-json/wp/v2/potd?per_page=10&_embed=1")
    posts = json.loads(raw)
    items = []
    for post in posts:
        media = (post.get("_embedded") or {}).get("wp:featuredmedia") or []
        img = media[0].get("source_url", "") if media else ""
        content_html = (post.get("content") or {}).get("rendered") or ""
        excerpt_html = (post.get("excerpt") or {}).get("rendered") or ""
        summary = extract_first_para(content_html) or strip_tags(excerpt_html)
        items.append({
            "title": html.unescape((post.get("title") or {}).get("rendered") or "Picture of the Day"),
            "link": post.get("link") or "https://www.astronomy.com/picture-of-the-day/",
            "pubDate": (post.get("date") or "")[:10],
            "image": img,
            "summary": summary,
        })
    return items


def fetch_bing_daily() -> list[dict]:
    raw = fetch_text("https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=8&mkt=en-US")
    data = json.loads(raw)
    items = []
    for img in data.get("images", []):
        rel_url = img.get("url", "")
        full_url = f"https://www.bing.com{rel_url}" if rel_url.startswith("/") else rel_url
        sd = img.get("startdate", "")
        date_str = f"{sd[:4]}-{sd[4:6]}-{sd[6:8]}" if len(sd) == 8 else sd
        items.append({
            "title": img.get("title") or "Daily Earth Photo",
            "link": img.get("copyrightlink") or "https://www.bing.com/",
            "pubDate": date_str,
            "image": full_url,
            "summary": img.get("copyright") or "",
        })
    return items


def fetch_natgeo_pod() -> list[dict]:
    page_html = fetch_text("https://www.natgeotv.com/ca/photo-of-the-day", timeout=20)
    pattern = re.compile(
        r'<a\s+class="image"\s+href="([^"]+)"[^>]*>\s*<img\s+src="([^"]+)"[^>]*>.*?<span\s+class="title">(.*?)</span>\s*<span\s+class="description">(.*?)</span>\s*<span\s+class="duration">(.*?)</span>',
        re.I | re.S,
    )
    items = []
    seen = set()
    for m in pattern.finditer(page_html):
        href, img_url, date_raw, desc_raw, credit_raw = m.groups()
        img_url = html.unescape(img_url).strip().replace("http://", "https://")
        if img_url in seen:
            continue
        seen.add(img_url)
        link = f"https://www.natgeotv.com{href}" if href.startswith("/") else href
        date_str = strip_tags(date_raw)
        desc_str = strip_tags(desc_raw)
        credit_str = strip_tags(credit_raw)
        items.append({
            "title": desc_str or f"NatGeo Photo of the Day — {date_str}",
            "link": link,
            "pubDate": date_str,
            "image": img_url,
            "summary": f"{desc_str} ({credit_str})" if credit_str else desc_str,
            "credit": credit_str or "National Geographic",
        })
    return items


def write_natgeo_rss(items: list[dict]) -> None:
    def _x(s: str) -> str:
        return html.escape(s or "", quote=True)

    rss_items = []
    for it in items:
        rss_items.append(
            f"""    <item>
      <title>{_x(it['title'])}</title>
      <link>{_x(it['link'])}</link>
      <guid isPermaLink="false">{_x(it['image'])}</guid>
      <pubDate>{_x(it['pubDate'])}</pubDate>
      <description>{_x(it['summary'])}</description>
      <enclosure url="{_x(it['image'])}" type="image/jpeg" />
    </item>"""
        )

    xml_out = f"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>National Geographic Photo of the Day</title>
    <link>https://www.natgeotv.com/ca/photo-of-the-day</link>
    <description>Auto-generated RSS feed from NatGeo TV Canada Photo of the Day.</description>
    <lastBuildDate>{datetime.now(timezone.utc).strftime("%a, %d %b %Y %H:%M:%S +0000")}</lastBuildDate>
{chr(10).join(rss_items)}
  </channel>
</rss>
"""
    NATGEO_RSS_FILE.write_text(xml_out, encoding="utf-8")


def main() -> None:
    payload = {
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "hero": {
            "apod": fetch_apod(),
            "iotd": [],
            "earth": [],
            "astronomy": [],
        },
        "wildlife": {
            "guardian": [],
            "mongabay": [],
            "bing": [],
            "natgeo": [],
        },
        "feeds": {},
    }

    for key, url in [
        ("iotd", "https://www.nasa.gov/feeds/iotd-feed/"),
        ("earth", "https://earthobservatory.nasa.gov/feeds/image-of-the-day.rss"),
    ]:
        try:
            payload["hero"][key] = parse_rss(fetch_text(url), limit=10)
            print(f"Hero {key}: {len(payload['hero'][key])} items")
        except Exception as e:
            print(f"Hero {key} failed: {e}")

    try:
        payload["hero"]["astronomy"] = fetch_astronomy_potd()
        print(f"Hero astronomy: {len(payload['hero']['astronomy'])} items")
    except Exception as e:
        print(f"Hero astronomy failed: {e}")

    for key, url in [
        ("guardian", "https://www.theguardian.com/environment/wildlife/rss"),
        ("mongabay", "https://news.mongabay.com/feed/"),
    ]:
        try:
            payload["wildlife"][key] = parse_rss(fetch_text(url), limit=10)
            print(f"Wildlife {key}: {len(payload['wildlife'][key])} items")
        except Exception as e:
            print(f"Wildlife {key} failed: {e}")

    try:
        payload["wildlife"]["bing"] = fetch_bing_daily()
        print(f"Wildlife bing: {len(payload['wildlife']['bing'])} items")
    except Exception as e:
        print(f"Wildlife bing failed: {e}")

    try:
        natgeo_items = fetch_natgeo_pod()
        payload["wildlife"]["natgeo"] = natgeo_items
        if natgeo_items:
            write_natgeo_rss(natgeo_items)
        print(f"Wildlife natgeo: {len(natgeo_items)} items")
    except Exception as e:
        print(f"Wildlife natgeo failed: {e}")

    for feed_id, url, limit in RSS_FEEDS:
        try:
            payload["feeds"][url] = parse_rss(fetch_text(url), limit=limit)
            print(f"Feed {feed_id}: {len(payload['feeds'][url])} items")
        except Exception as e:
            print(f"Feed {feed_id} failed: {e}")

    OUT_FILE.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Wrote {OUT_FILE}")


if __name__ == "__main__":
    main()
