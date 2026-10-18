"""
Topics a headline can be filtered by, matched on words in the title (not tagged, so nothing is stored).

parliament: India's Parliament — the Lok Sabha, the Rajya Sabha, sessions, committees, MPs' business — in English and
the Indian languages Raven reads. Headlines about other countries' parliaments ("Parliament Square", "Nepal
parliament") are left out. A title match is not perfect: a headline can mention Parliament in passing.
"""
from sqlalchemy import and_, not_, or_

PARLIAMENT_PHRASES = [
    # English
    "parliament", "lok sabha", "rajya sabha", "sansad", "monsoon session", "winter session", "budget session",
    "special session", "question hour", "zero hour", "om birla", "jpc", "joint committee", "privilege motion",
    "no-confidence motion", "bill passed", "passes bill", "standing committee",
    # Hindi, Marathi
    "संसद", "लोकसभा", "लोकसभे", "राज्यसभा", "राज्यसभे", "लोक सभा", "राज्य सभा",
    # Gujarati, Punjabi, Bengali
    "સંસદ", "લોકસભા", "રાજ્યસભા", "ਸੰਸਦ", "ਲੋਕ ਸਭਾ", "ਰਾਜ ਸਭਾ", "সংসদ", "লোকসভা", "রাজ্যসভা",
    # Tamil, Telugu, Kannada, Malayalam
    "நாடாளுமன்ற", "மக்களவை", "மாநிலங்களவை", "పార్లమెంట", "లోక్‌సభ", "లోక్ సభ", "రాజ్యసభ",
    "ಸಂಸತ್", "ಲೋಕಸಭ", "ರಾಜ್ಯಸಭ", "പാർലമെന്റ", "ലോക്സഭ", "ലോക്‌സഭ", "രാജ്യസഭ",
]

_FOREIGN = ["pakistan", "nepal", "bangladesh", "sri lanka", "uk", "british", "britain", "european", "israel", "iran",
            "japan", "canada", "australia", "france", "germany", "ukraine", "russia", "maldives", "bhutan",
            "afghanistan", "myanmar", "us", "eu", "scottish", "turkey", "thai", "south korea", "georgia"]
# Youth, mock and children's parliaments are school and college events
_MOCK = ["youth parliament", "mock parliament", "student parliament", "युवा संसद", "बाल संसद", "छात्र संसद",
         "ಯುವ ಸಂಸತ್", "ಮಕ್ಕಳ ಸಂಸತ್", "युवा संसदे", "யுவ நாடாளுமன்ற", "യുവജന പാർലമെന്റ", "യുവ പാർലമെന്റ"]
PARLIAMENT_EXCLUDE = ["parliament square", "parliament hill"] + _MOCK + [f"{c} parliament" for c in _FOREIGN] \
    + [f"{c}'s parliament" for c in _FOREIGN] + [f"{c}’s parliament" for c in _FOREIGN]

TOPICS = {"parliament": (PARLIAMENT_PHRASES, PARLIAMENT_EXCLUDE)}


def topic_condition(column, topic: str):
    """SQL condition on a title column for a topic, or None for an unknown topic."""
    if topic not in TOPICS:
        return None
    phrases, exclude = TOPICS[topic]
    return and_(or_(*[column.ilike(f"%{p}%") for p in phrases]),
                not_(or_(*[column.ilike(f"%{p}%") for p in exclude])))


def matches(title: str, topic: str) -> bool:
    """The same test in Python (for headlines arriving on the stream)."""
    phrases, exclude = TOPICS[topic]
    t = title.lower()
    return any(p in t for p in phrases) and not any(p in t for p in exclude)
