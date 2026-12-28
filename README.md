<div align="center">

# Raven

**Follow the money in Indian politics, from the public record.**

An open-source OSINT dashboard that joins electoral bonds, NGO foreign contributions,
candidate affidavits and parliamentary activity into one searchable, source-linked view.

![Python](https://img.shields.io/badge/python-3.13-blue)
![FastAPI](https://img.shields.io/badge/FastAPI-009688)
![React](https://img.shields.io/badge/React-18-61dafb)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL%20%7C%20SQLite-336791)
![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-green)

</div>

---

## Why Raven

Indian political and foreign-funding data is public but scattered across PDFs, government portals and
volunteer datasets, in inconsistent formats. Raven pulls it into one place, cleans it, and keeps a link
back to the original source on every record.

**One rule:** no figure is generated, estimated or guessed. If a value isn't in a source, Raven shows a gap
(for example *"Unverified"* or *"Purchaser not disclosed"*) instead of filling it in. The
[Sources & Data Quality](#data-quality-and-known-gaps) page reports coverage live.

## Features

| Area | What you get |
|---|---|
| **Live** | Headlines from 68 public feeds: PIB, RBI and SEBI; national, political, state, court and fact-check desks; opinion sections; papers in nine Indian languages (Hindi, Marathi, Gujarati, Punjabi, Bengali, Tamil, Telugu, Kannada, Malayalam); and GDELT. Streamed to the browser as they arrive and tagged with the MPs, Rajya Sabha members, MLAs, parties, bond purchasers and states they name, in English and in Indian scripts. **Top stories** groups headlines that report the same story and ranks stories by how many publishers carry them. **Opinion pieces and party publications** (by the publisher's own section or label, e.g. `/opinion/`; and publications tied to a party, its parent organisation or its leader's family: Organiser, National Herald and Sakshi) are shown in grey and never counted in Top stories or trending, so a view repeated by many columnists does not make a story bigger. Profiles and state panels show "In the news", with how often the person is named today, their rank and which publishers named them; each MP, Rajya Sabha member and MLA is also searched by name on GDELT (MPs daily, MLAs weekly, and whenever their profile is opened), keeping only headlines that name them; the map has a news layer. **People in the news** ranks everyone named most in the last 24 hours: MPs and MLAs by exact name, and anyone else (activists, officials, business people, actors) found automatically in English headlines with spaCy and listed once two or more publishers name them. **Search news about anyone** from the Live tab: matching MPs and MLAs link to their profiles, and Raven's headlines are searched along with a fresh GDELT search for the name. |
| **Follow by RSS** | Any live view (an MP, party, purchaser, state, category, language or search) is also an RSS feed (`/api/v1/live/rss?kind=mp&ref=…`), so you can follow it in any feed reader without an account. |
| **Key facts** | Plain statements computed live from the data (e.g. share of MPs declaring cases, largest bond recipient), each linking to the records behind it. No AI wording. |
| **Electoral bonds** | All 20,384 encashed bonds (12 Apr 2019 – 24 Jan 2024), joined to purchasers on the unique bond number. Search, filter by party, year or purchaser, export CSV. |
| **Purchaser profiles** | Each company's total, the parties it funded, monthly encashments, and every spelling SBI printed for the name. Optional sourced events (court orders, raids, contract awards) can be shown on the same timeline. |
| **Candidate affidavits** | Every Lok Sabha 2024 candidate (with winners marked) and every MLA elected in each state's latest assembly election, from MyNeta: declared assets, liabilities, pending cases, education. Per-state totals drive the map. |
| **Declared-asset change** | Members who stood again, affidavit vs affidavit (MyNeta): 289 MPs (2019 → 2024) and 2,300+ MLAs across 25 assemblies; sortable by ₹ or % change, filter by result; shown on MP profiles. |
| **NGO foreign funding** | About 25,000 NGOs and 87,000 annual FCRA returns (FY2016-17 to FY2020-21), with sector breakdowns, flows and year-over-year increases. |
| **Latest in Parliament** | The latest session of both houses read directly from sansad.in: its dates, how many questions each house asked and about which ministries, who asked the most, the newest answers, and the bills introduced, passed and made law. |
| **Bills** | Every bill introduced in either house since the 18th Lok Sabha first sat (June 2024): government and private members' bills, how far each has got (passed by each house, assented, Act number) and its text on sansad.in. Filter by stage, type and house; CSV export. |
| **Parliament activity** | Attendance, debates, questions and private member bills for the 18th Lok Sabha, plus per-state views. |
| **Questions in both houses** | Every Lok Sabha question since 2009 (15th–18th Lok Sabha; the current one read from sansad.in up to its latest session) and every Rajya Sabha question since 2009, searchable by words, ministry and member, each linked to the official answer PDF. MP and Rajya Sabha profiles list each member's questions. Purchaser profiles list Lok Sabha questions whose titles name the company. |
| **Seat map** | All 543 Lok Sabha seats coloured by winning party, winner's declared cases, assets, or number of candidates; click a seat for its MP. Official state outlines on top. |
| **State map** | Five layers (candidate assets, candidates declaring cases, MLAs declaring cases, NGO foreign funding, headlines in the last 24 hours). Click a state to see its Lok Sabha candidates, MLAs, NGOs and MPs side by side. |
| **AI brief** | A short weekly summary. The model is given only the database figures and told to use nothing else, and the exact input is shown next to the text so you can check it. |
| **Candidate & MLA profiles** | Every candidate and elected MLA: affidavit, change since their previous affidavit, everyone else who stood in the seat, and a link to the Parliament record for MPs. |
| **Rajya Sabha** | All 243 sitting members from sansad.in (party, state, term, ministers), on party profiles, the scoreboard, state panels and search, each with a profile and "In the news". Contact details in the source are not stored. |
| **MP profiles** | Each Lok Sabha MP's 2024 affidavit next to their parliamentary record across terms (15th-18th Lok Sabha, linked only when seat, state and name all match): attendance, debates, questions by ministry, bills. |
| **Party scoreboard** | Every party side by side: bonds received, MPs won in 2024, MLAs elected, share of candidates and MLAs declaring cases, average MP assets. Sortable. |
| **Party profiles** | For each party: bonds received by year and top purchasers, MPs won in 2024, MLAs elected by state, share of candidates declaring cases, and MP attendance. |
| **Search everything** | Press `/` to search purchasers (including raw SBI spellings), candidates, MLAs, NGOs, MPs and questions at once. |
| **Shareable links & embeds** | The URL records the open tab, state, purchaser, party, MP or NGO. The flows chart, Key facts and map have an **Embed** button that copies an `<iframe>` for articles. |
| **Open data releases** | A manually run GitHub Action rebuilds the database from source and publishes its tables as gzipped CSV with a manifest of row counts, checksums and sources ([Releases](https://github.com/kart747/Raven/releases)). MyNeta/ADR affidavit data is not included. Locally: `python -m app.cli export-release`. |
| **Data quality** | Live report of match rates, gaps and last-loaded times for every dataset. |

## Data sources

| Dataset | Source | How it is loaded |
|---|---|---|
| Electoral bonds | SBI disclosure to the Election Commission, 21 Mar 2024 ([cvrajeesh/electoral-bond-data](https://github.com/cvrajeesh/electoral-bond-data)) | Local clone |
| FCRA foreign contributions | MHA annual returns ([mkonchady/fcra](https://github.com/mkonchady/fcra)) | Local clone |
| Candidate affidavits (Lok Sabha 2024 and all 31 state/UT assemblies) | [MyNeta](https://myneta.info/) (ADR) | Scraped, rate-limited, cached |
| MP activity, private member bills, and Lok Sabha questions 2009–2024 (ODbL-1.0) | [Vonter/india-representatives-activity](https://github.com/Vonter/india-representatives-activity), from sansad.in; its latest update ends 20 Dec 2024, so later attendance and debates are not counted yet | Downloaded on import |
| Current Lok Sabha questions, Rajya Sabha questions (since 2009), bills (since June 2024), session dates | [sansad.in](https://sansad.in/) questions, legislation and calendar APIs; Rajya Sabha questions from rsdoc.nic.in, which [sansad.in/rs/questions](https://sansad.in/rs/questions/questions-and-answers) reads | Fetched on import (`ingest-parliament`), one request at a time; settled sessions cached. Members are linked through sansad.in's member list, whose contact and family details are dropped |
| Live headlines | 68 publishers' own RSS feeds (PIB, RBI, SEBI, national and state papers, TV news sites, opinion sections, Organiser and National Herald, Bar & Bench, fact-checkers, BBC Indian-language services, Amar Ujala, Dainik Bhaskar, Sakal, Dinamani, Sakshi, Prajavani, Mathrubhumi and more) and the [GDELT DOC 2.0 API](https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/); full list in [`backend/app/live/sources.py`](backend/app/live/sources.py) | Polled (robots.txt honoured, conditional requests, one request at a time per publisher, back-off). Each MP, Rajya Sabha member and MLA is also searched on GDELT by name, one request at a time within GDELT's rate limit. Only headline, link and time are stored; kept 60 days |
| Rajya Sabha members | [sansad.in](https://sansad.in/rs/members) member list (sitting members) | Fetched on import (`ingest-rajya-sabha`); addresses and phone numbers are dropped |
| Lok Sabha seat boundaries | [DataMeet `india_pc_2019_simplified`](https://github.com/datameet/maps/tree/master/parliamentary-constituencies) (CC0), 2008 delimitation; Assam and J&K seats were redrawn later and are flagged | Bundled (`frontend/public/india-pc.geojson`, rebuilt with `python -m app.cli build-seat-map`) |
| State boundaries (map) | [DataMeet `States/Admin2`](https://github.com/datameet/maps/tree/master/States) (MIT), updated to the Survey of India map incl. Ladakh and J&K | Bundled (`frontend/public/india.geojson`) |
| Optional: FCRA status, purchaser industry and events | Your own sourced CSVs, see [data/README.md](data/README.md) | `data/*.csv` |

Each source keeps its own licence. Raven stores derived records, not copies of the source repositories.

## Quick start

You need Python 3.13+, Node 20+, and git. For a short walkthrough, including troubleshooting, see [HOW_TO_RUN.md](HOW_TO_RUN.md).

```bash
git clone https://github.com/kart747/Raven.git && cd Raven

# 1. Source datasets (not included in this repo)
git clone https://github.com/cvrajeesh/electoral-bond-data cvrajeesh_repo
git clone https://github.com/mkonchady/fcra fcra_repo

# 2. Backend
cd backend
python -m venv venv
venv/bin/pip install -r requirements.txt
cp .env.example .env                       # optional: add GROQ_API_KEY for the AI brief
venv/bin/python -m app.cli ingest-all      # loads everything (~15-20 min, mostly the MyNeta scrape)
venv/bin/python run.py                     # API on http://127.0.0.1:8000/docs

# 3. Frontend (new terminal)
cd frontend
npm install
cp .env.example .env
npm run dev                                # UI on http://localhost:5173
```

To load one dataset at a time:

```bash
python -m app.cli seed                # party reference list
python -m app.cli ingest-bonds        # electoral bonds
python -m app.cli ingest-fcra         # NGO foreign contributions
python -m app.cli ingest-candidates   # Lok Sabha 2024 affidavits (slow first run, cached after)
python -m app.cli ingest-assemblies   # MLAs elected in each state's latest assembly election
python -m app.cli ingest-legislative  # Lok Sabha activity and bills
python -m app.cli ingest-rajya-sabha  # sitting Rajya Sabha members (sansad.in)
python -m app.cli ingest-questions    # Lok Sabha questions since 2009 + purchaser name matches
python -m app.cli ingest-parliament   # latest from sansad.in: both houses' questions, bills, session dates
python -m app.cli ingest-events       # sourced purchaser events
python -m app.cli brief               # regenerate the AI brief
python -m app.cli ingest-fcra-status LIST.xlsx --status Cancelled --source-url URL
python -m app.cli export-release      # CSV + manifest bundle in data/releases/
python -m app.cli live-poll           # fetch every live feed once (the API also polls every 2 minutes)
python -m app.cli live-worker         # poll live feeds in a separate process (then set LIVE_ENABLED=0)
```

### Docker (Postgres)

```bash
cp backend/.env.example backend/.env
docker compose up -d --build
docker compose run --rm ingest         # first data load
```

UI at http://localhost:8080, API docs at http://localhost:8000/docs. Set `POSTGRES_PASSWORD` in your
environment before exposing this anywhere.

### Production

A ready-to-run setup with automatic HTTPS (Caddy), Postgres, rate limiting and security headers is in
[`docker-compose.prod.yml`](docker-compose.prod.yml). See [deploy/DEPLOY.md](deploy/DEPLOY.md).

## Configuration

Set in `backend/.env` (see `.env.example`):

| Variable | Purpose |
|---|---|
| `GROQ_API_KEY` | Enables the weekly AI brief. Without it the brief is simply unavailable. |
| `GROQ_MODEL` | Model used for the brief (default `openai/gpt-oss-120b`). |
| `ADMIN_API_KEY` | Enables the admin import endpoint, sent as an `X-Admin-Key` header. Off when unset. |
| `ALLOWED_ORIGINS` | Comma-separated browser origins allowed to call the API. |
| `DATABASE_URL` | Postgres URL. Empty means a local SQLite file. |
| `ENABLE_SCHEDULED_INGEST` | `1` re-imports Lok Sabha activity weekly, and the latest Parliament sessions from sansad.in daily, inside the API process. |
| `RATE_LIMIT_PER_MINUTE` | Per-IP limit on `/api` requests (0 = off). |
| `LIVE_ENABLED` | `1` (default) polls live feeds inside the API process. Set `0` when a separate `python -m app.cli live-worker` does it. |
| `LIVE_RETENTION_DAYS` | How long live headlines are kept (default 60). |

Frontend: `VITE_API_URL` points the UI at the API.

## How it works

```
 cvrajeesh_repo ─┐
 fcra_repo ──────┤                    ┌──────────────┐     ┌────────────────┐
 MyNeta (HTML) ──┼─► app/import_*.py ─►  SQLite or   ├─►   │ FastAPI        │ ─► React + Vite
 Vonter CSVs ────┤   (cleaning,       │  Postgres    │     │ /api/v1/...    │    (TanStack Query,
 data/*.csv ─────┘    matching)       └──────────────┘     └────────────────┘     Recharts, Leaflet)
```

- **Bond matching:** bonds are joined on prefix + serial number, which gives an exact purchaser-to-party link.
- **Name merging:** SBI printed purchaser names inconsistently (`VEDANTA LTD` / `VEDANTA LIMITED`, names cut at 35 characters). Spellings are merged only when they differ in spacing, punctuation, "&"/"AND", the legal suffix, or truncation. Individuals and their HUFs are never merged, and every raw spelling is kept.
- **Fiscal years** use the April–March start year everywhere (FY2019 = Apr 2019 – Mar 2020).
- **States** use one canonical list so filters, imports and the map agree.
- **Live layer** (`app/live/`): a catalogue of feeds, each with its own interval; a poller that checks robots.txt, sends
  conditional requests, backs off on errors and stores only headline, link and time; a tagger that links headlines to
  Raven's MPs, parties, purchasers and states by exact name; a story grouper (`/api/v1/live/stories`); and a
  server-sent-events stream (`/api/v1/live/stream`) that pushes new rows to open browsers.

### Prior art

The live layer borrows ideas from open-source monitoring dashboards, mainly the feed catalogue with per-feed health of
[World Monitor](https://github.com/koala73/worldmonitor) (AGPL-3.0). Other projects worth knowing:
[GDELT](https://www.gdeltproject.org/) (global news events, used here),
[IRONSIGHT](https://www.blog.brightcoding.dev/2026/06/25/ironsight-the-free-osint-dashboard-exposing-middle-east-intel-in-real-time) (MIT)
and [Osiris](https://cloudnews.tech/osiris-brings-real-time-osint-to-github-but-also-sparks-a-security-debate/) (MIT).
Raven differs in linking each headline to the public records it already holds, and in not collecting social media.

Layout:

```
backend/app/        importers, API (main.py), queries (crud.py), entity resolution, CLI
backend/tests/      importer and parsing tests
frontend/src/       React app: components/, lib/queries.js (data hooks), api.js
data/               optional hand-curated, source-cited CSVs
docker-compose.yml  Postgres + API + web
```

## Corrections

Raven names real people and organisations. Inclusion is not an allegation of wrongdoing, and declared criminal cases
are pending cases, not convictions. To correct a record or make a right-of-reply request, email
ravenosint.contact@gmail.com; we aim to respond within 7 days. You can also open a
[public correction issue](https://github.com/kart747/Raven/issues/new?template=data-correction.yml). Set
`VITE_CORRECTIONS_EMAIL` in `frontend/.env` so the site shows the same address.

## Data quality and known gaps

- About 10% of encashed bonds (≈ ₹870 Cr) were bought before 12 Apr 2019, and the disclosure names no purchaser for them. They show as *"Purchaser not disclosed"*.
- Bond data has no state field, so state views show national party totals.
- NGO **registration status** is not in the FCRA returns data. It shows *"Unverified"* until you load an official MHA list.
- NGO **sector** is inferred from the organisation's name with whole-word keyword rules and can be wrong for individual NGOs. There is no religion-based category. After changing the rules, `scripts/reclassify_ngo_sectors.py` re-labels an existing database (dry run by default).
- Purchaser **industry** is empty until you add a sourced `data/donor_industry.csv`.
- Candidate figures are self-declared. **"Criminal cases" are pending cases declared in the affidavit, not convictions.**
- A date overlap between a bond and an event is **not** evidence of a connection, and the UI says so.
- Questions of the current Lok Sabha and private members' bills are linked to MP profiles through sansad.in's member number and seat, and only when the names also agree; Data quality reports how many askers aren't linked. Rajya Sabha questions carry sansad.in's member number, so they link exactly, but only sitting members have profiles. Bills introduced before June 2024 are not included yet.
- Question-to-company links are exact matches of a company's distinctive name in the question *title* only. Single-word names, generic names and individuals are never matched, so some real mentions are missed by design.
- Lok Sabha by-elections (e.g. Wayanad and Nanded, Nov 2024) are kept as separate elections; Lok Sabha 2024 statistics use the 543 general-election seats.
- Lok Sabha 2024 includes every candidate MyNeta analysed. About 580 of them don't appear on MyNeta's constituency lists and MyNeta gives no reason; they are included (as in ADR's published totals) and never marked as winners.
- Top stories are grouped automatically by the words headlines share (rarer words count more; at least two must match). A story can be split in two or joined with a related one; the page says so.
- Live headlines are not checked for accuracy; they are what each publisher published. PIB's feed has no times, so PIB items show when Raven first saw them; SEBI's gives dates only, which are shown as dates. Tags are exact name matches in the headline only; Indian-language tags come from a curated list (`app/live/aliases.py`), so they cover parties, states and well-known MPs, not every MP. The map's news layer reflects which publishers Raven follows as well as events.
- SEBI debt-recovery orders and RTI appeals are left out of the live feed (they concern private individuals), and PAN numbers are removed from every headline.
- MyNeta's paginated lists skip rows, so Lok Sabha candidates are read constituency by constituency and MLAs are checked against MyNeta's published totals; each import reports any shortfall.

## Roadmap

Raven is growing into an open, source-linked knowledge graph of money and power in Indian public life:
state assemblies, election results, electoral trusts, government contracts, regulator orders and more.
See [ROADMAP.md](ROADMAP.md) for the plan and the datasets that need contributors.

## Using the data

Data releases (gzipped CSV per table + `manifest.json`), when published, are on the
[Releases](https://github.com/kart747/Raven/releases) page. [`examples/quickstart.py`](examples/quickstart.py)
answers a few questions from a release using only the Python standard library:

```bash
python examples/quickstart.py path/to/raven-YYYY-MM-DD
```

Releases leave out everything collected from MyNeta/ADR (candidate affidavits, asset comparisons and party labels
found only there), because their terms need written consent for automated collection. See
[myneta.info](https://myneta.info/) for that data.

## Development

```bash
cd backend && venv/bin/python -m pytest      # importer and parsing tests
cd frontend && npm run build                 # production build
```

Contributions that add a **sourced** dataset are especially welcome. [CONTRIBUTING.md](CONTRIBUTING.md)
walks through adding one. Please don't add placeholder or estimated values for real people or organisations.

## Corrections

This site names real people and organisations. If you find an error, please open an issue with a link to the
official source showing the correct value, and it will be fixed promptly.

## Licence

[GNU AGPL-3.0](LICENSE). You can use, study, modify and share Raven. If you run a modified version as a public
service, you must publish your changes under the same licence, so improvements stay open.

Data imported from third-party sources remains under each source's own terms.
