"""
Keep the API's memory in RAM (Linux, when RAVEN_LOCK_MEMORY=1).

On a small server the kernel moves a quiet process to swap to make room for file cache, and the next visitor waits
seconds while it is read back from disk. Locking the pages the API actually uses stops that. The container needs
`ulimits: memlock: -1`; without it this logs a warning and the API runs as before.

Off by default: locked memory is never given back, so on a 1 GB server it starves Postgres. Use it with 2 GB or more.
"""
import ctypes
import logging
import os

MCL_CURRENT, MCL_FUTURE, MCL_ONFAULT = 1, 2, 4   # ONFAULT: lock pages once used, not memory only reserved
logger = logging.getLogger(__name__)


def keep_in_ram() -> bool:
    if os.getenv("RAVEN_LOCK_MEMORY") != "1":
        return False
    try:
        libc = ctypes.CDLL(None, use_errno=True)
        if libc.mlockall(MCL_CURRENT | MCL_FUTURE | MCL_ONFAULT) == 0:
            return True
        logger.warning("Could not lock memory: %s", os.strerror(ctypes.get_errno()))
    except (OSError, AttributeError) as e:   # not Linux
        logger.warning("Could not lock memory: %s", e)
    return False
