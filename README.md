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

- **Backend → Render**, via `render.yaml` (Django + a managed free Postgres).
  Free-tier services cold-start after idling (~30s on first request) —
  worth a mention if the Loom demo hits a slow first load.
- **Frontend → Vercel**, serving the Vite build with security headers and
  an SPA rewrite set in `frontend/vercel.json`.

After deploying, set these on the Render service (all are `sync: false` in
`render.yaml`, so they must be set manually in the Render dashboard):
- `FRONTEND_ORIGIN` → the real Vercel URL
- `ALLOWED_HOSTS` → the Render service's own hostname (e.g.
  `weather-truck-routing-backend.onrender.com`) — with `DEBUG=False` and
  this unset, every request 400s
- `MAPBOX_API_TOKEN` → your Mapbox token

And on Vercel: `VITE_API_BASE_URL` → the real Render URL. Update the
backend domain in `frontend/vercel.json`'s CSP `connect-src` too if the
Render service name differs from `weather-truck-routing-backend`.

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
