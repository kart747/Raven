# Deploying Raven

One small Linux server runs everything: Caddy (HTTPS and the UI), the API, and Postgres.
Only ports 80 and 443 are open; the API and database are reachable only inside Docker.

## 1. Server

Any VPS with 2 GB RAM and 20 GB disk is enough (Hetzner, DigitalOcean, AWS Lightsail and similar).

```bash
# Ubuntu: install Docker and the compose plugin
curl -fsSL https://get.docker.com | sh
```

Point a DNS **A record** for your domain (e.g. `raven.example.org`) at the server's IP.
Caddy fetches the HTTPS certificate automatically once the domain resolves.

### Free: Oracle Cloud "Always Free"

Raven needs a machine that is always on (it polls the news every few minutes) with a disk that persists, so
free tiers that sleep when idle or wipe the disk (Render, Koyeb, Hugging Face Spaces) don't fit, and static hosts
(Cloudflare Pages, Netlify, Vercel) can serve only the UI. Oracle Cloud's Always Free tier runs all of Raven:

1. Create an Oracle Cloud account. It asks for a card to verify you; Always Free resources are not charged.
   Pick a home region near your readers (India West (Mumbai) or India South (Hyderabad)).
2. Create a VM: shape **VM.Standard.A1.Flex** (Ampere, ARM) with 2 OCPU and 12 GB RAM, image **Ubuntu 24.04**,
   boot volume 50 GB. If it reports no capacity, try another availability domain or try again later.
3. Open ports 80 and 443: add ingress rules for them to the subnet's security list, and on the VM
   (Oracle's Ubuntu image blocks them in iptables):
   ```bash
   sudo iptables -I INPUT 6 -p tcp -m multiport --dports 80,443 -j ACCEPT && sudo netfilter-persistent save
   ```
4. No domain? A free [DuckDNS](https://www.duckdns.org) subdomain works: point `yourname.duckdns.org` at the VM's
   public IP and use it as `DOMAIN` below.
5. Continue with steps 2 and 3 below; every image Raven uses builds on ARM.

Oracle may reclaim an Always Free VM that stays mostly idle for a week (CPU, network and memory use under 20%), and
Raven usually is. Upgrading the account to Pay As You Go keeps the same free allowance and stops reclaiming; you are
charged only for resources beyond the free limits.

## 2. Code and source data

```bash
git clone https://github.com/kart747/Raven.git && cd Raven
git clone https://github.com/cvrajeesh/electoral-bond-data cvrajeesh_repo
git clone https://github.com/mkonchady/fcra fcra_repo

cp backend/.env.example backend/.env
```

Edit `backend/.env`:

- `GROQ_API_KEY`: optional, enables the weekly AI brief
- `ADMIN_API_KEY`: a long random string if you want the admin import endpoint, otherwise leave it empty

## 3. Start

```bash
export DOMAIN=raven.example.org
export POSTGRES_PASSWORD="$(openssl rand -hex 24)"   # keep this somewhere safe

docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml run --rm ingest     # first data load
```

The first load takes a while, mostly the rate-limited MyNeta pages; they are cached in
`backend/data_cache/`, so later runs are quick. Copying an existing `backend/data_cache/` to the
server first skips almost all of it.

Open `https://raven.example.org`.

## What is configured for you

| Concern | How |
|---|---|
| HTTPS | Caddy, automatic certificates, HTTP redirects to HTTPS |
| Same-origin API | Caddy proxies `/api`, `/docs` and `/openapi.json`, so no CORS setup is needed |
| Security headers | HSTS, `nosniff`, strict referrer policy; framing allowed so embeds work (no cookies or logins exist to protect) |
| Rate limiting | 120 API requests per minute per IP (`RATE_LIMIT_PER_MINUTE`) |
| Database | Postgres on a Docker volume, never exposed to the internet |
| Freshness | Lok Sabha activity re-imported weekly; AI brief regenerated weekly |
| Live headlines | The `live` service polls the feeds every few minutes (robots.txt honoured, conditional requests, back-off); the API streams new rows to browsers. Set `LIVE_RETENTION_DAYS` to change how long headlines are kept (default 60). |

## Updating

```bash
git pull
docker compose -f docker-compose.prod.yml up -d --build
```

Re-run a single dataset at any time, for example:

```bash
docker compose -f docker-compose.prod.yml run --rm ingest python -m app.cli ingest-questions
```

## Backups

```bash
docker compose -f docker-compose.prod.yml exec db pg_dump -U raven raven | gzip > raven-$(date +%F).sql.gz
```

Everything can also be rebuilt from source with `ingest-all`, so the database is replaceable;
`data/*.csv` (your sourced corrections and events) is the part worth backing up separately.

## Before going public

- Read the "Data quality and known gaps" section of the README; those caveats are shown in the UI.
- Make sure "Report an error" links to an issue tracker you watch.
- Raven names real people and organisations. Handle correction requests quickly and publicly.
