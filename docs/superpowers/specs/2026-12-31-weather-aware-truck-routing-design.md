# Weather-Aware Truck Routing — Design Doc

## Intent

This is a take-home technical assessment ("Full Stack Developer — Weather-Aware
Truck Routing", Spotter). A truck driver enters a trip (origin, destination,
departure time, load weight); the app proposes 3 route options, samples
forecast weather along each at an ETA-aware checkpoint interval, classifies
risk against fixed wind/rain/snow + load-weight rules, recommends the safest
practical route, and visualizes all of it on a map with a 0–48h weather
heatmap slider.

Success here means passing the stated evaluation rubric:

- 40% — routing, weather, risk & recommendation logic (must be *correct*)
- 40% — UI, map & heatmap smoothness/performance
- 15% — code quality
- 5% — documentation & walkthrough

The brief explicitly states: **"Prioritize correctness and clarity over extra
features."** That line governs every scope decision below.

## Goals

- Accept origin, destination, departure date/time, load weight (lbs) as input.
- Generate 3 candidate routes via a routing API.
- Generate checkpoints along each route at a configurable interval
  (10 / 25 / 50 mi), using the truck's estimated arrival time at each
  checkpoint (not "now") to fetch forecast weather.
- Classify risk at each checkpoint using the given wind/rain/snow thresholds,
  with the load-weight escalation rules applied on top.
- Score and rank the 3 routes using the stated preference order: fewest
  severe miles → fewest high miles → lowest average risk → shortest travel
  time. Recommend the top-ranked route.
- Render all routes, checkpoints (with risk color + ETA), and a route summary
  on an interactive map.
- Render a weather heatmap along the trip corridor with a slider scrubbing
  0–48 hours of forecast.
- Ship as a hosted, working app with a public GitHub repo and a Loom
  walkthrough.

## Non-Goals

- Real truck-specific routing constraints (bridge height, HOS rules, hazmat
  restrictions) — not asked for; load weight here only feeds the *risk*
  calculation, not route legality.
- User accounts, auth, saved trip history — not required by the brief.
- Multi-stop/waypoint trips — single origin → destination only.
- Live/real-time weather tracking after a route is generated — the brief
  asks for a forecast slider, not continuous polling.
- Mobile app / offline support.

## Anti-Goals

- Over-engineering the backend (microservices, Kafka, Celery+Redis,
  Kubernetes) to "look senior." The brief penalizes this directly by
  weighting code quality at only 15% and explicitly asking for correctness
  and clarity over extra features. Infra complexity that isn't earning its
  keep is a failure here, not a flex.
- Inventing unstated business rules (e.g., quietly turning the "10/25/50
  mile" sampling option into an undocumented tiered/adaptive scheme). Where
  the brief is ambiguous, the literal, simplest reading wins unless there's
  a concrete reason otherwise.
- A map/heatmap that's visually impressive but janky under interaction —
  the rubric weights smoothness explicitly, so a simpler but smooth
  implementation beats a richer but stuttery one.

## Constraints

- Stack is fixed by the brief: React frontend, Django backend.
- Must implement the exact risk/load rule tables from the brief (see
  Appendix).
- No budget: all third-party services must have usable free tiers with no
  mandatory billing account.
- Deliverables are a GitHub repo, a hosted app, and a 5–10 min Loom —
  the architecture needs to be deployable on free-tier hosting without
  exotic ops work.

## Approaches Considered (decided in brainstorming)

**Routing / geocoding / weather APIs**
- *Chosen:* Mapbox (Directions API with `alternatives=true` for routing,
  Geocoding API for address → lat/lon, Mapbox GL JS for rendering) +
  Open-Meteo (forecast weather, free, keyless, supports batched
  multi-coordinate requests).
- *Rejected:* Google Routes + OpenWeatherMap — needs a Google Cloud billing
  account even on the free tier, friction for a take-home. OSRM public demo
  + NWS — OSRM's public server isn't meant for even light sustained use and
  gives no alternate-route guarantee; NWS is US-only and awkward to query
  per-checkpoint.
- *Why it wins:* one account covers routing/geocoding/map rendering;
  Open-Meteo's batching matters because 3 routes × many checkpoints can mean
  100+ weather lookups per search, and per-call-billed/rate-limited APIs
  don't comfortably absorb that.

**Backend processing model**
- *Chosen:* Synchronous Django view per search (geocode → routes →
  checkpoints → weather → risk → recommendation, returned in one response),
  with a Postgres-backed weather cache keyed on (rounded lat, rounded lon,
  forecast hour) so overlapping checkpoints across the 3 routes don't
  trigger duplicate external calls. Weather fan-out within a request uses a
  thread pool so the batched calls aren't fully serial.
- *Rejected:* Celery + Redis async task queue — real infra overhead (worker
  process, Redis add-on, polling/websocket plumbing) for a feature that
  doesn't need to survive beyond a single request/response cycle. Directly
  conflicts with the brief's "extra features" warning.

**Database**
- *Chosen:* PostgreSQL, scoped to exactly one table: `WeatherCache`. Free
  managed Postgres is available on the chosen hosting platform.
- *Rejected:* SQLite (file gets wiped on every redeploy on free-tier hosting
  — wrong for a *hosted* deliverable), vector DB (nothing here is a
  similarity-search problem), PostGIS (our only geospatial need is
  "round lat/lon for a cache key," which plain floats handle without a
  spatial extension).
- *Correction from an earlier draft:* this doc originally also proposed
  persisting `Search` → `Route` → `Checkpoint` tables. Dropped on review —
  nothing in the Goals needs a retrieval-by-ID endpoint, and "saved trip
  history" is an explicit Non-Goal, so those tables would be unused
  write-only bookkeeping. Route/Checkpoint data is computed as plain Python
  dataclasses within a single request and serialized directly into the API
  response; nothing about a search is persisted except the weather cache.

**Checkpoint sampling interval**
- *Chosen:* A single configurable `interval_miles` parameter (10, 25, or 50;
  default 25), exposed as a UI control, applied uniformly along the route.
- *Rejected:* Tiered/adaptive sampling (dense near-term, sparse far-term) —
  superficially more sophisticated, but the brief never states distance
  thresholds for tiers, so building them means inventing unwritten business
  rules. "Sample every 10/25/50 miles" is a sampling-rate parameter, not an
  adaptive scheme — treat it as the former.

**Map / heatmap rendering**
- *Chosen:* Mapbox GL JS via `react-map-gl`, using its native WebGL
  heatmap layer for the weather corridor view.
- *Rejected:* Leaflet + Leaflet.heat — simpler and key-free, but its
  canvas-based heatmap is visibly less smooth when the 0–48h slider is
  scrubbed quickly, and smoothness/performance is 40% of the grade.

**Hosting**
- *Chosen:* Vercel (React build) + Render (Django + Postgres), both free
  tier.
- *Rejected:* single combined service serving React as Django static files
  — fewer moving parts, but less realistic separation and messier to CI.
  Noted trade-off: Render's free tier cold-starts (~30s) after idle; worth
  a line in the Loom.

## Design (the parts of "how" already decided)

**Where design patterns earn their keep (and nowhere else):** routing and
weather providers sit behind a small interface
(`RouteProvider`, `WeatherProvider`) with one concrete implementation each
(Mapbox, Open-Meteo). This is a Strategy/Adapter-style seam, justified
because it's the one place the app genuinely benefits from swappability
(provider outage, future provider swap, and it makes the risk-engine unit
tests independent of network calls via a fake provider). No other part of
the app gets a pattern applied for its own sake.

**Risk engine:** a pure function module, `classify_risk(wind, rain, snow,
load_weight_lbs) -> RiskLevel`, implementing the thresholds and load-escalation
rules verbatim from the brief (Appendix). Pure and side-effect-free so it's
trivially table-tested against the given thresholds, including boundary
values.

**Recommendation engine:** given N routes, each with a list of classified
checkpoints and a total travel time, rank by the tuple
`(severe_miles, high_miles, avg_risk_score, travel_time)` ascending,
recommend the first. Also pure/testable in isolation from the API layer.

**Security:**
- All API keys/secrets via environment variables, never committed; `.env`
  gitignored from the first commit, `.env.example` committed instead.
- Django settings split into `base.py` / `dev.py` / `prod.py`.
- DRF serializers validate all user input server-side before it reaches any
  external API call (bounded lat/lon, sane load-weight range, departure time
  not absurdly in the past/future) — both for correctness and to stop the
  backend being used as an open proxy to paid upstream APIs.
- CORS locked to the deployed Vercel origin in production (`django-cors-headers`,
  explicit allow-list, no wildcard).
- DRF throttling (`AnonRateThrottle`/scoped throttle) on the search endpoint,
  since it's the one path that fans out to paid-adjacent free-tier upstream
  APIs and needs protection from abuse, not just from bad input.
- Dependencies pinned (`requirements.txt` / `package-lock.json`).

**Security headers** (set in `prod.py`, verified with a request-smoke-test
after deploy):

| Header / setting | Value | Why |
|---|---|---|
| `SECURE_SSL_REDIRECT` | `True` | force HTTPS in production |
| `SECURE_HSTS_SECONDS` + `..._INCLUDE_SUBDOMAINS` + `..._PRELOAD` | 1 year, on | tell browsers to never downgrade to HTTP |
| `SESSION_COOKIE_SECURE` / `CSRF_COOKIE_SECURE` | `True` | cookies only ever sent over HTTPS (defense in depth — API itself is stateless/tokenless) |
| `SECURE_CONTENT_TYPE_NOSNIFF` | `True` | `X-Content-Type-Options: nosniff`, stops MIME-sniffing attacks |
| `X_FRAME_OPTIONS` | `DENY` | clickjacking protection, no reason this API/app is ever framed |
| `Content-Security-Policy` | `default-src 'self'; connect-src 'self' api.mapbox.com api.open-meteo.com; img-src 'self' data: *.mapbox.com; style-src 'self' 'unsafe-inline'` (frontend) | restricts the React app to only talk to the backend + the two APIs it actually needs |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | avoid leaking full URLs (incl. query params) to third parties |
| `Permissions-Policy` | deny geolocation/camera/microphone/etc. | nothing in this app needs any browser capability beyond rendering |
| CORS allow-list | Vercel origin only, in prod | no wildcard `*`, so the API can't be called cross-origin from arbitrary sites |

Backend headers come from Django's `SecurityMiddleware` + `django-cors-headers`
config; frontend headers (CSP, etc., for the static React app) are set via
`vercel.json` response headers, since Vercel serves that bundle independent
of the Django app.

**Development approach — TDD:** both engines (risk classification,
recommendation ranking) and the API layer are built test-first: write a
failing test against the brief's rule tables (including every boundary
value, e.g. exactly 25 mph, exactly 0.10 in/hr) before writing the
classification logic, then the same red-green-refactor cycle for the
recommendation ranking, the search endpoint (against faked providers), and
the checkpoint/segment-attribution logic. Frontend critical logic (risk
color mapping, ranking/caution-banner display conditions) follows the same
test-first pattern with Vitest/RTL; purely presentational layout is not
written test-first. No end-to-end browser test suite — out of scope for the
time budget and not asked for.

**Code quality conventions:** Python type hints, `ruff` for lint/format;
TypeScript on the frontend, ESLint + Prettier; conventional commit messages.

**CI:** a minimal GitHub Actions workflow running backend + frontend tests
and lint on push. This is engineering hygiene, not a product feature, so it
doesn't trip the "extra features" anti-goal.

**Commit strategy:** commits start from the very first setup step, one per
logical unit of work, each message explaining what was done and why (not
one giant "initial commit"). Author identity: Asad Hameed
`<asadhameed211@gmail.com>`, pushed to GitHub as `dev-asadhameed`.

## Resolved Ambiguities (builder-check findings, settled here)

A fresh-eyes review of this doc flagged several places where the brief is
silent and a wrong guess would matter. Resolved as follows — these are my
calls, documented so they're unambiguous during implementation:

1. **How wind/rain/snow combine into one checkpoint `RiskLevel`.** The brief
   gives three independent band tables and never states how they combine.
   Rule: classify each dimension independently against its table, take the
   **worst (highest-severity) band across the three** as the checkpoint's
   base risk, then apply the load-escalation rules on top — escalation only
   ever *upgrades* severity, never downgrades it.

2. **Open-Meteo field mapping.** Wind uses sustained 10m wind speed
   (`windspeed_10m`), not gusts — gust-based would trip bands far more
   readily than the brief's advisory-style mph thresholds imply. Rain uses
   the `rain` field (liquid precipitation rate), Snow uses `snowfall` —
   kept as two separate fields since the brief's table treats them as two
   separate rows with independent thresholds, not one combined
   precipitation value.

3. **Mile attribution and the averaged risk score.** Checkpoints are
   discrete samples; "severe miles" / "high miles" need a rule for turning
   point samples into mileage. Rule: each checkpoint owns the segment from
   itself to the next checkpoint (or route end, for the last one) —
   forward attribution, since that segment is the mileage the truck is
   about to drive into under those sampled conditions. `severe_miles` /
   `high_miles` sum owned-segment lengths at that level. `avg_risk_score`
   uses an ordinal scale (Low=0, Moderate=1, High=2, Severe=3,
   No Travel=4) averaged **mileage-weighted** across segments, for
   consistency with the mile-based counts rather than a flat per-checkpoint
   average.

4. **Fewer than 3 routes returned.** Mapbox's `alternatives=true` is
   best-effort, not guaranteed — some city pairs only return 1 or 2. The
   app handles whatever count comes back (1–3) without erroring; ranking
   and UI operate over however many routes exist. Worth a one-line mention
   in the Loom if it comes up during the demo.

5. **Checkpoints beyond the 48h heatmap window.** Risk classification and
   route ranking cover the **entire** route regardless of trip duration
   (Open-Meteo forecasts out to 16 days, so even long routes get real
   forecast data, not a cutoff). The 0–48h heatmap slider is a separate,
   intentionally-bounded visualization of the same underlying weather data
   — per the brief's explicit instruction — not a second data pipeline.

6. **When even the "recommended" route is hazardous.** The ranking always
   produces a top choice, even if all three routes carry Severe/No-Travel
   mileage. Rather than presenting that silently as a clean recommendation,
   the API response includes a flag the UI uses to show a caution banner
   ("safest of the available routes, not necessarily safe") whenever the
   recommended route itself contains Severe or No-Travel segments. This is
   a correctness/clarity improvement (one conditional UI element), not new
   scope.

## Flow

```mermaid
flowchart TD
    A[Driver submits trip:\norigin, destination,\ndeparture time, load weight] --> B[Geocode origin/destination\nMapbox Geocoding]
    B --> C[Request route alternatives\nMapbox Directions]
    C --> D[3 candidate routes]
    D --> E[Generate checkpoints per route\nat interval_miles]
    E --> F[Compute ETA at each checkpoint\nfrom departure time + cumulative duration]
    F --> G{Weather cached\nfor lat/lon/hour?}
    G -- yes --> I[Read WeatherCache]
    G -- no --> H[Batch-fetch forecast\nOpen-Meteo]
    H --> J[Write WeatherCache]
    J --> I
    I --> K[Classify risk per checkpoint\nwind/rain/snow + load rules]
    K --> L[Aggregate per route:\nsevere mi, high mi, avg risk, travel time]
    L --> M[Rank routes:\nseverity -> high -> avg risk -> time]
    M --> N[Recommended route + summaries]
    N --> O[API response: routes,\ncheckpoints, risk, ETAs, recommendation]
    O --> P[Map: render all routes,\ncheckpoints colored by risk,\nhighlight recommended]
    O --> Q[Heatmap layer along corridor\n0-48h forecast slider]
```

## What's Left to the Builder

- Exact DRF serializer/field naming and backend app layout
  (`routing/`, `weather/`, `risk/` as Django apps vs. a single `trip`
  app) — a sensible builder can structure this during implementation.
- Weather cache TTL (a short TTL, e.g. 15–30 min, since this is forecast
  data that changes) — pick a reasonable value, document it.
- Exact Mapbox GL styling (route colors, checkpoint marker design,
  heatmap color ramp) — use the given risk levels (Low → No Travel) as the
  color scale, otherwise free to design.
- GitHub Actions workflow specifics.
- Precise React component boundaries/state management approach (plain
  React state/context is sufficient at this scope; no Redux needed unless
  it turns out to simplify things).

## Appendix — Rules From the Brief

**Risk thresholds**

| Condition | Low | Moderate | High | Severe | No Travel |
|---|---|---|---|---|---|
| Wind | <25 mph | 25–34 | 35–44 | 45–54 | ≥55 mph |
| Rain | <0.10 in/hr | 0.10–0.25 | 0.25–0.50 | 0.50–1.00 | >1.00 |
| Snow | <0.5 in/hr | 0.5–1.0 | 1.0–2.0 | 2.0–3.0 | >3.0 |

**Load escalation rules**

- Wind ≥55 mph → No Travel, any load.
- Wind 45–54 mph + load >30,000 lb → No Travel.
- Wind 35–44 mph + load >40,000 lb → Severe.

**Recommendation preference order**

1. Fewest Severe miles
2. Fewest High miles
3. Lowest average risk
4. Shortest travel time
