"""
People named in English headlines, found automatically with spaCy's small English model, for "People in the news".

Unlike the tagger, which links exact names of Raven records, this finds anyone's name, so it can be wrong: it can
miss a name, or take a place or organisation for a person. To keep errors down:
- English headlines only; names of two to five words; honorifics and possessives are removed
- names containing a word for a place or organisation, and names of states and parties, are dropped
- a name the tagger already links to an MP, Rajya Sabha member or MLA is left to that link
- trending lists a name only once two or more publishers have used it (main.read_live_trending)
spaCy is optional: without it nothing is detected and everything else works.
"""
import logging
import re
import threading

from ..states import CANONICAL_STATES
from .aliases import PARTY_ALIASES, STATE_ALIASES

logger = logging.getLogger("raven.live")
_nlp = None
_nlp_lock = threading.Lock()
_unavailable = False

HONORIFICS = {"shri", "smt", "sri", "shrimati", "kumari", "dr", "mr", "mrs", "ms", "prof", "pm", "cm", "justice",
              "gen", "general", "col", "capt", "sir", "lord", "lady", "late", "minister", "president", "mla", "mp",
              "chief", "union", "former", "ex", "actor", "actress", "star", "singer", "director", "cricketer", "captain",
              "leader", "senior", "advocate", "judge", "governor", "speaker", "deputy", "cec", "cji", "ec", "dgp",
              "ig", "sp", "dm", "ias", "ips", "adg", "sho", "ceo", "md", "cmd", "chairman", "founder", "mos",
              "commissioner", "secretary", "officer", "inspector", "constable", "comrade", "maharaj", "acharya",
              "youtuber", "influencer", "comedian", "journalist", "activist", "author", "writer", "poet", "filmmaker",
              "producer", "businessman", "industrialist", "billionaire", "tycoon", "lawyer", "envoy", "ambassador",
              "spokesperson", "athlete", "player", "coach", "batter", "bowler", "rapper", "musician", "anchor",
              "editor", "professor", "scientist", "doctor", "cop", "veteran", "veterans", "legend", "legendary"}
# A name containing any of these is a place, organisation, event or thing, not a person
NOT_NAME_WORDS = {
    "police", "court", "ministry", "party", "government", "govt", "protest", "protests", "haat", "mantar", "horse",
    "chairs", "nadu", "pradesh", "state", "states", "city", "district", "assembly", "sabha", "commission", "bank",
    "army", "navy", "university", "airport", "temple", "school", "college", "hospital", "council", "board", "news",
    "india", "indian", "delhi", "mumbai", "kolkata", "chennai", "bengaluru", "hyderabad", "congress", "bjp", "day",
    "week", "act", "bill", "yatra", "mission", "scheme", "yojana", "express", "times", "group", "ltd", "limited",
    "inc", "company", "club", "league", "cup", "trophy", "award", "awards", "festival", "fest", "film", "movie",
    "series", "season", "show", "stadium", "station", "road", "nagar", "marg", "bridge", "dam", "river", "lake",
    "hills", "valley", "fort", "palace", "mandir", "masjid", "church", "market", "mall", "tower", "house", "bhawan",
    "bhavan", "sadan", "office", "department", "agency", "force", "forces", "corps", "regiment", "world",
    "national", "international", "global", "covid", "vande", "bharat", "grandmother", "absurd", "alias", "metro",
    "railway", "railways", "express", "airlines", "airways", "motors", "industries", "pharma", "sena", "dal",
    "morcha", "front", "union", "samaj", "aayog", "tribunal", "cabinet", "parliament", "lok", "vidhan", "zilla",
    "panchayat", "municipal", "corporation", "authority", "institute", "foundation", "trust", "society", "centre",
    "center", "east", "west", "north", "south", "central", "new", "old", "live", "updates", "update", "breaking",
    "video", "watch", "photos", "explained", "exclusive", "opinion", "editorial", "column", "review", "case",
    "verdict", "hearing", "election", "elections", "polls", "poll", "result", "results", "budget", "summit",
    "hc", "sc", "cbi", "nia", "isro", "drdo", "rbi", "sebi", "iit", "iim", "aiims", "fir", "pil",
    "maidan", "dasara", "dussehra", "diwali", "deepavali", "holi", "navratri", "ashtami", "navami", "puja", "pooja",
    "pandal", "jayanti", "dham", "park", "kunj", "chowk", "ghat", "bagh", "garden", "gardens", "mela", "utsav",
    "ashram", "colony", "highway", "expressway", "bypoll", "bypolls", "vigilance", "excise", "edit", "quick", "mint",
    "relief", "lakh", "lakhs", "crore", "crores", "mini", "cooper", "goonj", "cm", "pm", "mp", "mla", "mps", "mlas",
    "andhra", "bengal", "kashmir", "jammu", "uttar", "himachal", "arunachal", "madhya", "tamil", "keralam",
}
_PLACES_AND_PARTIES = ({s.lower() for s in CANONICAL_STATES}
                       | {a.lower() for a in (*STATE_ALIASES, *PARTY_ALIASES) if a.isascii()})
# One-word states and parties anywhere in a span ("Manipur CM", "Odisha Vigilance") mean it isn't a person's name
_PLACE_AND_PARTY_WORDS = {p for p in _PLACES_AND_PARTIES if " " not in p}
_WORD = re.compile(r"[A-Za-z][A-Za-z.\-]*")
_INITIALS = re.compile(r"(?:[A-Za-z]\.)+[A-Za-z]?")


def clean(span: str) -> str | None:
    """A detected span as a display name, or None if it doesn't look like a person's full name."""
    text = re.sub(r"['’]s?$", "", span.strip())
    words = [w.strip(".-") for w in _WORD.findall(text)]
    words = [w for w in words if w]
    while words and words[0].lower() in HONORIFICS:
        words.pop(0)
    if not 2 <= len(words) <= 5 or max(len(w) for w in words) < 3:
        return None
    lower = [w.lower() for w in words]
    if (NOT_NAME_WORDS.intersection(lower) or _PLACE_AND_PARTY_WORDS.intersection(lower)
            or " ".join(lower) in _PLACES_AND_PARTIES):
        return None
    return " ".join(_display_word(w) for w in words)


def _display_word(w: str) -> str:
    if "." in w and _INITIALS.fullmatch(w + "."):     # "M.K" -> "M.K.", not "M.k"
        return w.upper() + "."
    return w.capitalize() if w.isupper() and len(w) > 2 else w


def sound(word: str) -> str:
    """A spelling-tolerant form of one romanised Indian name: "Abhijeet" and "Abhijit", "Deepak" and "Dipak",
    "Sharma" and "Sarma", "Vijay" and "Bijay", "Saurav" and "Sourav" all compare equal. Close enough that different
    spellings of a name meet, not so loose that different names do (vowels other than long/short pairs are kept)."""
    w = re.sub(r"[^a-z]", "", word.lower())
    for a, b in (("ph", "f"), ("ee", "i"), ("ii", "i"), ("oo", "u"), ("uu", "u"), ("aa", "a"), ("au", "o"),
                 ("ou", "o"), ("ow", "o"), ("w", "v"), ("z", "j"), ("q", "k"), ("ck", "k"), ("x", "ks"), ("v", "b")):
        w = w.replace(a, b)
    w = re.sub(r"([bcdgjkprst])h", r"\1", w)        # aspirates: bh, dh, sh, th, kh, gh, ch, jh
    w = re.sub(r"(.)\1+", r"\1", w)                 # doubled letters: Mukkherjee, Mamatta
    if len(w) > 3:
        w = re.sub(r"y$", "i", w)                    # Sanjay, Sanjai
        w = re.sub(r"a$", "", w)                     # Krishna, Krishn
    return w


def key(name: str) -> str:
    """The same person written in different case, punctuation, spacing of initials or spelling compares equal:
    "M.K. Stalin", "M K Stalin" and "MK Stalin" are all "mk stalin"; "Abhijeet Dipke" and "Abhijit Dipke" are one."""
    out, initials = [], ""
    for w in _WORD.findall(name.replace(".", " ")):
        if len(w) == 1:
            initials += w.lower()
            continue
        if initials:
            out.append(initials)
            initials = ""
        out.append(sound(w))
    return " ".join(out + [initials] if initials else out)


def name_matches(query: str, label: str) -> bool:
    """Whether a typed name matches a person's name, spelling-tolerantly: every typed word starts a word of the
    name ("abhijit dipke", "dipke" and "abhi dip" all match "Abhijeet Dipke")."""
    typed = [sound(w) for w in _WORD.findall(query) if len(w) >= 2]
    words = key(label).split()
    return bool(typed) and all(any(n.startswith(t) for n in words) for t in typed if t)


def _model():
    global _nlp, _unavailable
    with _nlp_lock:
        if _nlp is None and not _unavailable:
            try:
                import spacy
                _nlp = spacy.load("en_core_web_sm", disable=["lemmatizer", "tagger", "parser", "attribute_ruler"])
            except (ImportError, OSError):
                _unavailable = True
                logger.warning("spaCy or en_core_web_sm not installed: people in headlines won't be detected")
        return _nlp


def detect(titles: list[str]) -> list[list[str]]:
    """For each headline, the people it names (display names, one per person)."""
    nlp = _model()
    if nlp is None:
        return [[] for _ in titles]
    out = []
    for doc in nlp.pipe(titles, batch_size=128):
        names, seen = [], set()
        for ent in doc.ents:
            if ent.label_ == "PERSON" and (name := clean(ent.text)) and key(name) not in seen:
                seen.add(key(name))
                names.append(name)
        out.append(names)
    return out


def person_mentions(title_names: list[str], tags: list[tuple[str, str, str]], tagger) -> list[tuple[str, str, str]]:
    """("person", key, name) for detected names not already covered by a tag on the same headline."""
    member_words = [set(key(label).split()) for kind, _, label in tags if kind in ("mp", "rs", "mla")]
    out = []
    for name in title_names:
        words = set(key(name).split())
        if any(words <= m for m in member_words):        # e.g. "Jagan Mohan Reddy" inside a tagged MLA's record name
            continue
        if any(kind in ("mp", "rs", "mla") for kind, _, _ in tagger.tag(name)):
            continue
        out.append(("person", key(name), name))
    return out


class KnownPeople:
    """Names already detected in two or more headlines, matched exactly in every headline. The model misses a name
    in some headlines (often title-case ones); this finds it there too."""

    def __init__(self, names: list[str]):
        from .tagger import normalise
        self._normalise = normalise
        self.by_key = {key(n): n for n in names}
        phrases = sorted({normalise(n).strip() for n in names}, key=len, reverse=True)
        self._display = {normalise(n).strip(): n for n in names}
        self.pattern = re.compile(" (" + "|".join(map(re.escape, phrases)) + ")(?= )") if phrases else None

    @classmethod
    def from_db(cls, db, days: int = 14) -> "KnownPeople":
        import datetime
        from sqlalchemy import func
        from .. import models
        M, L = models.LiveMention, models.LiveItem
        since = datetime.datetime.now(datetime.UTC).replace(tzinfo=None) - datetime.timedelta(days=days)
        rows = db.query(func.max(M.label)).join(L, L.id == M.item_id)\
            .filter(M.kind == "person", L.published_at >= since)\
            .group_by(M.ref).having(func.count(func.distinct(M.item_id)) >= 2).all()
        return cls([label for (label,) in rows])

    def find(self, title: str) -> list[str]:
        if not self.pattern:
            return []
        return [self._display[m] for m in self.pattern.findall(self._normalise(title))]


def merge(detected: list[str], known: list[str]) -> list[str]:
    out, seen = [], set()
    for name in detected + known:
        if key(name) not in seen:
            seen.add(key(name))
            out.append(name)
    return out
