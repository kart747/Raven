"""
People named in the news whose names match what someone typed, spelling-tolerantly (names.name_matches), so a news
search or the site search finds "Abhijeet Dipke" when "abhijit dipke" is typed. Covers people found automatically
and the MPs, Rajya Sabha members and MLAs that headlines name.
"""
import threading

from sqlalchemy import func

from .. import models
from .names import name_matches

KINDS = ("person", "mp", "rs", "mla")
_cache: tuple[tuple, list[tuple[str, str, str, int]]] = ((), [])
_lock = threading.Lock()


def _named(db) -> list[tuple[str, str, str, int]]:
    """(kind, ref, label, headlines) for everyone headlines name, rebuilt when new mentions are stored."""
    global _cache
    M = models.LiveMention
    latest = (str(db.get_bind().url), db.query(func.max(M.id)).scalar() or 0)
    with _lock:
        if _cache[0] != latest:
            rows = db.query(M.kind, M.ref, func.max(M.label), func.count(func.distinct(M.item_id)))\
                .filter(M.kind.in_(KINDS)).group_by(M.kind, M.ref).all()
            _cache = (latest, [tuple(r) for r in rows])
        return _cache[1]


def matching(db, q: str, kinds=KINDS, limit: int = 10, min_headlines: int = 1) -> list[dict]:
    """Named people matching `q`, most-named first. Needs at least 4 letters typed, so a fragment like "ra" doesn't
    match half the news. `min_headlines` 2 leaves out one-off detections ("Dipke Informed")."""
    if sum(c.isalpha() for c in q) < 4:
        return []
    found = [{"kind": k, "ref": r, "label": label, "headlines": n}
             for k, r, label, n in _named(db) if k in kinds and n >= min_headlines and name_matches(q, label)]
    return sorted(found, key=lambda m: m["headlines"], reverse=True)[:limit]
