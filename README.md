# Weather-Aware Truck Routing

A React + Django app that helps a truck driver pick the safest route for a
trip, based on forecast weather and load weight. The driver enters origin,
destination, departure time, and load weight; the app proposes up to 3
routes, samples weather at checkpoints along each (at a driver-selectable
10/25/50 mile interval, using the truck's ETA at each checkpoint), classifies
risk per the brief's wind/rain/snow + load-escalation rules, and recommends
the route with the fewest severe miles, fewest high miles, lowest average
risk, and shortest travel time — in that order. Routes, checkpoints, and a
0–48h weather heatmap are rendered on a Mapbox map.

**[`DECISIONS.md`](DECISIONS.md)** records every significant decision made
while building this — architecture and tech choices and why alternatives
were rejected, security decisions, how ambiguities in the brief were
resolved, bugs found during the build (including via a live review against
the real Mapbox/Open-Meteo APIs) and how they were fixed, and why the repo
is structured the way it is. Read that first for the "why" behind anything
below.

## Architecture at a glance

- **Backend** (`backend/`): Django + DRF, one stateless `/api/search/`
  endpoint. Risk classification, checkpoint generation, and route ranking
  are pure, TDD'd Python modules (`trip/risk.py`, `trip/checkpoints.py`,
  `trip/recommendation.py`). Routing/geocoding (Mapbox) and weather
  (Open-Meteo) sit behind small provider interfaces with fakes for testing.
  The only persisted table is `WeatherCache`, deduping repeated weather
  lookups across overlapping checkpoints.
- **Frontend** (`frontend/`): Vite + React + TypeScript. Mapbox GL JS
  (via `react-map-gl`) renders routes, risk-colored checkpoints, and a
  weather heatmap with a 0–48h forecast slider.

## Local setup

### Backend

```bash
cd backend
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env   # fill in MAPBOX_API_TOKEN, DJANGO_SECRET_KEY, etc.
createdb weather_truck_routing   # or point DATABASE_URL at an existing Postgres
set -a && source .env && set +a
python manage.py migrate
python manage.py runserver
```

Run the backend tests: `DJANGO_SECRET_KEY=test-secret-key-for-tests pytest .`
Lint: `ruff check .`

### Frontend

```bash
cd frontend
npm install
cp .env.example .env   # fill in VITE_MAPBOX_TOKEN, set VITE_API_BASE_URL to the backend URL
npm run dev
```

Run the frontend tests: `npx vitest run`
Typecheck: `npx tsc --noEmit` · Lint: `npx eslint src` · Build: `npm run build`

## Deployment

Both platforms are connected directly to this GitHub repo and auto-deploy
on every push to `develop` (the repo's default branch, and the only
branch either platform watches) — there is no GitHub Actions workflow
involved in deployment; `.github/workflows/ci.yml` only runs tests/lint
and is unrelated to the deploy pipeline.

**`main` is never deployed.** Per this repo's branching strategy (see
`DECISIONS.md` §9), `main` is kept deliberately empty — all real history
lives on `develop` and feature branches merged into it. Both platforms
are configured to watch `develop`, not `main`; Vercel in particular
defaults new projects to `main`, so this had to be set explicitly
(Project → Settings → Git → Production Branch, despite the label —
it's the branch that deploys, not a statement about this repo's
environment naming) rather than relying on the platform default.

- **Backend → Render**, via `render.yaml` (Django web service, free plan,
  `rootDir: backend`, plus a managed free Postgres database). Render
  watches the `develop` branch and redeploys automatically on every push.
  `healthCheckPath: /api/health/` tells Render when a new deploy is
  actually ready before cutting traffic over, and lets it detect and
  restart an unhealthy instance.
- **Frontend → Vercel**, serving the Vite build with security headers and
  an SPA rewrite set in `frontend/vercel.json`. The Vercel project is
  connected to this GitHub repo (Project → Settings → Git, Root Directory
  set to `frontend` since this is a monorepo) and redeploys automatically
  on every push to `develop`.

**Free-tier trade-offs (accepted for this assessment):**
- Render's free instance cold-starts (~30s) after idling — worth a
  mention if the Loom demo hits a slow first load.
- Render's free instance tier has no SSH access to the running service
  (that's a paid-tier feature) — not needed here since this is a
  stateless API with no local file state to inspect, and logs are still
  available via the dashboard/API. A real production deployment would
  reasonably upgrade for SSH access and to remove the cold start.
- Vercel is on the free **Hobby** plan.

**Environment variables** — set manually in each platform's dashboard
(never committed; `render.yaml`/`vercel.json` reference them but don't
contain real values):

| Platform | Variable | Value |
|---|---|---|
| Render | `MAPBOX_API_TOKEN` | your Mapbox token |
| Render | `FRONTEND_ORIGIN` | the real Vercel production URL |
| Render | `ALLOWED_HOSTS` | the Render service's own hostname (e.g. `weather-aware-truck-routing-7ny5.onrender.com` — Render assigns a random suffix when the plain name is taken) — with `DEBUG=False` and this unset, every request 400s |
| Render | `DJANGO_SETTINGS_MODULE`, `DJANGO_SECRET_KEY`, `DATABASE_URL` | auto-set by `render.yaml` (`value`/`generateValue`/`fromDatabase`) — no manual action needed |
| Vercel | `VITE_API_BASE_URL` | the real Render backend URL |
| Vercel | `VITE_MAPBOX_TOKEN` | your Mapbox token (safe to expose client-side — see `DECISIONS.md`) |

If the Render service ends up with a different hostname than your own
(Render appends a random suffix whenever the plain name is already
taken), update the backend domain in `frontend/vercel.json`'s CSP
`connect-src` to match.

## Loom walkthrough checklist

- Submit a real trip (e.g. Chicago, IL → Denver, CO) and show the 3 (or
  fewer) routes appear on the map.
- Point out checkpoints colored by risk level, and click one to show its
  ETA/risk popup.
- Scrub the 0–48h heatmap slider and show the heatmap updating.
- Show the recommended route's summary card highlighted, and the caution
  banner if it still carries severe/no-travel mileage.
- Quick code tour: `trip/risk.py` (risk engine) and `trip/recommendation.py`
  (ranking), plus their tests in `trip/tests/`, since those hold the
  graded routing/weather/risk logic.
