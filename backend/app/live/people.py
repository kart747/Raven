"""
Latest headlines naming each MP, Rajya Sabha member and sitting MLA, from the GDELT DOC 2.0 API.

The public feeds link a member only when one of their headlines happens to name them. This searches GDELT for
each member by the names the tagger links to them, and keeps only headlines the tagger links to that member, so
"In the news" still means "named in the headline", nothing more.

- one member per call; MPs and Rajya Sabha members go before MLAs, and within each, never searched first, then
  those searched longest ago
- MPs and Rajya Sabha members are searched again after REFRESH_HOURS, MLAs after a week; opening a profile asks
  sooner (`refresh_one`)
- every request takes a turn at the GDELT rate limit shared with the GDELT feed (`poller.fetch_gdelt`)
"""
import datetime
import os
import threading
import time

from ..database import SessionLocal, ensure_schema
from .. import models
from .poller import fetch_gdelt, now, store
from .sources import BY_KEY
from .tagger import Tagger

SOURCE = BY_KEY["gdelt-people"]
KINDS = ("mp", "rs", "mla")
REFRESH_HOURS = float(os.getenv("LIVE_PEOPLE_REFRESH_HOURS", "24"))
MLA_REFRESH_HOURS = 24 * 7   # ~4,000 MLAs: a week per round at one search a minute, after MPs
PROFILE_REFRESH_MINUTES = 60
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


def search(db, kind: str, ref: str) -> dict:
    """Search GDELT for one member and store new headlines that name them."""
    tagger, names = _members()
    person = db.get(models.LivePersonFetch, (kind, ref))
    if person is None:
        person = models.LivePersonFetch(kind=kind, ref=ref, items_total=0)
        db.add(person)
    if (kind, ref) not in names:   # no name distinctive enough to link a headline to them
        person.last_fetch_at, person.last_status = now(), "no distinctive name"
        db.commit()
        return {"status": person.last_status, "new_items": 0}

    timespan = "3d" if person.last_fetch_at else "14d"
    status, items = fetch_gdelt({"query": query(names[(kind, ref)]), "mode": "artlist", "format": "json",
                                 "maxrecords": "50", "timespan": timespan, "sort": "datedesc"})
    if status.startswith("paused"):   # not our turn: leave the member due so they are searched next time
        db.rollback()
        return {"status": status, "new_items": 0}

    seen = now()
    names_member = lambda title, tags: any((k, r) == (kind, ref) for k, r, _ in tags)  # noqa: E731
    added = store(db, SOURCE, items, seen, tagger, keep=names_member) if items else 0
    source = _source_row(db)
    source.last_fetch_at, source.last_status = seen, status
    source.consecutive_failures = 0 if status == "ok" else (source.consecutive_failures or 0) + 1
    if status == "ok":
        source.last_ok_at = seen
    source.items_total = (source.items_total or 0) + added
    if status in ("http-429", "robots-unreachable"):   # GDELT pausing us, or our network down: still due
        db.commit()
        return {"status": status, "new_items": 0}
    person.last_fetch_at, person.last_status = seen, status
    person.items_total = (person.items_total or 0) + added
    db.commit()
    return {"status": status, "new_items": added}


def run_next() -> dict | None:
    """Search the member most in need of it, if any is due. For the scheduler."""
    ensure_schema()
    _, names = _members()
    db = SessionLocal()
    try:
        last = {(p.kind, p.ref): p.last_fetch_at for p in db.query(models.LivePersonFetch)}
        due_before = {kind: now() - datetime.timedelta(hours=MLA_REFRESH_HOURS if kind == "mla" else REFRESH_HOURS)
                      for kind in KINDS}
        due = [m for m in names if last.get(m) is None or last[m] < due_before[m[0]]]
        if not due:
            return None
        kind, ref = min(due, key=lambda m: (m[0] == "mla", last.get(m) or datetime.datetime.min))
        return {"member": f"{kind}:{ref}", **search(db, kind, ref)}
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
        return {**result, "searched_at": searched.isoformat() + "Z" if searched else None}
    finally:
        db.close()


SEARCH_SOURCE = BY_KEY["gdelt-search"]
SEARCH_REFRESH_MINUTES = 60
_searched: dict[str, datetime.datetime] = {}   # phrase -> when GDELT was last asked (per process)
_search_lock = threading.Lock()


def search_news(phrase: str) -> dict:
    """Search GDELT for headlines containing a name anyone typed, and store those that contain it. The same phrase
    is searched at most once an hour."""
    from .tagger import normalise
    ensure_schema()
    phrase = " ".join(phrase.split())
    wanted = normalise(phrase)
    with _search_lock:
        last = _searched.get(wanted)
        if last and now() - last < datetime.timedelta(minutes=SEARCH_REFRESH_MINUTES):
            return {"status": "fresh", "new_items": 0, "searched_at": last.isoformat() + "Z"}
    status, items = fetch_gdelt({"query": query([phrase]), "mode": "artlist", "format": "json",
                                 "maxrecords": "75", "timespan": "14d", "sort": "datedesc"})
    if status != "ok":
        return {"status": status, "new_items": 0, "searched_at": None}
    seen = now()
    tagger, _ = _members()
    db = SessionLocal()
    try:
        contains = lambda title, tags: wanted in normalise(title)  # noqa: E731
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
