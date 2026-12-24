"""
Polite poller for the live sources.

- robots.txt is checked (and cached for a day) before every fetch; disallowed sources are skipped, and while a
  robots.txt cannot be read the source is skipped and the robots.txt retried after 10 minutes
- conditional requests (ETag / Last-Modified) so unchanged feeds cost the publisher almost nothing
- each source has a minimum interval; failures back off exponentially (up to 6 hours)
- publishers are fetched in parallel, each one's feeds one after another; results are stored by one thread
- stores headline, link and time only, deduplicated by URL; old items are pruned
"""
import calendar
import concurrent.futures
import datetime
import email.utils
import html
import logging
import os
import re
import threading
import time
import urllib.parse
import urllib.robotparser
from typing import Callable

import feedparser
import requests

from ..database import SessionLocal, ensure_schema
from .. import models
from . import names
from .sources import BY_KEY, ON_DEMAND_KINDS, SOURCES, Source
from .tagger import Tagger

logger = logging.getLogger("raven.live")
USER_AGENT = "Raven/1.2 (+https://github.com/kart747/Raven; open-data research; respects robots.txt)"
TIMEOUT = 25
RETENTION_DAYS = int(os.getenv("LIVE_RETENTION_DAYS", "60"))
_robots: dict[str, tuple[float, urllib.robotparser.RobotFileParser | None]] = {}
_TRACKING = re.compile(r"^(utm_|at_|fbclid|gclid|ref$|cmp$|from$)")   # at_*: BBC feed tracking


def now() -> datetime.datetime:
    return datetime.datetime.now(datetime.UTC).replace(tzinfo=None)


def clean_url(url: str) -> str:
    """Drop tracking parameters and fragments so the same article is stored once."""
    parts = urllib.parse.urlsplit(url.strip())
    query = [(k, v) for k, v in urllib.parse.parse_qsl(parts.query, keep_blank_values=True) if not _TRACKING.match(k.lower())]
    return urllib.parse.urlunsplit((parts.scheme, parts.netloc.lower(), parts.path, urllib.parse.urlencode(query), ""))


ROBOTS_TTL = 86400            # a robots.txt we read is trusted for a day
ROBOTS_RETRY = 600            # one we could not read is tried again after 10 minutes


def robots_status(url: str, agent: str) -> str:
    """'allowed', 'robots-disallowed', or 'robots-unreachable' (robots.txt could not be read: skip, and retry soon)."""
    host = urllib.parse.urlsplit(url)
    origin = f"{host.scheme}://{host.netloc}"
    cached = _robots.get(origin)
    if not cached or time.time() - cached[0] > (ROBOTS_TTL if cached[1] else ROBOTS_RETRY):
        parser = urllib.robotparser.RobotFileParser()
        try:
            r = requests.get(f"{origin}/robots.txt", headers={"User-Agent": agent}, timeout=TIMEOUT)
            if r.status_code >= 500:
                parser = None          # unknown: be cautious, skip this round
            else:
                parser.parse(r.text.splitlines() if r.status_code == 200 else [])
        except requests.RequestException:
            parser = None
        _robots[origin] = cached = (time.time(), parser)
    parser = cached[1]
    if parser is None:
        return "robots-unreachable"
    return "allowed" if parser.can_fetch(agent, url) else "robots-disallowed"


IST = datetime.timezone(datetime.timedelta(hours=5, minutes=30))


_DATE_ONLY = re.compile(r"^(\d{1,2})\s+([A-Za-z]{3})[a-z]*,?\s+(\d{4})(?:\s+[+-]\d{4})?$")


def _when(entry) -> tuple[datetime.datetime | None, bool]:
    """(publication time in UTC, date_only). Feeds that omit the timezone (e.g. RBI) are Indian sources: read as
    IST. Feeds that give only a date (e.g. SEBI: "01 Oct, 2026 +0530") return midnight IST of that date."""
    for field in ("published_parsed", "updated_parsed"):
        value = entry.get(field)
        if value:
            return datetime.datetime.fromtimestamp(calendar.timegm(value), datetime.UTC).replace(tzinfo=None), False
    for field in ("published", "updated"):
        raw = (entry.get(field) or "").strip()
        if not raw:
            continue
        day = _DATE_ONLY.match(raw)
        if day:
            try:
                date = datetime.datetime.strptime(" ".join(day.groups()), "%d %b %Y")
            except ValueError:
                continue
            return date.replace(tzinfo=IST).astimezone(datetime.UTC).replace(tzinfo=None), True
        try:
            dt = email.utils.parsedate_to_datetime(raw)
        except (TypeError, ValueError):
            continue
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=IST)
        return dt.astimezone(datetime.UTC).replace(tzinfo=None), False
    return None, False


# A PAN (Indian tax ID) is personal data; some government feeds print it in titles. Never store it.
_PAN = re.compile(r"\s*\(?\s*(?:PAN\s*(?:No\.?)?\s*[:\-]?\s*)?\b[A-Z]{5}[0-9]{4}[A-Z]\b\s*\)?")


def clean_title(title: str) -> str:
    return re.sub(r"\s{2,}", " ", _PAN.sub(" ", title)).strip()


# The publisher's own labels for opinion: the section in the link, or a label in the headline. Nothing is inferred
# from what the headline says.
_OPINION_SECTIONS = {"opinion", "opinions", "editorial", "editorials", "op-ed", "oped", "column", "columns",
                     "columnist", "columnists", "blog", "blogs", "commentary", "views"}
_OPINION_LABEL = re.compile(r"^\s*(opinion|editorial|op-ed|column|comment|view)\s*[:|\u2013\u2014-]\s|\|\s*opinion\s*$", re.I)


def genre(s: Source, url: str, title: str) -> str | None:
    """None for reporting, "opinion" or "party" (see models.LiveItem.genre)."""
    if s.genre:
        return s.genre
    parts = urllib.parse.urlsplit(url)
    if parts.netloc.startswith("blogs.") or _OPINION_SECTIONS.intersection(parts.path.lower().split("/")) \
            or _OPINION_LABEL.search(title):
        return "opinion"
    return None


def parse_rss(content: bytes) -> list[dict]:
    items = []
    for e in feedparser.parse(content).entries:
        title = clean_title(html.unescape(re.sub(r"<[^>]+>", "", (e.get("title") or ""))))
        link = (e.get("link") or "").strip()
        if title and link.startswith("http"):
            published, date_only = _when(e)
            items.append({"title": title[:500], "url": clean_url(link), "published_at": published, "date_only": date_only})
    return items


def parse_gdelt(payload: dict) -> list[dict]:
    items = []
    for a in payload.get("articles", []):
        try:
            seen = datetime.datetime.strptime(a["seendate"], "%Y%m%dT%H%M%SZ")
        except (KeyError, ValueError):
            seen = None
        if a.get("title") and a.get("url", "").startswith("http"):
            items.append({"title": clean_title(a["title"])[:500], "url": clean_url(a["url"]), "published_at": seen})
    return items


def _due(row: models.LiveSource, source: Source) -> bool:
    if row.last_fetch_at is None:
        return True
    backoff = min(source.min_interval_minutes * (2 ** row.consecutive_failures), 360)
    return now() - row.last_fetch_at >= datetime.timedelta(minutes=backoff)


GDELT_URL = "https://api.gdeltproject.org/api/v2/doc/doc"
# GDELT asks for at most one request every 5 seconds, from all of Raven together. In practice it can refuse requests
# for minutes after one is answered, and refused requests seem to extend that, so after a refusal Raven waits 15
# minutes, doubling with each refusal in a row (up to 2 hours), and starts again from 15 after an answer.
GDELT_GAP_SECONDS = float(os.getenv("GDELT_GAP_SECONDS", "6"))
GDELT_PAUSE_SECONDS = 15 * 60
GDELT_MAX_PAUSE_SECONDS = 2 * 3600
_gdelt_lock = threading.Lock()
_gdelt_last = 0.0
_gdelt_paused_until = 0.0
_gdelt_refusals = 0


def gdelt_slot(wait: float = 30) -> bool:
    """Wait for a turn to call GDELT. False while GDELT has asked us to slow down, or if no turn came within `wait`
    (0: only if a turn is free now, for background work that can try again later)."""
    global _gdelt_last
    deadline = time.time() + wait
    if time.time() < _gdelt_paused_until:
        return False
    if not (_gdelt_lock.acquire(timeout=wait) if wait > 0 else _gdelt_lock.acquire(blocking=False)):
        return False
    try:
        gap = _gdelt_last + GDELT_GAP_SECONDS - time.time()
        if gap > max(deadline - time.time(), 0):
            return False
        if gap > 0:
            time.sleep(gap)
        _gdelt_last = time.time()
        return True
    finally:
        _gdelt_lock.release()


def gdelt_paused_for() -> float:
    """Seconds until Raven asks GDELT again after a refusal (0 when it isn't paused)."""
    return max(_gdelt_paused_until - time.time(), 0.0)


def _gdelt_refused():
    global _gdelt_paused_until, _gdelt_refusals
    _gdelt_refusals += 1
    pause = min(GDELT_PAUSE_SECONDS * 2 ** (_gdelt_refusals - 1), GDELT_MAX_PAUSE_SECONDS)
    _gdelt_paused_until = time.time() + pause
    logger.info("GDELT refused a request (%d in a row): pausing %d minutes", _gdelt_refusals, pause // 60)


def fetch_gdelt(params: dict, agent: str = USER_AGENT, wait: float = 30) -> tuple[str, list[dict]]:
    """(status, items) for one GDELT DOC API query, taking a turn at the shared rate limit. Status "paused: ..."
    means Raven did not ask (not its turn); "http-429" means GDELT refused."""
    global _gdelt_last, _gdelt_refusals
    if time.time() < _gdelt_paused_until:
        return "paused: GDELT rate limit", []
    origin = "https://api.gdeltproject.org"
    cached = _robots.get(origin)
    robots = robots_status(GDELT_URL, agent)
    if _robots.get(origin) is not cached:   # robots.txt was just fetched: that was a request to GDELT too
        _gdelt_last = time.time()
    if robots != "allowed":
        return robots, []
    if not gdelt_slot(wait):
        return "paused: GDELT rate limit", []
    r = requests.get(GDELT_URL, params=params, headers={"User-Agent": agent}, timeout=TIMEOUT)
    # GDELT sometimes refuses with a 200 and a plain-text "Please limit requests" message
    if r.status_code == 429 or (r.status_code == 200 and "limit requests" in r.text[:200].lower()):
        _gdelt_refused()
        return "http-429", []
    if r.status_code != 200:
        return f"http-{r.status_code}", []
    _gdelt_refusals = 0
    try:
        return "ok", parse_gdelt(r.json())
    except ValueError:   # GDELT answers a malformed query (a phrase too short or too common) with plain text
        return "error: non-JSON reply (" + r.text[:80].strip() + ")", []


def fetch(source: Source, etag: str | None = None, last_modified: str | None = None) -> tuple[str, list[dict], str | None, str | None]:
    """(status, items, etag, last_modified). Touches no database state, so sources can be fetched in parallel."""
    agent = source.user_agent or USER_AGENT
    robots = robots_status(source.url, agent)
    if robots != "allowed":
        return robots, [], etag, last_modified
    if source.kind == "gdelt":
        status, items = fetch_gdelt(source.params, agent)
        return status, items, etag, last_modified
    headers = {"User-Agent": agent}
    if etag:
        headers["If-None-Match"] = etag
    if last_modified:
        headers["If-Modified-Since"] = last_modified
    r = requests.get(source.url, params=source.params or None, headers=headers, timeout=TIMEOUT)
    if r.status_code == 304:
        return "not-modified", [], etag, last_modified
    if r.status_code != 200:
        return f"http-{r.status_code}", [], etag, last_modified
    etag, last_modified = r.headers.get("ETag"), r.headers.get("Last-Modified")
    return "ok", parse_rss(r.content), etag, last_modified


def _fetch_safely(source: Source, etag: str | None, last_modified: str | None):
    try:
        return fetch(source, etag, last_modified)
    except requests.RequestException as e:
        return f"error: {type(e).__name__}", [], etag, last_modified


def _published(item: dict, seen: datetime.datetime) -> tuple[datetime.datetime, bool]:
    """(time to sort and show by, time_estimated). A date-only item sorts at the time first seen if that was on
    its date, else at the end of its date; the UI shows only the date."""
    when = item["published_at"]
    if not when or when > seen + datetime.timedelta(minutes=10):   # allow a little clock skew
        return seen, True
    if item.get("date_only"):
        return min(seen, when + datetime.timedelta(days=1, seconds=-1)), False
    return min(when, seen), False


def store(db, s: Source, items: list[dict], seen: datetime.datetime, tagger: Tagger,
          keep: Callable[[str, list], bool] | None = None) -> int:
    """Add the headlines not stored yet, with the entities and people they name. With `keep(title, tags)`, store
    only the headlines it accepts. Returns how many were added; the caller commits."""
    known = {u for (u,) in db.query(models.LiveItem.url).filter(models.LiveItem.url.in_([i["url"] for i in items]))}
    skip = re.compile(s.skip_titles, re.I) if s.skip_titles else None
    new = []
    for i in items:
        if i["url"] in known or (skip and skip.search(i["title"])):
            continue
        tags = tagger.tag(i["title"])
        if keep and not keep(i["title"], tags):
            continue
        known.add(i["url"])
        new.append((i, tags))
    people = names.detect([i["title"] for i, _ in new]) if s.language == "en" and new else [[] for _ in new]
    known = names.KnownPeople.from_db(db) if s.language == "en" and new else None
    for (i, tags), found in zip(new, people):
        if known:
            found = names.merge(found, known.find(i["title"]))
        tags = tags + names.person_mentions(found, tags, tagger)
        published, estimated = _published(i, seen)
        item = models.LiveItem(source_key=s.key, url=i["url"], title=i["title"], published_at=published,
                               fetched_at=seen, time_estimated=estimated,
                               date_only=bool(i.get("date_only")) and not estimated,
                               category=s.category, language=s.language, genre=genre(s, i["url"], i["title"]))
        db.add(item)
        db.flush()
        for kind, ref, label in tags:
            db.add(models.LiveMention(item_id=item.id, kind=kind, ref=ref, label=label))
    return len(new)


def poll(force: bool = False, only: list[str] | None = None) -> dict:
    """Fetch every due source once. Returns per-source results."""
    ensure_schema()
    db = SessionLocal()
    report = {}
    try:
        rows = {r.key: r for r in db.query(models.LiveSource)}
        for s in SOURCES:
            row = rows.get(s.key)
            if row is None:
                row = models.LiveSource(key=s.key, consecutive_failures=0, items_total=0)
                db.add(row)
            elif row.category != s.category:   # a source moved category: move what it already collected
                db.query(models.LiveItem).filter(models.LiveItem.source_key == s.key)\
                    .update({models.LiveItem.category: s.category}, synchronize_session=False)
            row.name, row.category, row.url, row.homepage, row.language = s.name, s.category, s.url, s.homepage, s.language
        db.commit()
        rows = {r.key: r for r in db.query(models.LiveSource)}

        due = [s for s in SOURCES if s.kind not in ON_DEMAND_KINDS and (not only or s.key in only)
               and (force or _due(rows[s.key], s))]   # searches run from live/people.py
        validators = {s.key: (rows[s.key].etag, rows[s.key].last_modified) for s in due}
        by_host: dict[str, list[Source]] = {}
        for s in due:   # one request at a time per publisher; different publishers in parallel
            by_host.setdefault(urllib.parse.urlsplit(s.url).netloc, []).append(s)

        def fetch_host(sources):
            return [(s, _fetch_safely(s, *validators[s.key])) for s in sources]

        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            results = [r for batch in pool.map(fetch_host, by_host.values()) for r in batch]

        cutoff = now() - datetime.timedelta(days=RETENTION_DAYS)
        tagger = None
        for s, (status, items, etag, last_modified) in results:
            row = rows[s.key]
            row.last_fetch_at, row.last_status = now(), status
            row.etag, row.last_modified = etag, last_modified
            ok = status in ("ok", "not-modified")
            if status != "robots-unreachable":   # usually our own network; robots.txt is retried in 10 minutes anyway
                row.consecutive_failures = 0 if ok else (row.consecutive_failures or 0) + 1
            if ok:
                row.last_ok_at = row.last_fetch_at
            added = 0
            # A frozen feed keeps listing old items: storing them only for the clean-up below to delete them would count
            # them as new on every poll
            items = [i for i in items or [] if not i.get("published_at") or i["published_at"] >= cutoff]
            if items:
                tagger = tagger or Tagger.from_db(db)
                added = store(db, s, items, row.last_fetch_at, tagger)
                row.items_total = (row.items_total or 0) + added
            db.commit()
            report[s.key] = {"status": status, "new_items": added}

        old = [i for (i,) in db.query(models.LiveItem.id).filter(models.LiveItem.published_at < cutoff)]
        if old:
            db.query(models.LiveMention).filter(models.LiveMention.item_id.in_(old)).delete(synchronize_session=False)
            db.query(models.LiveItem).filter(models.LiveItem.id.in_(old)).delete(synchronize_session=False)
            db.commit()
        return report
    finally:
        db.close()


def retag() -> dict:
    """Re-run the tagger and the opinion labels over every stored headline (after rules or entity data change)."""
    ensure_schema()
    db = SessionLocal()
    try:
        tagger = Tagger.from_db(db)
        db.query(models.LiveMention).delete(synchronize_session=False)
        n, genres = 0, {}
        items = db.query(models.LiveItem).all()
        english = [i for i in items if i.language == "en"]
        people = dict(zip((i.id for i in english), names.detect([i.title for i in english])))
        # Names the model found in two or more headlines are then matched exactly in all of them
        counts = {}
        for found in people.values():
            for name in found:
                counts.setdefault(names.key(name), [name, 0])[1] += 1
        known = names.KnownPeople([name for name, n in counts.values() if n >= 2])
        for item in english:
            people[item.id] = names.merge(people[item.id], known.find(item.title))
        for item in items:
            tags = tagger.tag(item.title)
            for kind, ref, label in tags + names.person_mentions(people.get(item.id, []), tags, tagger):
                db.add(models.LiveMention(item_id=item.id, kind=kind, ref=ref, label=label))
                n += 1
            item.genre = genre(BY_KEY.get(item.source_key) or Source("", "", "", "", ""), item.url, item.title)
            genres[item.genre or "reporting"] = genres.get(item.genre or "reporting", 0) + 1
        db.commit()
        return {"mentions": n, "headlines": genres}
    finally:
        db.close()
