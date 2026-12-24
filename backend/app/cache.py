"""
A short in-process cache for read-only aggregate endpoints (overview figures, scoreboards, coverage).

They scan whole tables, every visitor's first page asks for them, and the data behind them only changes when an
import runs. Results are kept for RAVEN_CACHE_SECONDS (default 600; 0 turns caching off), per set of arguments,
so a fresh import shows up within that time without restarting the API.
"""
import functools
import logging
import os
import threading
import time

DEFAULT_SECONDS = int(os.getenv("RAVEN_CACHE_SECONDS", "600") or 0)
STALE_SECONDS = 2 * 3600
logger = logging.getLogger(__name__)
_store: dict = {}
_refreshing: set = set()
_lock = threading.Lock()


def _key(fn, args, kwargs):
    return fn.__module__, fn.__qualname__, args, tuple(sorted(kwargs.items()))


def _run(fn, args, kwargs):
    """Call the endpoint with a database session of its own (outside a request)."""
    from .database import SessionLocal
    with SessionLocal() as db:
        return fn(*args, **{**kwargs, "db": db})


def _refresh(key, fn, args, kwargs) -> None:
    try:
        value = _run(fn, args, kwargs)
        with _lock:
            _store[key] = (time.monotonic(), value)
    except Exception:
        logger.exception("Could not refresh %s", fn.__qualname__)
    finally:
        with _lock:
            _refreshing.discard(key)


def cached(seconds: int | None = None):
    """Memoise an endpoint's return value by its arguments (the database session is ignored). For STALE_SECONDS after
    it expires the last value is still returned at once while a background thread works out the new one."""
    def decorate(fn):
        @functools.wraps(fn)          # keeps the signature FastAPI reads for parameters and dependencies
        def wrapper(*args, **kwargs):
            ttl = DEFAULT_SECONDS if seconds is None else min(seconds, DEFAULT_SECONDS)
            if ttl <= 0:
                return fn(*args, **kwargs)
            rest = {k: v for k, v in kwargs.items() if k != "db"}
            key = _key(fn, args, rest)
            now = time.monotonic()
            with _lock:
                hit = _store.get(key)
                stale = hit and ttl <= now - hit[0] < ttl + STALE_SECONDS
                start = stale and key not in _refreshing
                if start:
                    _refreshing.add(key)
            if start:
                threading.Thread(target=_refresh, args=(key, fn, args, rest), daemon=True).start()
            if hit and (stale or now - hit[0] < ttl):
                return hit[1]
            value = fn(*args, **kwargs)
            with _lock:
                _store[key] = (now, value)
            return value
        wrapper.refresh = lambda **kwargs: _refresh(_key(fn, (), kwargs), fn, (), kwargs)
        return wrapper
    return decorate


def warm(calls) -> None:
    """Work out (cached endpoint, arguments) pairs ahead of visitors, one at a time."""
    for endpoint, kwargs in calls:
        endpoint.refresh(**kwargs)


def clear() -> None:
    with _lock:
        _store.clear()
