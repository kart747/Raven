"""
Links live headlines to Raven entities by exact phrase match on the headline only.

Conservative by design: MPs, Rajya Sabha members and MLAs need a full name of two or more significant words
that no other member of any House shares; parties use a curated list of names and common abbreviations;
purchasers use the same distinctive-name
rule as parliamentary questions; states use their canonical names. Indian-language names come from the
curated lists in `aliases.py`. A match means "named in the headline", nothing more.
"""
import re
import unicodedata
from collections import Counter

from .. import models
from ..import_member_terms import name_tokens
from ..import_questions import distinctive_name
from ..states import CANONICAL_STATES
from .aliases import MP_ALIASES, PARTY_ALIASES, RS_ALIASES, STATE_ALIASES, STATE_DEMONYM_VOWELS

# Spelling variants that should compare equal: nukta (ड़/ड), chandrabindu (गाँधी/गांधी), zero-width joiners,
# and Malayalam chillu letters (ൺ) versus the older consonant + virama spelling (ണ്)
_FOLD = {**dict.fromkeys(map(ord, "़়਼઼଼಼‌‍")),
         0x0901: "ं",
         0x0d7a: "ണ്", 0x0d7b: "ന്", 0x0d7c: "ര്",
         0x0d7d: "ല്", 0x0d7e: "ള്", 0x0d7f: "ക്"}
# Latin letters and digits, and the Indic scripts from Devanagari to Malayalam (without the danda)
_WORD = re.compile(r"[a-z0-9ऀ-ॣ०-ൿ]+")


def normalise(text: str) -> str:
    text = unicodedata.normalize("NFC", (text or "").lower()).translate(_FOLD)
    return " " + " ".join(_WORD.findall(text)) + " "


# "UP" or "U.P." in capitals, in a headline that is not itself all capitals, is Uttar Pradesh
_UP = re.compile(r"\bU\.\s?P\.|\bUP\b(?!-)")


def _expand_up(title: str) -> str:
    title = title or ""
    return _UP.sub("Uttar Pradesh", title) if re.search(r"[a-z]", title) else title


def _initials_name(name: str) -> str | None:
    """'D.K. Shivakumar' -> 'd k shivakumar'; None unless the name is two or more initials and one longer word."""
    words = re.findall(r"[a-z]+", (name or "").lower())
    surname = [w for w in words if w in name_tokens(name)]
    letters = [w for w in words if len(w) == 1]
    if len(surname) != 1 or len(letters) < 2 or len(surname[0]) < 4 or words[-1] != surname[0]:
        return None
    return " ".join(letters + surname)


class Tagger:
    def __init__(self, parties=(), mps=(), donors=(), states=CANONICAL_STATES, rs=(), mlas=()):
        """parties: ids; mps: (id, name); donors: (id, name); states: canonical names;
        rs: Rajya Sabha members (id, name, Hindi name); mlas: sitting MLAs (candidate id, name)."""
        self.exact: dict[str, list[tuple[str, str, str]]] = {}
        self.stems: dict[str, list[tuple[str, str, str]]] = {}
        party_ids = set(parties)
        for alias, pid in PARTY_ALIASES.items():
            if pid is None:
                self._add(alias, None)   # recognised so it can't match a shorter party name, but not tagged
            elif pid in party_ids:
                self._add(alias, ("party", pid, pid))

        mps, rs, mlas = list(mps), list(rs), list(mlas)
        # A name is used only if no other member of Parliament has the same significant words. MLAs follow the same
        # rule among MLAs, and an MLA who shares a name with a member of Parliament is not tagged: many MPs won their
        # assembly seat in the last election before moving to Parliament, and are listed in both.
        key = lambda n: " ".join(sorted(name_tokens(n)))  # noqa: E731
        keys = Counter(key(n) for _, n in mps)
        keys.update(key(n) for _, n, _ in rs)
        mla_keys = Counter(key(n) for _, n in mlas)
        members = [("mp", i, n, keys) for i, n in mps] + [("rs", i, n, keys) for i, n, _ in rs]
        members += [("mla", i, n, mla_keys) for i, n in mlas if key(n) not in keys]
        for kind, member_id, name, counts in members:
            tokens = [w for w in re.findall(r"[a-z]+", name.lower()) if w in name_tokens(name)]
            if len(tokens) >= 2 and counts[key(name)] == 1:
                self._add(" ".join(tokens), (kind, str(member_id), name))
        # "D K Shivakumar", "T R Baalu": headlines use the initials as part of the name. Two or more initials and a surname,
        # shared with no other member (an MLA who is also in Parliament counts once, as the member of Parliament)
        short = {}
        for kind, member_id, name, _ in members:
            if phrase := _initials_name(name):
                short.setdefault(phrase, []).append((kind, str(member_id), name))
        for phrase, hits in short.items():
            if len(hits) == 1:
                self._add(phrase, hits[0])
                self._add(phrase.replace(" ", "", phrase.count(" ") - 1), hits[0])   # "dk shivakumar"
        by_name = {n: i for i, n in mps}
        for alias, name in MP_ALIASES.items():
            if name in by_name:
                self._add(alias, ("mp", str(by_name[name]), name))
        hindi = Counter(normalise(h).strip() for _, _, h in rs if h)
        for rs_id, name, name_hi in rs:
            key = normalise(name_hi).strip() if name_hi else ""
            if len(key.split()) >= 2 and hindi[key] == 1:
                self._add(name_hi + "*", ("rs", str(rs_id), name))   # Hindi name exactly as on the record
        rs_by_name = {n: i for i, n, _ in rs}
        for alias, name in RS_ALIASES.items():
            if name in rs_by_name:
                self._add(alias, ("rs", str(rs_by_name[name]), name))

        for donor_id, name in donors:
            core = distinctive_name(name)
            if core:
                self._add(core.lower(), ("purchaser", str(donor_id), name))

        states = set(states)
        for state in states:
            self._add(state.lower(), ("state", state, state))
        for alias, state in STATE_ALIASES.items():
            if state is None:
                self._add(alias, None)
            elif state in states:
                self._add(alias, ("state", state, state))

        alternatives = [(len(p), re.escape(p)) for p in self.exact]
        alternatives += [(len(s), re.escape(s) + "[^ ]*") for s in self.stems]
        alternatives.sort(key=lambda a: -a[0])   # longest first, so "trinamool congress" wins over "congress"
        self.pattern = re.compile(" (" + "|".join(a for _, a in alternatives) + ")(?= )") if alternatives else None
        self._stems_longest_first = sorted(self.stems, key=len, reverse=True)

    @classmethod
    def from_db(cls, db) -> "Tagger":
        return cls(parties=[p for (p,) in db.query(models.Party.id)],
                   mps=list(db.query(models.MPActivity.id, models.MPActivity.mp_name)),
                   donors=list(db.query(models.Donor.id, models.Donor.name)),
                   rs=list(db.query(models.RajyaSabhaMember.id, models.RajyaSabhaMember.name,
                                    models.RajyaSabhaMember.name_hi)),
                   mlas=list(db.query(models.Candidate.id, models.Candidate.name).filter(
                       models.Candidate.house == "Vidhan Sabha", models.Candidate.is_winner.is_(True))))

    def _add(self, phrase: str, entity: tuple[str, str, str] | None) -> None:
        stem = phrase.endswith("*")
        key = normalise(phrase.rstrip("*")).strip()
        if not key:
            return
        if stem:
            assert len(key) >= 4, f"stem too short to be safe: {phrase}"
        target = (self.stems if stem else self.exact).setdefault(key, [])
        if entity is not None:
            target.append(entity)

    def _entities(self, hit: str) -> list[tuple[str, str, str]]:
        if hit in self.exact:
            return self.exact[hit]
        for stem in self._stems_longest_first:
            if hit.startswith(stem):
                ending = hit[len(stem):]
                return [e for e in self.stems[stem] if not (e[0] == "state" and ending[:1] in STATE_DEMONYM_VOWELS)]
        return []

    def tag(self, title: str) -> list[tuple[str, str, str]]:
        if not self.pattern:
            return []
        text, found, pos = normalise(_expand_up(title)), [], 0
        while m := self.pattern.search(text, pos):
            found.extend(self._entities(m.group(1)))
            pos = m.end()
        seen, out = set(), []
        for kind, ref, label in found:
            if (kind, ref) not in seen:
                seen.add((kind, ref))
                out.append((kind, ref, label))
        return out
