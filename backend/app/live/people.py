"""
Latest headlines naming each MP, Rajya Sabha member and sitting MLA, and anyone else the news is naming widely, from
the GDELT DOC 2.0 API.

The public feeds link a member only when one of their headlines happens to name them. This searches GDELT for
each member by the names the tagger links to them, and keeps only headlines the tagger links to that member, so
"In the news" still means "named in the headline", nothing more.

- one member per call; MPs and Rajya Sabha members go before MLAs, and within each, never searched first, then
  those searched longest ago
- MPs and Rajya Sabha members are searched again after REFRESH_HOURS, MLAs after a week; opening a profile asks
  sooner (`refresh_one`)
- other people (actors, officials, activists: anyone two or more publishers named in the last day, found by
  live/names.py) are searched every PERSON_REFRESH_HOURS while they stay in the news, before MLAs
- every request takes a turn at the GDELT rate limit shared with the GDELT feed (`poller.fetch_gdelt`); background
  searches take a turn only when one is free, so a profile someone opened is searched first
- a member counts as searched only when GDELT answered; when it refused or Raven's turn didn't come, they stay due
"""
import datetime
import os
import threading
import time
from collections import defaultdict
from urllib.parse import urlsplit

from sqlalchemy import func

from ..database import SessionLocal, ensure_schema
from .. import models
from .poller import fetch_gdelt, gdelt_paused_for, now, store
from .sources import BY_KEY
from .lookup import matching
from .tagger import Tagger, normalise

SOURCE = BY_KEY["gdelt-people"]
KINDS = ("mp", "rs", "mla")
REFRESH_HOURS = float(os.getenv("LIVE_PEOPLE_REFRESH_HOURS", "24"))
MLA_REFRESH_HOURS = 24 * 7   # ~4,000 MLAs: a week per round at one search a minute, after MPs
PROFILE_REFRESH_MINUTES = 60
PERSON_REFRESH_HOURS = 6
PEOPLE_IN_THE_NEWS = 20      # how many of the most-named other people are searched
_cache: tuple[float, Tagger | None, dict] = (0.0, None, {})
_cache_lock = threading.Lock()


def names_by_member(tagger: Tagger) -> dict[tuple[str, str], list[str]]:
    """{(kind, ref): Latin-script names the tagger links to that member}."""
    out: dict[tuple[str, str], list[str]] = {}
    for phrase, entities in tagger.exact.items():
        if phrase.isascii():
            for kind, ref, _ in entities:
                if kind in KINDS:
                    out.setdefault((kind, ref), []).append(phrase)
    return out


def query(names: list[str]) -> str:
    """GDELT query for headlines naming any of these names. GDELT only allows parentheses around OR'd terms."""
    terms = [f'"{n}"' for n in sorted(names)]
    return (terms[0] if len(terms) == 1 else "(" + " OR ".join(terms) + ")") + " sourcecountry:IN sourcelang:english"


def _members():
    """(tagger, names by member), rebuilt hourly so new or renamed members are picked up."""
    global _cache
    with _cache_lock:
        if _cache[1] is None or time.time() - _cache[0] > 3600:
            db = SessionLocal()
            try:
                tagger = Tagger.from_db(db)
            finally:
                db.close()
            _cache = (time.time(), tagger, names_by_member(tagger))
        return _cache[1], _cache[2]


def _source_row(db) -> models.LiveSource:
    row = db.get(models.LiveSource, SOURCE.key)
    if row is None:
        row = models.LiveSource(key=SOURCE.key, name=SOURCE.name, category=SOURCE.category, url=SOURCE.url,
                                homepage=SOURCE.homepage, language=SOURCE.language, consecutive_failures=0, items_total=0)
        db.add(row)
    return row


def _answered(status: str) -> bool:
    """Whether GDELT answered the query (with or without results). A refusal, Raven not getting a turn, or robots.txt
    being unreadable leave the member due."""
    return status == "ok" or status.startswith("error: non-JSON")   # the latter: GDELT rejected this query itself


def search(db, kind: str, ref: str, wait: float = 30) -> dict:
    """Search GDELT for one member (or, kind "person", someone else in the news) and store new headlines naming them."""
    tagger, names = _members()
    person = db.get(models.LivePersonFetch, (kind, ref))
    if person is None:
        person = models.LivePersonFetch(kind=kind, ref=ref, items_total=0)
        db.add(person)
    if kind == "person":
        label = db.query(func.max(models.LiveMention.label)).filter_by(kind="person", ref=ref).scalar()
        wanted = normalise(label or "").strip()
        terms = [label] if wanted else []
        keep = lambda title, tags: wanted in normalise(title)  # noqa: E731
    else:
        terms = names.get((kind, ref), [])
        keep = lambda title, tags: any((k, r) == (kind, ref) for k, r, _ in tags)  # noqa: E731
    if not terms:   # no name distinctive enough to link a headline to them
        person.last_fetch_at, person.last_status = now(), "no distinctive name"
        db.commit()
        return {"status": person.last_status, "new_items": 0}

    timespan = "3d" if person.last_fetch_at and person.last_status == "ok" else "14d"
    status, items = fetch_gdelt({"query": query(terms), "mode": "artlist", "format": "json",
                                 "maxrecords": "50", "timespan": timespan, "sort": "datedesc"}, wait=wait)
    if status.startswith("paused"):   # not our turn: nothing was asked, nothing to record
        db.rollback()
        return {"status": status, "new_items": 0}

    seen = now()
    added = store(db, SOURCE, items, seen, tagger, keep=keep) if items else 0
    source = _source_row(db)
    source.last_fetch_at, source.last_status = seen, status
    source.consecutive_failures = 0 if status == "ok" else (source.consecutive_failures or 0) + 1
    if status == "ok":
        source.last_ok_at = seen
    source.items_total = (source.items_total or 0) + added
    if not _answered(status):
        db.commit()
        return {"status": status, "new_items": 0}
    person.last_fetch_at, person.last_status = seen, status
    person.items_total = (person.items_total or 0) + added
    db.commit()
    return {"status": status, "new_items": added}


def people_in_the_news(db, hours: int = 24, limit: int = PEOPLE_IN_THE_NEWS) -> list[str]:
    """Keys of the other people (not MPs or MLAs) named most in news headlines lately, each by 2+ publishers."""
    M, L = models.LiveMention, models.LiveItem
    since = now() - datetime.timedelta(hours=hours)
    publishers, headlines = defaultdict(set), defaultdict(int)
    for ref, url in db.query(M.ref, L.url).join(L, L.id == M.item_id)\
            .filter(M.kind == "person", L.published_at >= since, L.genre.is_(None)):
        publishers[ref].add(urlsplit(url).netloc.removeprefix("www."))
        headlines[ref] += 1
    named = [ref for ref in headlines if len(publishers[ref]) >= 2]
    return sorted(named, key=lambda r: headlines[r], reverse=True)[:limit]


def run_next() -> dict | None:
    """Search the member (or person in the news) most in need of it, if any is due and GDELT has a free turn. For
    the scheduler."""
    ensure_schema()
    _, names = _members()
    db = SessionLocal()
    try:
        last = {(p.kind, p.ref): p.last_fetch_at for p in db.query(models.LivePersonFetch)}
        refresh = {"mla": MLA_REFRESH_HOURS, "person": PERSON_REFRESH_HOURS}
        due_before = {kind: now() - datetime.timedelta(hours=refresh.get(kind, REFRESH_HOURS)) for kind in (*KINDS, "person")}
        candidates = list(names) + [("person", ref) for ref in people_in_the_news(db)]
        due = [m for m in candidates if last.get(m) is None or last[m] < due_before[m[0]]]
        if not due:
            return None
        kind, ref = min(due, key=lambda m: (m[0] == "mla", last.get(m) or datetime.datetime.min))
        return {"member": f"{kind}:{ref}", **search(db, kind, ref, wait=0)}
    finally:
        db.close()


def refresh_one(kind: str, ref: str) -> dict:
    """Search one member now unless they were searched in the last hour (when their profile is opened)."""
    ensure_schema()
    db = SessionLocal()
    try:
        person = db.get(models.LivePersonFetch, (kind, ref))
        if person and person.last_fetch_at and now() - person.last_fetch_at < datetime.timedelta(minutes=PROFILE_REFRESH_MINUTES):
            return {"status": "fresh", "new_items": 0, "searched_at": person.last_fetch_at.isoformat() + "Z"}
        result = search(db, kind, ref)
        person = db.get(models.LivePersonFetch, (kind, ref))
        searched = person.last_fetch_at if person else None
        return {**result, "searched_at": searched.isoformat() + "Z" if searched else None, **_retry(result["status"])}
    finally:
        db.close()


def _retry(status: str) -> dict:
    """When a search didn't run, roughly when asking again could work (seconds), for the UI."""
    if _answered(status) or status in ("fresh", "no distinctive name"):
        return {}
    return {"retry_in": max(round(gdelt_paused_for()), 60)}


SEARCH_SOURCE = BY_KEY["gdelt-search"]
SEARCH_REFRESH_MINUTES = 60
_searched: dict[str, datetime.datetime] = {}   # phrase -> when GDELT was last asked (per process)
_search_lock = threading.Lock()


def search_news(phrase: str) -> dict:
    """Search GDELT for headlines containing a name anyone typed, and store those that contain it. The same phrase
    is searched at most once an hour."""
    ensure_schema()
    phrase = " ".join(phrase.split())
    wanted = normalise(phrase)
    with _search_lock:
        last = _searched.get(wanted)
        if last and now() - last < datetime.timedelta(minutes=SEARCH_REFRESH_MINUTES):
            return {"status": "fresh", "new_items": 0, "searched_at": last.isoformat() + "Z"}
    db = SessionLocal()
    try:
        # Other spellings the news uses for this name ("abhijit dipke" -> "Abhijeet Dipke") are searched too
        spellings = [phrase] + [m["label"] for m in matching(db, phrase, kinds=("person",), limit=3, min_headlines=2)
                                if normalise(m["label"]) != wanted]
    finally:
        db.close()
    wanted_all = [normalise(p) for p in spellings]
    status, items = fetch_gdelt({"query": query(spellings), "mode": "artlist", "format": "json",
                                 "maxrecords": "75", "timespan": "14d", "sort": "datedesc"})
    if status != "ok":
        return {"status": status, "new_items": 0, "searched_at": None, **_retry(status)}
    seen = now()
    tagger, _ = _members()
    db = SessionLocal()
    try:
        contains = lambda title, tags: any(w in normalise(title) for w in wanted_all)  # noqa: E731
        added = store(db, SEARCH_SOURCE, items, seen, tagger, keep=contains) if items else 0
        source = db.get(models.LiveSource, SEARCH_SOURCE.key)
        if source is None:
            source = models.LiveSource(key=SEARCH_SOURCE.key, name=SEARCH_SOURCE.name, category=SEARCH_SOURCE.category,
                                       url=SEARCH_SOURCE.url, homepage=SEARCH_SOURCE.homepage,
                                       language=SEARCH_SOURCE.language, consecutive_failures=0, items_total=0)
            db.add(source)
        source.last_fetch_at = source.last_ok_at = seen
        source.last_status, source.consecutive_failures = status, 0
        source.items_total = (source.items_total or 0) + added
        db.commit()
    finally:
        db.close()
    with _search_lock:
        if len(_searched) > 5000:
            _searched.clear()
        _searched[wanted] = seen
    return {"status": status, "new_items": added, "searched_at": seen.isoformat() + "Z"}
