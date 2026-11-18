"""
Decides whether two spellings of an Indian name are clearly the same person.

Used where records from different sources are joined only by seat (an MP's parliamentary record and a MyNeta
affidavit): a seat can change hands at a by-election, so "same seat" alone is not enough to attach one person's
declared assets and cases to another person's name.

Deliberately strict. Spelling variants (Virendra / Birendra), titles (Dr, Adv, Shri), initials (C R Patil / Chandrakant
Raghunath Patil), word order (Patil C R), a nickname after "alias" and "S/O ..." suffixes are tolerated. A different
given name is not: "Chavan Vasantrao Balwantrao" and "Chavan Ravindra Vasantrao" share two words and are different people.
"""
import re
import unicodedata
from difflib import SequenceMatcher

from .live.names import sound   # spelling-tolerant form of a romanised Indian word (laxmi = lakshmi, virendra = birendra)

TITLES = {
    "dr", "adv", "advocate", "shri", "shrimati", "shrimant", "smt", "sri", "sh", "prof", "professor", "captain", "capt",
    "col", "colonel", "kumari", "km", "mr", "mrs", "ms", "swami", "mohd", "md",
}
# Titles that are also real name parts are only dropped when other words remain (see _tokens)
TOKEN_SIMILARITY = 0.85    # per word: "bhadauria" / "bhadauriya", "virendra" / "birendra"
COMPACT_SIMILARITY = 0.92  # whole name, spaces removed: "pratapsinha maharaj" / "pratapsinhamaharaj"
MAX_EXTRA_WORDS = 1        # words the fuller spelling may have that the shorter one lacks (a surname, a middle name)


def _variants(name: str) -> list[str]:
    """The name as written; the part after "alias" and the part before it; and the whole name with the word "alias"
    removed. "S/O ..." is dropped."""
    text = unicodedata.normalize("NFKD", name or "").encode("ascii", "ignore").decode().lower()
    text = re.sub(r"\bs/o\b.*$|\bd/o\b.*$|\bw/o\b.*$", " ", text)
    # Bracketed text is either an extra (a nickname, initials) or part of the name ("Vishal (Dada) Patil"): try both
    readings = [re.sub(r"\([^)]*\)", " ", text), re.sub(r"[()]", " ", text)]
    out = []
    for reading in readings:
        parts = [p for p in re.split(r"\balias\b", reading) if p.strip()]
        if len(parts) > 1:
            parts.append(re.sub(r"\balias\b", " ", reading))
        out.extend(parts or [reading])
    return out


def _word_lists(variant: str) -> list[list[str]]:
    """The words of a variant without titles, and with them ("Sri" is a title in "Sri Kumar" but part of "Sri Kumar"
    as a name; either reading may be the one the other source used)."""
    words = re.findall(r"[a-z]+", variant)
    kept = [w for w in words if w not in TITLES]
    return [kept, words] if kept and kept != words else [kept or words]


def _word_match(a: str, b: str) -> bool:
    if a == b:
        return True
    if len(a) == 1 or len(b) == 1:                       # an initial matches a word that starts with it
        return a[0] == b[0]
    return sound(a) == sound(b) or SequenceMatcher(None, a, b).ratio() >= TOKEN_SIMILARITY


def _covers(short: list[str], long: list[str]) -> bool:
    """Every word of `short` matches a different word of `long`."""
    free = list(long)
    for w in sorted(short, key=len, reverse=True):       # longest first, so initials take what is left
        hit = next((u for u in free if _word_match(w, u)), None)
        if hit is None:
            return False
        free.remove(hit)
    return True


def _same(a: list[str], b: list[str]) -> bool:
    if not a or not b:
        return False
    ja, jb = "".join(a), "".join(b)
    # Same letters in the same order, in another word order, or split differently ("D Ravi Kumar" / "Ravikumar D")
    if ja == jb or sorted(a) == sorted(b) or sorted(ja) == sorted(jb):
        return True
    if SequenceMatcher(None, ja, jb).ratio() >= COMPACT_SIMILARITY:
        return True
    short, long = (a, b) if len(a) <= len(b) else (b, a)
    if len(short) < 2:                                   # one word is only a match when it is the whole other name
        return False
    return len(long) - len(short) <= MAX_EXTRA_WORDS and _covers(short, long) and (
        len(long) > len(short) or _covers(long, short))


def same_person(a: str | None, b: str | None) -> bool:
    """True when the two names are clearly one person; False when they differ or either is missing."""
    if not a or not b:
        return False
    return any(_same(x, y) for va in _variants(a) for vb in _variants(b)
               for x in _word_lists(va) for y in _word_lists(vb))
