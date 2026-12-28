"""
Protests and unrest in India's news: headlines reporting protests, strikes, bandhs, clashes, riots, curfews or
internet shutdowns, found by the words in the title, in English and the Indian languages Raven reads.

This is a word match, not a judgement about any protest, and it can be wrong both ways: "strike" in a cricket or
missile headline is left out only when the rules below catch it, and a headline can describe unrest in words not
listed here. To keep errors down:
- English words match whole words only; "strike", "clash" and "violence" count only in the senses listed
- headlines about sport, films, domestic or sexual violence are left out
- headlines naming another country are left out unless they also name India or an Indian state or city

`level` says how much more unrest is in the news than usual, from counts the response also returns, so the UI can
show why: stories carried by several publishers, and the share of all headlines compared with the week before.
"""
import datetime
import re
from collections import defaultdict
from urllib.parse import urlsplit

from sqlalchemy import func

from .. import models
from .sources import BY_KEY
from .stories import group, representative

_EN = [
    r"protest(?:s|ed|er|ers|ing|or|ors)?", r"agitat(?:ion|ions|ing|or|ors|e|ed)", r"dharnas?", r"bandhs?",
    r"hartals?", r"gherao(?:ed|s)?", r"rasta roko", r"rail roko", r"chakka jam", r"sit-ins?", r"blockades?",
    r"hunger strikes?", r"stir",
    r"(?:on|indefinite|nationwide|general|token|flash|day-long|statewide|state-wide|transport|bus|auto|truckers?['’]?|"
    r"workers?['’]?|doctors?['’]?|teachers?['’]?|nurses?['’]?|employees?['’]?|staff|traders?['’]?|farmers?['’]?|"
    r"lawyers?['’]?|students?['’]?) strikes?",
    r"(?:to|will|go on|went on|threaten(?:s|ed)? to|launch(?:es|ed)?|begin|began) (?:an? )?(?:indefinite )?strike"
    r"(?! (?:a|the) (?:chord|balance|deal|note|pose))",
    r"strikes? (?:call|notice|from|against|over|enters|continues|called|called off|ends|demanding)",
    r"(?:call|calls|called) (?:for )?(?:a )?strike",
    r"riot(?:s|ing|ers)?", r"curfew", r"lathi[- ]?charged?", r"lathicharged?", r"tear[- ]?gas", r"stone[- ]pelting",
    r"pelted stones", r"pelted with stones", r"fresh firing", r"gunfights?", r"exchange of fire", r"arson", r"torched", r"set ablaze", r"mob (?:attack|attacks|violence|lynching|fury)",
    r"lynch(?:ed|ing)", r"communal (?:violence|tension|tensions|clash|clashes|flare-up)",
    r"internet (?:shutdown|suspended|snapped|ban|services suspended)", r"prohibitory orders", r"section 144",
    r"unrest", r"uprising", r"revolt", r"violence", r"violent", r"clash(?:es|ed)?", r"police firing",
]
UNREST_EN = re.compile(r"\b(?:" + "|".join(_EN) + r")\b", re.I)

# Indian languages: whole phrases (these scripts attach endings, so word boundaries don't apply)
UNREST_PHRASES = [
    # Hindi
    "विरोध प्रदर्शन", "प्रदर्शनकारी", "धरना", "धरने", "आंदोलन", "आन्दोलन", "हड़ताल", "हिंसा", "दंगा", "दंगे", "दंगों",
    "कर्फ्यू", "लाठीचार्ज", "लाठी चार्ज", "आंसू गैस", "पथराव", "आगजनी", "झड़प", "बवाल", "उपद्रव", "घेराव", "चक्का जाम",
    "भारत बंद", "बंद का आह्वान", "इंटरनेट बंद", "इंटरनेट सेवा बंद",
    # Marathi
    "निदर्शन", "दगडफेक", "जाळपोळ", "संचारबंदी", "तोडफोड",
    # Gujarati, Punjabi
    "વિરોધ પ્રદર્શન", "આંદોલન", "હડતાળ", "હિંસા", "ધરણા", "પથ્થરમારો",
    "ਧਰਨਾ", "ਧਰਨੇ", "ਰੋਸ ਪ੍ਰਦਰਸ਼ਨ", "ਪ੍ਰਦਰਸ਼ਨਕਾਰੀ", "ਹੜਤਾਲ", "ਹਿੰਸਾ",
    # Bengali
    "বিক্ষোভ", "আন্দোলন", "ধর্মঘট", "অবরোধ", "হিংসা", "বনধ", "কার্ফু", "লাঠিচার্জ",
    # Tamil, Telugu, Kannada, Malayalam
    "போராட்ட", "ஆர்ப்பாட்ட", "மறியல்", "வன்முறை", "கலவர", "முற்றுகை", "வேலைநிறுத்த",
    "నిరసన", "ఆందోళన", "ధర్నా", "బంద్", "హింస", "ఘర్షణ", "సమ్మె", "రాస్తారోకో",
    "ಪ್ರತಿಭಟನೆ", "ಮುಷ್ಕರ", "ಧರಣಿ", "ಬಂದ್", "ಹಿಂಸಾಚಾರ", "ಗಲಭೆ", "ಘರ್ಷಣೆ",
    "പ്രതിഷേധ", "സമര", "ഹർത്താൽ", "സംഘർഷ", "ഉപരോധ",
]

# Senses of the words above that are not unrest
_NOT_UNREST = re.compile(
    r"\b(?:domestic violence|sexual violence|gender(?:-based)? violence|violence against (?:women|children)|dowry|"
    r"gun violence|school violence|bird strike|box office|ipl|odi|t20i?|test match|world cup|fifa|isl|wpl|kabaddi|"
    r"wwe|ufc|boxing|cricket|football|hockey|tennis|badminton|chess|innings|wickets?|squad|team india|semi-?finals?|"
    r"finals?|vs|v|tournament|premier league|grand prix|movie|film|trailer|teaser|ott|web series|song|album|"
    r"strike rate|airstrikes?|air strikes?|drone strikes?|missile strikes?|surgical strikes?|precision strikes?)\b",
    re.I)

_FOREIGN = re.compile(
    r"\b(?:france|french|paris|italy|italian|milan|bologna|rome|germany|german|berlin|britain|british|london|england|"
    r"america|american|washington|trump|canada|canadian|australia|australian|iran|iranian|israel|israeli|gaza|"
    r"palestin\w*|lebanon|syria|iraq|yemen|houthis?|saudi|uae|dubai|qatar|pakistan|pakistani|karachi|lahore|"
    r"islamabad|balochistan|bangladesh|bangladeshi|dhaka|nepal|nepali|kathmandu|sri lanka|lankan|colombo|myanmar|"
    r"china|chinese|beijing|hong kong|taiwan|japan|korea|russia|russian|moscow|ukraine|ukrainian|kenya|nigeria|"
    r"africa|mexico|brazil|argentina|peru|chile|venezuela|serbia|georgia|turkey|indonesia|philippines|thailand|"
    r"maldives|afghanistan|kabul|europe|european)\b|\b(?-i:US|U\.S\.|UK|USA|EU)\b"
    r"|फ्रांस|फ्रान्स|पेरिस|अमेरिका|पाकिस्तान|बांग्लादेश|नेपाल|इजराइल|इस्राइल|ईरान|चीन|रूस|यूक्रेन|ब्रिटेन|लंदन"
    r"|फ्रान्स|अमेरिके|ফ্রান্স|রাশিয়া|ইউক্রেন|ট্রাম্প|আমেরিকা|পাকিস্তান|বাংলাদেশ|ইজরায়েল|ইরান"
    r"|பிரான்ஸ|அமெரிக்க|பாகிஸ்தான|ரஷ்ய|உக்ரைன|இஸ்ரேல|இலங்கை|ఫ్రాన్స్|అమెరికా|పాకిస్తాన్|రష్యా|ఇజ్రాయెల్"
    r"|ಫ್ರಾನ್ಸ್|ಅಮೆರಿಕ|ಪಾಕಿಸ್ತಾನ|ರಷ್ಯಾ|ಇಸ್ರೇಲ್|ഫ്രാൻസ|അമേരിക്ക|പാകിസ്ഥാ|റഷ്യ|യുക്രെയ്|ഇസ്രയേ"
    r"|ફ્રાન્સ|અમેરિકા|પાકિસ્તાન|ਪਾਕਿਸਤਾਨ|ਅਮਰੀਕਾ|ਫਰਾਂਸ|ਕੈਨੇਡਾ", re.I)
_INDIA = re.compile(
    r"\b(?:india|indian|indians|delhi|mumbai|kolkata|chennai|bengaluru|bangalore|hyderabad|pune|ahmedabad|lucknow|"
    r"patna|jaipur|bhopal|srinagar|guwahati|imphal|ranchi|raipur|chandigarh|dehradun|thiruvananthapuram|kochi|"
    r"jantar mantar)\b|भारत|दिल्ली|मणिपुर|मुंबई", re.I)


def is_unrest(title: str, names_indian_state: bool = False) -> bool:
    """True if the headline reports protest or unrest in India (by the rules in the module docstring)."""
    lowered = title.lower()
    found = bool(UNREST_EN.search(title)) or any(p in lowered for p in UNREST_PHRASES)
    if not found:
        return False
    if _NOT_UNREST.search(title):
        # The excluded sense is only a problem when nothing else in the headline says unrest
        if not _strong(title):
            return False
    if _FOREIGN.search(title) and not (names_indian_state or _INDIA.search(title)):
        return False
    return True


_STRONG = re.compile(r"\b(?:protest\w*|agitat\w*|dharnas?|bandhs?|hartals?|curfew|riot\w*|lathi[- ]?charge\w*|"
                     r"tear[- ]?gas|stone[- ]pelting|communal|internet shutdown|prohibitory orders)\b", re.I)


def _strong(title: str) -> bool:
    return bool(_STRONG.search(title)) or any(p in title for p in UNREST_PHRASES)


# Coarse filter (substrings), refined by is_unrest
PREFILTER = ["protest", "agitat", "dharna", "bandh", "hartal", "gherao", "roko", "chakka", "sit-in", "blockade",
             "strike", "stir", "riot", "curfew", "lathi", "tear", "pelting", "pelted", "arson", "torched", "ablaze",
             "mob ", "lynch", "gunfight", "exchange of fire", "communal", "internet", "prohibitory", "section 144",
             "unrest", "uprising", "revolt", "violen", "clash", "firing"] + UNREST_PHRASES

_PREFILTER = [p.lower() for p in PREFILTER]


def _worth_checking(title: str) -> bool:
    lowered = title.lower()
    return any(p in lowered for p in _PREFILTER)


LEVEL_RULES = {
    "big_story_outlets": 3,      # a story counts as big when this many publishers carry it
    "elevated": "3 or more big stories, one story carried by 5+ publishers, or 1.5x the usual share of headlines",
    "high": "6 or more big stories, one story carried by 10+ publishers, or 2x the usual share with 3+ big stories",
}


def level(big_stories: int, top_outlets: int, share: float, baseline: float | None, headlines: int) -> str:
    ratio = share / baseline if baseline else None
    if big_stories >= 6 or top_outlets >= 10 or (ratio and ratio >= 2 and big_stories >= 3):
        return "high"
    if big_stories >= 3 or top_outlets >= 5 or (ratio and ratio >= 1.5 and headlines >= 10):
        return "elevated"
    return "normal"


def summarise(db, hours: int = 24, baseline_days: int = 7, at=None) -> dict:
    """Unrest in the last `hours`: stories ranked by publishers, states named, and the level against the share of
    headlines that reported unrest over the `baseline_days` before."""
    L, M = models.LiveItem, models.LiveMention
    now = at or datetime.datetime.now(datetime.UTC).replace(tzinfo=None)
    since, base_since = now - datetime.timedelta(hours=hours), now - datetime.timedelta(hours=hours, days=baseline_days)
    reporting = L.genre.is_(None)
    # The words are looked for here, not in SQL: 130 ILIKEs per headline took Postgres 2 seconds, this takes milliseconds
    rows = [r for r in db.query(L.id, L.title, L.language, L.published_at, L.source_key, L.url)
            .filter(L.published_at >= base_since, L.published_at < now, reporting) if _worth_checking(r.title)]
    states: dict[int, set[str]] = defaultdict(set)
    for item_id, ref in db.query(M.item_id, M.ref).filter(M.kind == "state", M.item_id.in_([r.id for r in rows])):
        states[item_id].add(ref)
    matched = [r._asdict() for r in rows if is_unrest(r.title, bool(states.get(r.id)))]
    homepages = dict(db.query(models.LiveSource.key, models.LiveSource.homepage))

    def outlet(r):   # GDELT and searches link to many publishers: use the article's site
        source = BY_KEY.get(r["source_key"])
        url = r["url"] if source is None or source.kind != "rss" else (homepages.get(r["source_key"]) or r["url"])
        return urlsplit(url).netloc.removeprefix("www.") or r["source_key"]

    recent = [r for r in matched if r["published_at"] >= since]
    total_recent = db.query(func.count(L.id)).filter(L.published_at >= since, L.published_at < now, reporting).scalar() or 0
    total_base = db.query(func.count(L.id)).filter(L.published_at >= base_since, L.published_at < since, reporting).scalar() or 0
    base_hits = sum(1 for r in matched if r["published_at"] < since)
    share = len(recent) / total_recent if total_recent else 0.0
    # A baseline from a handful of headlines (Raven was off, or just installed) says nothing: leave it out
    baseline = base_hits / total_base if total_base >= 500 else None

    stories = []
    for g in group(recent):
        outlets = {outlet(r) for r in g}
        named = sorted({s for r in g for s in states.get(r["id"], ())})
        stories.append({"ids": [r["id"] for r in g], "lead": representative(g)["id"], "outlets": len(outlets),
                        "latest": max(r["published_at"] for r in g), "states": named})
    stories.sort(key=lambda s: (s["outlets"], s["latest"]), reverse=True)
    big = [s for s in stories if s["outlets"] >= LEVEL_RULES["big_story_outlets"]]
    by_state: dict[str, dict] = {}
    for r in recent:
        for s in states.get(r["id"], ()):
            entry = by_state.setdefault(s, {"state": s, "headlines": 0, "outlets": set()})
            entry["headlines"] += 1
            entry["outlets"].add(outlet(r))
    state_rows = sorted(({"state": e["state"], "headlines": e["headlines"], "outlets": len(e["outlets"])}
                         for e in by_state.values()), key=lambda e: (e["outlets"], e["headlines"]), reverse=True)
    top = stories[0]["outlets"] if stories else 0
    return {
        "hours": hours, "level": level(len(big), top, share, baseline, len(recent)),
        "headlines": len(recent), "all_headlines": total_recent, "share": round(share, 4),
        "baseline_share": round(baseline, 4) if baseline is not None else None, "baseline_days": baseline_days,
        "big_stories": len(big), "top_story_outlets": top, "stories": stories, "states": state_rows,
        "rules": LEVEL_RULES,
    }

