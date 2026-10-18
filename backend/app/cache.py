"""
A short in-process cache for read-only aggregate endpoints (overview figures, scoreboards, coverage).

They scan whole tables, every visitor's first page asks for them, and the data behind them only changes when an
import runs. Results are kept for RAVEN_CACHE_SECONDS (default 600; 0 turns caching off), per set of arguments,
so a fresh import shows up within that time without restarting the API.
"""
import functools
import os
import threading
import time

DEFAULT_SECONDS = int(os.getenv("RAVEN_CACHE_SECONDS", "600") or 0)
_store: dict = {}
_lock = threading.Lock()


def cached(seconds: int | None = None):
    """Memoise an endpoint's return value by its arguments (the database session is ignored)."""
    def decorate(fn):
        @functools.wraps(fn)          # keeps the signature FastAPI reads for parameters and dependencies
        def wrapper(*args, **kwargs):
            ttl = DEFAULT_SECONDS if seconds is None else min(seconds, DEFAULT_SECONDS)
            if ttl <= 0:
                return fn(*args, **kwargs)
            key = (fn.__module__, fn.__qualname__, args,
                   tuple(sorted((k, v) for k, v in kwargs.items() if k != "db")))
            now = time.monotonic()
            with _lock:
                hit = _store.get(key)
            if hit and now - hit[0] < ttl:
                return hit[1]
            value = fn(*args, **kwargs)
            with _lock:
                _store[key] = (now, value)
            return value
        return wrapper
    return decorate


def clear() -> None:
    with _lock:
        _store.clear()
