"""Canonical party reference data shared by the seeder and importers."""

# Internal party ID -> display name
PARTIES_MASTER: dict[str, str] = {
    "BJP":    "Bharatiya Janata Party",
    "INC":    "Indian National Congress",
    "AITC":   "All India Trinamool Congress",
    "BRS":    "Bharat Rashtra Samithi",
    "DMK":    "Dravida Munnetra Kazhagam",
    "YSRCP":  "YSR Congress Party",
    "TDP":    "Telugu Desam Party",
    "SHS":    "Shiv Sena",
    "AAP":    "Aam Aadmi Party",
    "NCP":    "Nationalist Congress Party",
    "SAD":    "Shiromani Akali Dal",
    "BJD":    "Biju Janata Dal",
    "RJD":    "Rashtriya Janata Dal",
    "JDS":    "Janata Dal (Secular)",
    "SKM":    "Sikkim Krantikari Morcha",
    "JSP":    "Janasena Party",
    "SP":     "Samajwadi Party",
    "JDU":    "Janata Dal (United)",
    "JMM":    "Jharkhand Mukti Morcha",
    "AIADMK": "All India Anna Dravida Munnetra Kazhagam",
    "SDF":    "Sikkim Democratic Front",
    "MGP":    "Maharashtrawadi Gomantak Party",
    "JKNC":   "Jammu and Kashmir National Conference",
    "GFP":    "Goa Forward Party",
    "AIMIM":  "All India Majlis-E-Ittehadul Muslimeen",
    "RSP":    "Revolutionary Socialist Party",
    "BSP":    "Bahujan Samaj Party",
    "SS(UBT)": "Shiv Sena (Uddhav Balasaheb Thackeray)",
    "NCP(SP)": "Nationalist Congress Party – Sharadchandra Pawar",
    "LJPR":   "Lok Janshakti Party (Ram Vilas)",
    "ZPM":    "Zoram People's Movement",
    "IUML":   "Indian Union Muslim League",
    "AGP":    "Asom Gana Parishad",
    "RLD":    "Rashtriya Lok Dal",
    "UPPL":   "United Peoples Party (Liberal)",
    "KC":     "Kerala Congress",
    "KC(M)":  "Kerala Congress (M)",
    "CPI(M)": "Communist Party of India (Marxist)",
    "CPI(ML)(L)": "Communist Party of India (Marxist–Leninist) Liberation",
    "NPP":    "National People's Party",
    "NDPP":   "Nationalist Democratic Progressive Party",
    "UDP":    "United Democratic Party",
    "MNF":    "Mizo National Front",
    "NPF":    "Naga People's Front",
    "AJSU":   "AJSU Party",
    "ADAL":   "Apna Dal (Soneylal)",
    "BAP":    "Bharat Adivasi Party",
    "HAMS":   "Hindustani Awam Morcha (Secular)",
    "MDMK":   "Marumalarchi Dravida Munnetra Kazhagam",
    "RLP":    "Rashtriya Loktantrik Party",
    "VCK":    "Viduthalai Chiruthaigal Katchi",
    "VPP":    "Voice of the People Party",
}

# One party under several labels: MyNeta spells some names differently from one election to the next, and sansad.in
# uses short codes. Exact spellings of the same party only; post-split factions and rival Kerala Congress groups
# keep their own ids. Importers file these labels under the id; seed.unify_party_ids() fixes older databases.
SAME_PARTY: dict[str, str] = {
    "Janata Dal (Secular)": "JDS",
    "Lok Janshakti Party (Ram Vilas)": "LJPR",
    "Lok Janshakti Party(Ram Vilas)": "LJPR",
    "Zoram People's Movement": "ZPM",
    "Zoram People’s Movement": "ZPM",
    "Zoram Peoples Movement": "ZPM",
    "Indian Union Muslim League": "IUML",
    "Asom Gana Parishad": "AGP",
    "Rashtriya Lok Dal": "RLD",
    "United Peoples Party, Liberal": "UPPL",
    "Kerala Congress": "KC",
    "Kerala Congress (M)": "KC(M)",
    "AJSU Party": "AJSU",
    "Apna Dal (Soneylal)": "ADAL",
    "Bharat Adivasi Party": "BAP",
    "Hindustani Awam Morcha (Secular)": "HAMS",
    "Marumalarchi Dravida Munnetra Kazhagam": "MDMK",
    "Rashtriya Loktantrik Party": "RLP",
    "Viduthalai Chiruthaigal Katchi": "VCK",
    "Voice of the People Party": "VPP",
    "All India Majlis-E-Ittehadul Muslimeen": "AIMIM",
    "Janasena Party": "JSP",
    "Revolutionary Socialist Party": "RSP",
    "Shiv Sena": "SHS",
    "SSUBT": "SS(UBT)",
    "Sikkim Democratic Front": "SDF",
    "Sikkim Krantikari Morcha": "SKM",
    "CPM": "CPI(M)",
    "Mizo National Front": "MNF",
    "Nationalist Democratic Progressive Party": "NDPP",
    "United Democratic Party": "UDP",
}

# Party account names as they appear in the SBI/ECI redemption disclosure -> party ID.
# Lookups should go through normalize_party_name() so spacing variants still match.
_DISCLOSURE_NAME_TO_ID: dict[str, str] = {
    "BHARATIYA JANATA PARTY":                                     "BJP",
    "BHARTIYA JANTA PARTY":                                       "BJP",
    "PRESIDENT, ALL INDIA CONGRESS COMMITTEE":                    "INC",
    "ALL INDIA TRINAMOOL CONGRESS":                               "AITC",
    "BHARAT RASHTRA SAMITHI":                                     "BRS",
    "BIJU JANATA DAL":                                            "BJD",
    "DRAVIDA MUNNETRA KAZHAGAM (DMK)":                            "DMK",
    "DMK PARTY IN PARLIAMENT":                                    "DMK",
    "YSR CONGRESS PARTY (YUVAJANA SRAMIKA RYTHU CONGRESS PARTY)": "YSRCP",
    "TELUGU DESAM PARTY":                                         "TDP",
    "SHIVSENA":                                                   "SHS",
    "SHIVSENA (POLITICAL PARTY)":                                 "SHS",
    "RASHTRIYA JANTA DAL":                                        "RJD",
    "RASTRIYA JANTA DAL":                                         "RJD",
    "AAM AADMI PARTY":                                            "AAP",
    "JANATA DAL ( SECULAR )":                                     "JDS",
    "SIKKIM KRANTIKARI MORCHA":                                   "SKM",
    "NATIONALIST CONGRESS PARTY MAHARASHTRA PRADESH":             "NCP",
    "NATIONALIST CONGRESS PARTY PARLIAMENT OF":                   "NCP",
    "JANASENA PARTY":                                             "JSP",
    "ADYAKSHA SAMAJVADI PARTY":                                   "SP",
    "BIHAR PRADESH JANTA DAL(UNITED)":                            "JDU",
    "JHARKHAND MUKTI MORCHA":                                     "JMM",
    "SHIROMANI AKALI DAL":                                        "SAD",
    "ALL INDIA ANNA DRAVIDA MUNNETRA KAZHAGAM":                   "AIADMK",
    "SIKKIM DEMOCRATIC FRONT":                                    "SDF",
    "MAHARASHTRAWADI GOMNTAK PARTY":                              "MGP",
    "JAMMU AND KASHMIR NATIONAL CONFERENCE":                      "JKNC",
    "GOA FORWARD PARTY":                                          "GFP",
}


def normalize_party_name(raw: str) -> str:
    return " ".join(raw.upper().split())


PARTY_NAME_TO_ID: dict[str, str] = {
    normalize_party_name(name): pid for name, pid in _DISCLOSURE_NAME_TO_ID.items()
}


def party_id_for(raw_name: str) -> str | None:
    return PARTY_NAME_TO_ID.get(normalize_party_name(raw_name))
