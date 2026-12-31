# Weather-Aware Truck Routing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the full Weather-Aware Truck Routing app — a Django/DRF backend that turns a trip request into weather-classified, ranked route options, and a React frontend that renders them on a map with a weather heatmap — exactly as scoped in the design doc below.

**Architecture:** A backend/ Django project exposes one stateless search endpoint; a small set of pure Python modules (risk classification, checkpoint generation, route ranking) hold all graded logic and are built test-first against the brief's literal rule tables; routing/weather/geocoding live behind thin provider interfaces (real Mapbox/Open-Meteo implementations, fakes for tests). A frontend/ Vite+React+TypeScript app calls that endpoint and renders routes/checkpoints/heatmap via Mapbox GL JS. Only a `WeatherCache` table is persisted; nothing else survives past a single request/response.

**Tech Stack:** Python 3.12, Django 5.x, djangorestframework 3.15+, psycopg (Postgres driver), `requests`, `responses` (HTTP mocking), pytest + pytest-django, ruff. Node 20+, React 18, TypeScript 5, Vite 5, react-map-gl + mapbox-gl, Vitest + React Testing Library, ESLint + Prettier.

**Spec:** `docs/superpowers/specs/2026-12-31-weather-aware-truck-routing-design.md`

## Global Constraints

- Stack is React + Django (brief-mandated); no other backend framework.
- Risk thresholds and load-escalation values are copied verbatim from the brief (see spec Appendix) — do not round or adjust them.
- `interval_miles` ∈ {10, 25, 50}, default 25 (spec "Checkpoint sampling interval").
- No Celery, no Redis, no message queue — synchronous request handling only (spec "Backend processing model").
- Only one DB table is persisted: `WeatherCache`. No `Search`/`Route`/`Checkpoint` tables (spec "Database" correction).
- Weather cache TTL: 20 minutes; cache key rounds lat/lon to 2 decimal places (~0.7 mi / ~1.1 km) and truncates ETA to the top of the hour.
- Security headers/settings must match the spec's table exactly: `SECURE_SSL_REDIRECT`, HSTS (1yr, subdomains, preload), `SESSION_COOKIE_SECURE`/`CSRF_COOKIE_SECURE`, `SECURE_CONTENT_TYPE_NOSNIFF`, `X_FRAME_OPTIONS=DENY`, CSP (`default-src 'self'; connect-src 'self' api.mapbox.com api.open-meteo.com; img-src 'self' data: *.mapbox.com; style-src 'self' 'unsafe-inline'`), `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` denying geolocation/camera/microphone, CORS allow-list (no wildcard).
- TDD: every task touching risk classification, checkpoint/segment math, recommendation ranking, provider parsing, serializers, the search view, or a named frontend `lib/` helper writes the failing test first. Purely presentational React components are not test-first (per spec).
- One git commit per task, author `Asad Hameed <asadhameed211@gmail.com>`, message explains what the task did and why.
- Wire format between backend and frontend is snake_case end-to-end (no camelCase transformation layer) — matches DRF's default and avoids an unneeded mapping layer.

## Review Focus

1. **Load-escalation exact boundaries** — the brief says "`>30,000 lb`" and "`>40,000 lb`" (strict). A load of exactly 30,000 or 40,000 lb must NOT escalate; 30,001/40,001 must. (Task 3)
2. **Risk-band exact boundaries, especially the asymmetric top band** — wind's No-Travel trigger is `≥55` (inclusive), but rain/snow's is `>1.00`/`>3.0` (exclusive) — so rain/snow exactly at their Severe-band upper bound (1.00 in/hr, 3.0 in/hr) must classify as Severe, not No Travel. A naive uniform threshold scan gets this wrong. (Task 3)
3. **Routes shorter than one checkpoint interval** — a short route (e.g. 6 miles with `interval_miles=10`) must still produce at least one checkpoint covering the whole route, not zero checkpoints or a division error. (Task 4)
4. **Invalid or boundary user input** — zero/negative load weight, a departure time in the past, an `interval_miles` outside {10,25,50}, or an origin that geocodes to (near) the same point as the destination must be rejected with a clear 400, not silently proceed to call paid-adjacent upstream APIs. (Task 10, Task 11)
5. **Fewer than 3 routes from the routing provider** — Mapbox's `alternatives=true` is best-effort; ranking and the API response must work correctly with 1 or 2 routes, not assume exactly 3. (Task 5, Task 11)

---

## Task 1: Backend project scaffold, settings, and tooling

**Files:**
- Create: `backend/manage.py`
- Create: `backend/config/__init__.py`, `backend/config/urls.py`, `backend/config/wsgi.py`, `backend/config/asgi.py`
- Create: `backend/config/settings/__init__.py`, `backend/config/settings/base.py`, `backend/config/settings/dev.py`, `backend/config/settings/prod.py`
- Create: `backend/requirements.txt`, `backend/requirements-dev.txt`
- Create: `backend/pyproject.toml` (ruff config), `backend/pytest.ini`
- Create: `backend/.env.example`
- Create: `.gitignore` (repo root)

**Interfaces:**
- Produces: a runnable Django project with `DJANGO_SETTINGS_MODULE` defaulting to `config.settings.dev`; `base.py` holds everything shared (`INSTALLED_APPS` incl. `rest_framework`, `corsheaders`; `MIDDLEWARE` incl. `corsheaders.middleware.CorsMiddleware` and `django.middleware.security.SecurityMiddleware`; `DATABASES` reading `DATABASE_URL` via `dj-database-url` or explicit env vars); `prod.py` sets every security setting listed in Global Constraints; `dev.py` relaxes `DEBUG=True`, `ALLOWED_HOSTS=["*"]`, CORS allow-all for local dev only.

- [ ] **Step 1: Create the Django project layout** (`manage.py`, `config/` package with `urls.py`/`wsgi.py`/`asgi.py`, empty `config/urls.py` with just the admin route stub removed — no admin app needed).

- [ ] **Step 2: Write `config/settings/base.py`** with `INSTALLED_APPS`, `MIDDLEWARE`, `DATABASES` (from `DATABASE_URL` env var, falling back to local Postgres for dev), `REST_FRAMEWORK` dict configuring `DEFAULT_THROTTLE_CLASSES`/`DEFAULT_THROTTLE_RATES` (scope `"search": "30/hour"`), and placeholders for `MAPBOX_API_TOKEN` read from env.

- [ ] **Step 3: Write `config/settings/dev.py`** (imports `*` from base, sets `DEBUG=True`, permissive CORS for `http://localhost:5173`).

- [ ] **Step 4: Write `config/settings/prod.py`** (imports `*` from base, sets every security setting from Global Constraints verbatim, `CORS_ALLOWED_ORIGINS` from a `FRONTEND_ORIGIN` env var, `DEBUG=False`).

- [ ] **Step 5: Write `backend/requirements.txt`** (django, djangorestframework, corsheaders aka `django-cors-headers`, psycopg[binary], requests, gunicorn) and **`requirements-dev.txt`** (`-r requirements.txt`, pytest, pytest-django, responses, ruff).

- [ ] **Step 6: Write `backend/pyproject.toml`** (ruff: line-length 100, target-version py312) and **`backend/pytest.ini`** (`DJANGO_SETTINGS_MODULE = config.settings.dev`, `python_files = test_*.py`).

- [ ] **Step 7: Write `backend/.env.example`** listing `MAPBOX_API_TOKEN`, `DATABASE_URL`, `FRONTEND_ORIGIN`, `DJANGO_SECRET_KEY`.

- [ ] **Step 8: Write root `.gitignore`** (`.venv/`, `__pycache__/`, `*.pyc`, `.env`, `node_modules/`, `dist/`, `.DS_Store`).

- [ ] **Step 9: Verify the scaffold**

Run: `cd backend && python -m venv .venv && . .venv/bin/activate && pip install -r requirements-dev.txt && DJANGO_SECRET_KEY=test python manage.py check`
Expected: `System check identified no issues`

- [ ] **Step 10: Commit**

```bash
git add backend/ .gitignore
git commit -m "chore: scaffold Django backend project with split settings and tooling"
```

---

## Task 2: Health check endpoint (first TDD cycle)

**Files:**
- Create: `backend/trip/__init__.py`, `backend/trip/apps.py`, `backend/trip/urls.py`, `backend/trip/views.py` (only `HealthView` for now)
- Modify: `backend/config/urls.py` (include `trip.urls` under `/api/`)
- Modify: `backend/config/settings/base.py:INSTALLED_APPS` (add `"trip"`)
- Test: `backend/trip/tests/__init__.py`, `backend/trip/tests/test_health.py`

**Interfaces:**
- Produces: `GET /api/health/` → `200 {"status": "ok"}`. Establishes the DRF `APIView` + `APIClient` test pattern every later endpoint test reuses.

- [ ] **Step 1: Write the failing test**

```python
# backend/trip/tests/test_health.py
from rest_framework.test import APIClient

def test_health_returns_ok():
    response = APIClient().get("/api/health/")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pytest backend/trip/tests/test_health.py -v`
Expected: FAIL (404, no such route)

- [ ] **Step 3: Implement `HealthView`** in `backend/trip/views.py` as a DRF `APIView.get` returning `Response({"status": "ok"})`; wire it at `trip/urls.py` path `"health/"` and include `trip.urls` under `"api/"` in `config/urls.py`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pytest backend/trip/tests/test_health.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/trip/ backend/config/urls.py backend/config/settings/base.py
git commit -m "feat: add /api/health endpoint and trip app skeleton"
```

---

## Task 3: Risk engine — `classify_risk`

**Files:**
- Create: `backend/trip/risk.py`
- Test: `backend/trip/tests/test_risk.py`

**Interfaces:**
- Produces:
  ```python
  class RiskLevel(str, Enum):
      LOW = "Low"
      MODERATE = "Moderate"
      HIGH = "High"
      SEVERE = "Severe"
      NO_TRAVEL = "No Travel"

  RISK_ORDER: list[RiskLevel]  # [LOW, MODERATE, HIGH, SEVERE, NO_TRAVEL], ordinal index = risk score 0-4

  def classify_risk(wind_mph: float, rain_in_hr: float, snow_in_hr: float, load_lbs: float) -> RiskLevel: ...
  ```
  This `RiskLevel`/`RISK_ORDER`/`classify_risk` trio is consumed by Task 4 (checkpoints) and Task 5 (recommendation).

**Algorithm note** (the brief's bands are asymmetric at the top and this is the easiest spot to get subtly wrong): classify each dimension independently with ascending comparisons against its band upper bounds — wind's top boundary is exclusive (`< 55` is Severe-or-below, `>= 55` is No Travel), but rain's and snow's top boundaries are inclusive for Severe (`<= 1.00` / `<= 3.0` is Severe-or-below, strictly greater is No Travel) because the brief states No Travel as `>1.00` / `>3.0`. Take `base = max(wind_band, rain_band, snow_band, key=RISK_ORDER.index)`, then apply load escalation as an upgrade-only step: `wind in [45,54] and load_lbs > 30000` forces at least `NO_TRAVEL`; `wind in [35,44] and load_lbs > 40000` forces at least `SEVERE`. Use `max(..., key=RISK_ORDER.index)` for escalation so it never downgrades a base level that was already worse from rain/snow alone.

- [ ] **Step 1: Write the failing tests** (table-driven, covering every boundary from the brief plus the load rules)

```python
# backend/trip/tests/test_risk.py
import pytest
from trip.risk import classify_risk, RiskLevel

@pytest.mark.parametrize("wind,rain,snow,load,expected", [
    (10, 0, 0, 10000, RiskLevel.LOW),
    (24.9, 0, 0, 10000, RiskLevel.LOW),
    (25, 0, 0, 10000, RiskLevel.MODERATE),
    (34.9, 0, 0, 10000, RiskLevel.MODERATE),
    (35, 0, 0, 10000, RiskLevel.HIGH),
    (44.9, 0, 0, 10000, RiskLevel.HIGH),
    (45, 0, 0, 10000, RiskLevel.SEVERE),
    (54.9, 0, 0, 10000, RiskLevel.SEVERE),
    (55, 0, 0, 10000, RiskLevel.NO_TRAVEL),
    (0, 0.09, 0, 10000, RiskLevel.LOW),
    (0, 0.10, 0, 10000, RiskLevel.MODERATE),
    (0, 0.25, 0, 10000, RiskLevel.HIGH),
    (0, 0.50, 0, 10000, RiskLevel.SEVERE),
    (0, 1.00, 0, 10000, RiskLevel.SEVERE),      # inclusive top of Severe
    (0, 1.01, 0, 10000, RiskLevel.NO_TRAVEL),
    (0, 0, 0.49, 10000, RiskLevel.LOW),
    (0, 0, 0.5, 10000, RiskLevel.MODERATE),
    (0, 0, 1.0, 10000, RiskLevel.HIGH),
    (0, 0, 2.0, 10000, RiskLevel.SEVERE),
    (0, 0, 3.0, 10000, RiskLevel.SEVERE),       # inclusive top of Severe
    (0, 0, 3.01, 10000, RiskLevel.NO_TRAVEL),
    (45, 0, 0, 30000, RiskLevel.SEVERE),        # wind band alone, no escalation (load == 30000, not >)
    (45, 0, 0, 30001, RiskLevel.NO_TRAVEL),     # escalates
    (35, 0, 0, 40000, RiskLevel.HIGH),          # wind band alone, no escalation (load == 40000, not >)
    (35, 0, 0, 40001, RiskLevel.SEVERE),        # escalates
    (56, 0, 0, 1, RiskLevel.NO_TRAVEL),         # >=55 is No Travel regardless of load
    (35, 1.01, 0, 40001, RiskLevel.NO_TRAVEL),  # rain alone already worse than wind escalation; never downgrades
])
def test_classify_risk(wind, rain, snow, load, expected):
    assert classify_risk(wind, rain, snow, load) == expected
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest backend/trip/tests/test_risk.py -v`
Expected: FAIL (`classify_risk` not defined)

- [ ] **Step 3: Implement `RiskLevel`, `RISK_ORDER`, `classify_risk`** in `backend/trip/risk.py` per the algorithm note above.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest backend/trip/tests/test_risk.py -v`
Expected: PASS (all parametrized cases)

- [ ] **Step 5: Commit**

```bash
git add backend/trip/risk.py backend/trip/tests/test_risk.py
git commit -m "feat: implement risk classification engine per brief's wind/rain/snow and load-escalation rules"
```

---

## Task 4: Checkpoint generation and segment attribution

**Files:**
- Create: `backend/trip/checkpoints.py`
- Test: `backend/trip/tests/test_checkpoints.py`

**Interfaces:**
- Consumes: nothing from earlier tasks (pure geometry/time math).
- Produces:
  ```python
  @dataclass
  class Checkpoint:
      sequence: int
      distance_miles: float      # cumulative distance from origin
      lat: float
      lon: float
      eta: datetime              # tz-aware (UTC)
      segment_miles: float       # miles this checkpoint "owns" — itself to the next checkpoint, or route end

  def generate_checkpoints(
      coordinates: list[tuple[float, float]],      # (lat, lon), in route order, >= 2 points
      segment_distances_m: list[float],             # len == len(coordinates) - 1
      segment_durations_s: list[float],              # len == len(coordinates) - 1
      departure_time: datetime,
      interval_miles: float,
  ) -> list[Checkpoint]: ...
  ```
  Consumed by Task 5 (`summarize_route`) and Task 11 (search view, fed from the real route geometry).

**Algorithm note:** build a cumulative-distance array from `segment_distances_m` (meters → miles). Walk target distances `interval_miles, 2*interval_miles, ...` up to (and always including) the total route distance as the final target — so a route shorter than one interval still yields exactly one checkpoint at the route end (Review Focus #3). For each target distance, find the bracketing pair of cumulative points and linearly interpolate lat/lon and cumulative duration between them to get that checkpoint's position and ETA (`departure_time + timedelta(seconds=interpolated_cumulative_duration)`). `segment_miles` for checkpoint *i* is `distance_miles[i+1] - distance_miles[i]` (or `total - distance_miles[i]` for the last one).

- [ ] **Step 1: Write the failing tests**

```python
# backend/trip/tests/test_checkpoints.py
from datetime import datetime, timezone, timedelta
from trip.checkpoints import generate_checkpoints

def test_generates_checkpoint_every_interval_on_straight_route():
    # 3 points, 10 miles apart each (16093.4 m), 10 minutes apart each
    coords = [(0.0, 0.0), (0.0, 0.1449), (0.0, 0.2898)]  # ~10mi, ~10mi in longitude at equator
    dist_m = [16093.4, 16093.4]
    dur_s = [600, 600]
    dep = datetime(2026, 1, 1, tzinfo=timezone.utc)
    checkpoints = generate_checkpoints(coords, dist_m, dur_s, dep, interval_miles=10)
    assert len(checkpoints) == 2
    assert checkpoints[0].distance_miles == pytest.approx(10, abs=0.1)
    assert checkpoints[0].eta == dep + timedelta(seconds=600)
    assert checkpoints[1].distance_miles == pytest.approx(20, abs=0.1)
    assert checkpoints[0].segment_miles == pytest.approx(10, abs=0.1)
    assert checkpoints[1].segment_miles == pytest.approx(10, abs=0.1)

def test_short_route_still_yields_one_checkpoint():
    coords = [(0.0, 0.0), (0.0, 0.0869)]  # ~6 miles
    dist_m = [9656.0]
    dur_s = [500]
    dep = datetime(2026, 1, 1, tzinfo=timezone.utc)
    checkpoints = generate_checkpoints(coords, dist_m, dur_s, dep, interval_miles=10)
    assert len(checkpoints) == 1
    assert checkpoints[0].distance_miles == pytest.approx(6, abs=0.1)
    assert checkpoints[0].segment_miles == pytest.approx(6, abs=0.1)
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest backend/trip/tests/test_checkpoints.py -v`
Expected: FAIL (`generate_checkpoints` not defined)

- [ ] **Step 3: Implement `Checkpoint` and `generate_checkpoints`** in `backend/trip/checkpoints.py` per the algorithm note.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest backend/trip/tests/test_checkpoints.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/trip/checkpoints.py backend/trip/tests/test_checkpoints.py
git commit -m "feat: generate ETA-aware checkpoints at a configurable mile interval, with segment-mile attribution"
```

---

## Task 5: Recommendation engine — route summarization and ranking

**Files:**
- Create: `backend/trip/recommendation.py`
- Test: `backend/trip/tests/test_recommendation.py`

**Interfaces:**
- Consumes: `RiskLevel`, `RISK_ORDER` (Task 3); `Checkpoint` (Task 4).
- Produces:
  ```python
  @dataclass
  class ClassifiedCheckpoint(Checkpoint):
      risk: RiskLevel
      wind_mph: float
      rain_in_hr: float
      snow_in_hr: float

  @dataclass
  class RouteRiskSummary:
      route_id: str
      checkpoints: list[ClassifiedCheckpoint]
      route_geometry: list[tuple[float, float]]
      total_distance_miles: float
      total_duration_s: float
      severe_miles: float
      high_miles: float
      avg_risk_score: float
      recommended: bool = False
      caution: bool = False

  def summarize_route(
      route_id: str,
      checkpoints: list[ClassifiedCheckpoint],
      route_geometry: list[tuple[float, float]],
      total_distance_miles: float,
      total_duration_s: float,
  ) -> RouteRiskSummary: ...

  def rank_routes(summaries: list[RouteRiskSummary]) -> list[RouteRiskSummary]: ...
  ```
  Consumed by Task 11 (search view) and mirrored by the frontend's `RouteSummary` type (Task 15).

**Algorithm note:** `severe_miles` sums `segment_miles` for checkpoints whose risk is `SEVERE` **or** `NO_TRAVEL` (No Travel is worse than Severe, so it must count at least as severe for the "fewest severe miles" preference to behave sensibly). `high_miles` sums `segment_miles` for `HIGH` only. `avg_risk_score` is the mileage-weighted average of `RISK_ORDER.index(risk)` across checkpoints (weight = `segment_miles`), not a flat per-checkpoint average. `rank_routes` returns a new list sorted ascending by `(severe_miles, high_miles, avg_risk_score, total_duration_s)`; sets `recommended=True` on the first; sets `caution=True` on the recommended route if its `severe_miles > 0` (i.e. it still contains Severe-or-worse mileage). Must work for 1, 2, or 3 input summaries (Review Focus #5) — no indexing beyond `len(summaries)`.

- [ ] **Step 1: Write the failing tests**

```python
# backend/trip/tests/test_recommendation.py
from trip.risk import RiskLevel
from trip.checkpoints import Checkpoint
from trip.recommendation import ClassifiedCheckpoint, summarize_route, rank_routes
from datetime import datetime, timezone

def _cp(risk, segment_miles):
    return ClassifiedCheckpoint(
        sequence=0, distance_miles=0, lat=0, lon=0,
        eta=datetime(2026, 1, 1, tzinfo=timezone.utc),
        segment_miles=segment_miles, risk=risk,
        wind_mph=0, rain_in_hr=0, snow_in_hr=0,
    )

def test_summarize_route_counts_severe_and_no_travel_together():
    checkpoints = [_cp(RiskLevel.SEVERE, 10), _cp(RiskLevel.NO_TRAVEL, 5), _cp(RiskLevel.LOW, 20)]
    summary = summarize_route("r1", checkpoints, [(0, 0)], 35, 3600)
    assert summary.severe_miles == 15
    assert summary.high_miles == 0

def test_rank_routes_prefers_fewest_severe_miles():
    low_risk = summarize_route("low", [_cp(RiskLevel.LOW, 50)], [(0, 0)], 50, 3000)
    high_risk = summarize_route("high", [_cp(RiskLevel.SEVERE, 50)], [(0, 0)], 50, 2000)
    ranked = rank_routes([high_risk, low_risk])
    assert ranked[0].route_id == "low"
    assert ranked[0].recommended is True
    assert ranked[1].recommended is False

def test_rank_routes_sets_caution_when_recommended_route_has_severe_miles():
    only_option = summarize_route("only", [_cp(RiskLevel.SEVERE, 50)], [(0, 0)], 50, 3000)
    ranked = rank_routes([only_option])
    assert ranked[0].recommended is True
    assert ranked[0].caution is True

def test_rank_routes_handles_fewer_than_three_routes():
    single = summarize_route("only", [_cp(RiskLevel.LOW, 10)], [(0, 0)], 10, 600)
    ranked = rank_routes([single])
    assert len(ranked) == 1
    assert ranked[0].recommended is True
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest backend/trip/tests/test_recommendation.py -v`
Expected: FAIL (module/functions not defined)

- [ ] **Step 3: Implement `ClassifiedCheckpoint`, `RouteRiskSummary`, `summarize_route`, `rank_routes`** in `backend/trip/recommendation.py` per the algorithm note.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest backend/trip/tests/test_recommendation.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/trip/recommendation.py backend/trip/tests/test_recommendation.py
git commit -m "feat: add route summarization and ranking per brief's severe>high>avg-risk>time preference order"
```

---

## Task 6: Provider interfaces and test fakes

**Files:**
- Create: `backend/trip/providers/__init__.py`, `backend/trip/providers/base.py`, `backend/trip/providers/fakes.py`

**Interfaces:**
- Produces:
  ```python
  @dataclass
  class RouteGeometry:
      coordinates: list[tuple[float, float]]
      segment_distances_m: list[float]
      segment_durations_s: list[float]
      total_distance_miles: float
      total_duration_s: float

  @dataclass
  class WeatherReading:
      wind_mph: float
      rain_in_hr: float
      snow_in_hr: float

  class Geocoder(Protocol):
      def geocode(self, address: str) -> tuple[float, float]: ...

  class RouteProvider(Protocol):
      def get_routes(self, origin: tuple[float, float], destination: tuple[float, float]) -> list[RouteGeometry]: ...

  class WeatherProvider(Protocol):
      # points: (lat, lon, eta) triples; returns one WeatherReading per requested point, same order
      def get_forecast(self, points: list[tuple[float, float, datetime]]) -> list[WeatherReading]: ...

  class FakeGeocoder:
      def __init__(self, fixed: dict[str, tuple[float, float]]): ...
  class FakeRouteProvider:
      def __init__(self, routes: list[RouteGeometry]): ...
  class FakeWeatherProvider:
      def __init__(self, reading: WeatherReading | list[WeatherReading]): ...
  ```
  Consumed by Task 7/8 (real implementations conform to these Protocols) and Task 11 (search view tests use the fakes).

- [ ] **Step 1: Write `base.py`** with `RouteGeometry`, `WeatherReading` dataclasses and `Geocoder`/`RouteProvider`/`WeatherProvider` as `typing.Protocol` classes with the exact method signatures above.

- [ ] **Step 2: Write `fakes.py`** with `FakeGeocoder`, `FakeRouteProvider`, `FakeWeatherProvider` as described — each just returns its constructor-supplied canned data, recording call args isn't needed.

- [ ] **Step 3: Verify imports resolve**

Run: `python -c "from trip.providers.base import RouteProvider, WeatherProvider, Geocoder; from trip.providers.fakes import FakeGeocoder, FakeRouteProvider, FakeWeatherProvider"` (inside `backend/`, venv active)
Expected: no error

- [ ] **Step 4: Commit**

```bash
git add backend/trip/providers/__init__.py backend/trip/providers/base.py backend/trip/providers/fakes.py
git commit -m "feat: define routing/geocoding/weather provider interfaces and test fakes"
```

---

## Task 7: Mapbox provider (routing + geocoding)

**Files:**
- Create: `backend/trip/providers/mapbox.py`
- Test: `backend/trip/tests/test_mapbox_provider.py`

**Interfaces:**
- Consumes: `RouteGeometry`, `Geocoder`, `RouteProvider` (Task 6).
- Produces:
  ```python
  class MapboxGeocoder:
      def __init__(self, api_token: str): ...
      def geocode(self, address: str) -> tuple[float, float]: ...

  class MapboxRouteProvider:
      def __init__(self, api_token: str): ...
      def get_routes(self, origin: tuple[float, float], destination: tuple[float, float]) -> list[RouteGeometry]: ...
  ```
  Consumed by Task 12 (wiring real providers into the view).

- [ ] **Step 1: Write the failing tests** (mock HTTP with `responses`, using a minimal realistic Mapbox JSON fixture for both the Geocoding and Directions v5 endpoints — Directions called with `alternatives=true&geometries=geojson&overview=full&annotations=distance,duration`)

```python
# backend/trip/tests/test_mapbox_provider.py
import responses
from trip.providers.mapbox import MapboxGeocoder, MapboxRouteProvider

@responses.activate
def test_geocode_returns_lat_lon():
    responses.add(
        responses.GET,
        "https://api.mapbox.com/geocoding/v5/mapbox.places/Chicago.json",
        json={"features": [{"center": [-87.65, 41.85]}]},  # Mapbox returns [lon, lat]
        status=200,
    )
    geocoder = MapboxGeocoder(api_token="test-token")
    lat, lon = geocoder.geocode("Chicago")
    assert (lat, lon) == (41.85, -87.65)

@responses.activate
def test_get_routes_parses_alternatives_and_annotations():
    responses.add(
        responses.GET,
        responses.matchers_any_url_matcher if False else "https://api.mapbox.com/directions/v5/mapbox/driving/-87.65,41.85;-73.98,40.75",
        json={
            "routes": [
                {
                    "distance": 16093.4, "duration": 600,
                    "geometry": {"coordinates": [[-87.65, 41.85], [-73.98, 40.75]]},
                    "legs": [{"annotation": {"distance": [16093.4], "duration": [600]}}],
                },
            ]
        },
        status=200,
    )
    provider = MapboxRouteProvider(api_token="test-token")
    routes = provider.get_routes((41.85, -87.65), (40.75, -73.98))
    assert len(routes) == 1
    assert routes[0].total_distance_miles == pytest.approx(10.0, abs=0.01)
    assert routes[0].segment_distances_m == [16093.4]
    assert routes[0].segment_durations_s == [600]
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest backend/trip/tests/test_mapbox_provider.py -v`
Expected: FAIL (module not defined)

- [ ] **Step 3: Implement `MapboxGeocoder` and `MapboxRouteProvider`** in `backend/trip/providers/mapbox.py` using `requests.get` with a 10s timeout; parse the Geocoding `features[0].center` as `[lon, lat]` (note the inversion to `(lat, lon)`); parse Directions `routes[]` into `RouteGeometry`, converting meters→miles for `total_distance_miles`, reading `legs[].annotation.distance`/`.duration` and flattening across legs into `segment_distances_m`/`segment_durations_s`, and converting `geometry.coordinates` (`[lon, lat]` pairs) into `(lat, lon)` tuples for `coordinates`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest backend/trip/tests/test_mapbox_provider.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/trip/providers/mapbox.py backend/trip/tests/test_mapbox_provider.py
git commit -m "feat: implement Mapbox geocoding and routing provider"
```

---

## Task 8: Open-Meteo weather provider

**Files:**
- Create: `backend/trip/providers/open_meteo.py`
- Test: `backend/trip/tests/test_open_meteo_provider.py`

**Interfaces:**
- Consumes: `WeatherReading`, `WeatherProvider` (Task 6).
- Produces:
  ```python
  class OpenMeteoWeatherProvider:
      def get_forecast(self, points: list[tuple[float, float, datetime]]) -> list[WeatherReading]: ...
  ```
  Consumed by Task 9 (cache-aware wrapper) and Task 12 (real-provider wiring).

**Algorithm note:** group input points by rounded `(lat, lon)` (2 decimals) to minimize distinct locations in the one batched request (`latitude=lat1,lat2,...&longitude=lon1,lon2,...&hourly=wind_speed_10m,rain,snowfall&forecast_days=16`); Open-Meteo returns one object per location (a list when multiple locations are requested) with parallel `hourly.time`/`hourly.wind_speed_10m`/`hourly.rain`/`hourly.snowfall` arrays. For each original point, find the hourly index whose timestamp matches the point's ETA truncated to the top of the hour, and build the corresponding `WeatherReading`, converting Open-Meteo's mm/h rain and cm snowfall to in/hr (`mm / 25.4`, `cm / 2.54`).

- [ ] **Step 1: Write the failing test**

```python
# backend/trip/tests/test_open_meteo_provider.py
import responses
from datetime import datetime, timezone
from trip.providers.open_meteo import OpenMeteoWeatherProvider

@responses.activate
def test_get_forecast_converts_units_and_matches_hour():
    responses.add(
        responses.GET,
        "https://api.open-meteo.com/v1/forecast",
        json={
            "hourly": {
                "time": ["2026-01-01T00:00", "2026-01-01T01:00"],
                "wind_speed_10m": [10.0, 40.0],
                "rain": [0.0, 12.7],     # 12.7mm/h == 0.5 in/hr
                "snowfall": [0.0, 2.54], # 2.54cm/h == 1.0 in/hr
            }
        },
        status=200,
    )
    provider = OpenMeteoWeatherProvider()
    eta = datetime(2026, 1, 1, 1, 15, tzinfo=timezone.utc)  # truncates to 01:00 bucket
    readings = provider.get_forecast([(41.85, -87.65, eta)])
    assert len(readings) == 1
    assert readings[0].wind_mph == pytest.approx(40.0)
    assert readings[0].rain_in_hr == pytest.approx(0.5, abs=0.01)
    assert readings[0].snow_in_hr == pytest.approx(1.0, abs=0.01)
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pytest backend/trip/tests/test_open_meteo_provider.py -v`
Expected: FAIL

- [ ] **Step 3: Implement `OpenMeteoWeatherProvider`** per the algorithm note, with a 10s request timeout.

- [ ] **Step 4: Run test to verify it passes**

Run: `pytest backend/trip/tests/test_open_meteo_provider.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/trip/providers/open_meteo.py backend/trip/tests/test_open_meteo_provider.py
git commit -m "feat: implement Open-Meteo weather provider with batched requests and unit conversion"
```

---

## Task 9: WeatherCache model and cache-aware lookup

**Files:**
- Create: `backend/trip/models.py`
- Create: `backend/trip/migrations/__init__.py`, `backend/trip/migrations/0001_initial.py` (generated)
- Create: `backend/trip/weather_cache.py`
- Test: `backend/trip/tests/test_weather_cache.py`

**Interfaces:**
- Consumes: `WeatherReading`, `WeatherProvider` (Task 6).
- Produces:
  ```python
  class WeatherCache(models.Model):
      lat_rounded: models.FloatField
      lon_rounded: models.FloatField
      forecast_hour: models.DateTimeField
      wind_mph: models.FloatField
      rain_in_hr: models.FloatField
      snow_in_hr: models.FloatField
      fetched_at: models.DateTimeField  # auto_now
      class Meta: unique_together = ("lat_rounded", "lon_rounded", "forecast_hour")

  def get_weather_cached(
      points: list[tuple[float, float, datetime]],
      weather_provider: WeatherProvider,
      ttl_minutes: int = 20,
  ) -> list[WeatherReading]: ...
  ```
  Consumed by Task 11 (search view).

**Algorithm note:** round each point's lat/lon to 2 decimals and truncate its ETA to the top of the hour to form the cache key. Look up all requested keys in one `WeatherCache.objects.filter(...)` query; for keys missing or with `fetched_at` older than `ttl_minutes`, call `weather_provider.get_forecast(...)` only for those points, `update_or_create` the results into `WeatherCache`, then return readings for every originally requested point in the original order (from cache or freshly fetched).

- [ ] **Step 1: Write the failing test** (using `FakeWeatherProvider` from Task 6, asserting the fake is called only once for two overlapping points and not re-called on a second request with a fresh cache)

```python
# backend/trip/tests/test_weather_cache.py
import pytest
from datetime import datetime, timezone
from trip.providers.base import WeatherReading
from trip.providers.fakes import FakeWeatherProvider
from trip.weather_cache import get_weather_cached

@pytest.mark.django_db
def test_cache_avoids_duplicate_provider_calls_for_overlapping_points():
    fake = FakeWeatherProvider(WeatherReading(wind_mph=10, rain_in_hr=0, snow_in_hr=0))
    eta = datetime(2026, 1, 1, 12, 5, tzinfo=timezone.utc)
    points = [(41.85, -87.65, eta), (41.85, -87.65, eta)]  # identical point twice
    readings = get_weather_cached(points, fake, ttl_minutes=20)
    assert len(readings) == 2
    assert fake.call_count == 1  # second point served from the same batched/cached lookup

    second_call_readings = get_weather_cached(points, fake, ttl_minutes=20)
    assert fake.call_count == 1  # still cached, no new provider call
    assert second_call_readings[0].wind_mph == 10
```

(`FakeWeatherProvider` from Task 6 needs a `call_count` attribute incremented in `get_forecast` — add this in Task 6 if not already present; note it here since this test depends on it.)

- [ ] **Step 2: Run test to verify it fails**

Run: `pytest backend/trip/tests/test_weather_cache.py -v`
Expected: FAIL (model/module not defined)

- [ ] **Step 3: Implement `WeatherCache`** in `backend/trip/models.py`, then generate and apply the migration:

Run: `python manage.py makemigrations trip && python manage.py migrate`

- [ ] **Step 4: Implement `get_weather_cached`** in `backend/trip/weather_cache.py` per the algorithm note.

- [ ] **Step 5: Run test to verify it passes**

Run: `pytest backend/trip/tests/test_weather_cache.py -v`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add backend/trip/models.py backend/trip/migrations/ backend/trip/weather_cache.py backend/trip/tests/test_weather_cache.py
git commit -m "feat: add WeatherCache model and cache-aware weather lookup to dedupe upstream calls"
```

---

## Task 10: Request/response serializers with input validation

**Files:**
- Create: `backend/trip/serializers.py`
- Test: `backend/trip/tests/test_serializers.py`

**Interfaces:**
- Consumes: `RiskLevel` (Task 3), `RouteRiskSummary`/`ClassifiedCheckpoint` (Task 5).
- Produces:
  ```python
  class TripSearchRequestSerializer(serializers.Serializer):
      origin: serializers.CharField
      destination: serializers.CharField
      departure_time: serializers.DateTimeField
      load_weight_lbs: serializers.FloatField
      interval_miles: serializers.ChoiceField  # choices=(10, 25, 50)

  class CheckpointSerializer(serializers.Serializer): ...   # mirrors ClassifiedCheckpoint fields
  class RouteSummarySerializer(serializers.Serializer): ...  # mirrors RouteRiskSummary fields, nests CheckpointSerializer
  ```
  Consumed by Task 11 (search view).

- [ ] **Step 1: Write the failing tests** (Review Focus #4: zero/negative load, past departure time, bad interval)

```python
# backend/trip/tests/test_serializers.py
from datetime import datetime, timedelta, timezone
from trip.serializers import TripSearchRequestSerializer

def _valid_payload(**overrides):
    payload = {
        "origin": "Chicago, IL",
        "destination": "Denver, CO",
        "departure_time": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(),
        "load_weight_lbs": 20000,
        "interval_miles": 25,
    }
    payload.update(overrides)
    return payload

def test_valid_payload_is_valid():
    serializer = TripSearchRequestSerializer(data=_valid_payload())
    assert serializer.is_valid(), serializer.errors

def test_rejects_zero_load_weight():
    serializer = TripSearchRequestSerializer(data=_valid_payload(load_weight_lbs=0))
    assert not serializer.is_valid()
    assert "load_weight_lbs" in serializer.errors

def test_rejects_past_departure_time():
    past = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    serializer = TripSearchRequestSerializer(data=_valid_payload(departure_time=past))
    assert not serializer.is_valid()
    assert "departure_time" in serializer.errors

def test_rejects_invalid_interval():
    serializer = TripSearchRequestSerializer(data=_valid_payload(interval_miles=17))
    assert not serializer.is_valid()
    assert "interval_miles" in serializer.errors
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest backend/trip/tests/test_serializers.py -v`
Expected: FAIL

- [ ] **Step 3: Implement the serializers** in `backend/trip/serializers.py`: `load_weight_lbs` with `min_value=1, max_value=200000`; `departure_time` with a `validate_departure_time` rejecting anything `<= timezone.now()` or further than 14 days out; `interval_miles` as `ChoiceField(choices=[10, 25, 50])`; response serializers with plain `Serializer` fields matching `ClassifiedCheckpoint`/`RouteRiskSummary` attribute names exactly (snake_case).

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest backend/trip/tests/test_serializers.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/trip/serializers.py backend/trip/tests/test_serializers.py
git commit -m "feat: add trip search request validation and response serializers"
```

---

## Task 11: Search endpoint — full pipeline orchestration

**Files:**
- Create: `backend/trip/providers_factory.py`
- Modify: `backend/trip/views.py` (add `SearchView`)
- Modify: `backend/trip/urls.py` (add `"search/"` route)
- Test: `backend/trip/tests/test_search_view.py`

**Interfaces:**
- Consumes: everything from Tasks 3–10 (`classify_risk`, `generate_checkpoints`, `summarize_route`, `rank_routes`, `get_weather_cached`, `TripSearchRequestSerializer`, `RouteSummarySerializer`, provider Protocols/fakes).
- Produces: `POST /api/search/` → `200 {"routes": [...]}` (via `RouteSummarySerializer(many=True)`), or `400 {"errors": {...}}` on invalid input.
- `providers_factory.py` exposes `get_geocoder()`, `get_route_provider()`, `get_weather_provider()` — module-level functions `SearchView` calls by reference (not at import time), so tests can `unittest.mock.patch("trip.views.get_geocoder", ...)` etc. to inject fakes without touching the view's code path.

- [ ] **Step 1: Write the failing tests** (patches `trip.views.get_geocoder`/`get_route_provider`/`get_weather_provider` with Task 6 fakes; covers the happy path, the too-close-origin/destination case, and fewer-than-3 routes — Review Focus #4, #5)

```python
# backend/trip/tests/test_search_view.py
import pytest
from unittest.mock import patch
from datetime import datetime, timedelta, timezone
from rest_framework.test import APIClient
from trip.providers.base import RouteGeometry, WeatherReading
from trip.providers.fakes import FakeGeocoder, FakeRouteProvider, FakeWeatherProvider

def _valid_body():
    return {
        "origin": "Chicago, IL",
        "destination": "Denver, CO",
        "departure_time": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(),
        "load_weight_lbs": 20000,
        "interval_miles": 25,
    }

@pytest.mark.django_db
@patch("trip.views.get_weather_provider")
@patch("trip.views.get_route_provider")
@patch("trip.views.get_geocoder")
def test_search_returns_ranked_routes_for_one_route(mock_geocoder, mock_routes, mock_weather):
    mock_geocoder.return_value = FakeGeocoder({"Chicago, IL": (41.85, -87.65), "Denver, CO": (39.74, -104.99)})
    mock_routes.return_value = FakeRouteProvider([
        RouteGeometry(
            coordinates=[(41.85, -87.65), (39.74, -104.99)],
            segment_distances_m=[1600000.0],
            segment_durations_s=[57600.0],
            total_distance_miles=994.2,
            total_duration_s=57600.0,
        )
    ])
    mock_weather.return_value = FakeWeatherProvider(WeatherReading(wind_mph=10, rain_in_hr=0, snow_in_hr=0))

    response = APIClient().post("/api/search/", data=_valid_body(), format="json")

    assert response.status_code == 200
    body = response.json()
    assert len(body["routes"]) == 1
    assert body["routes"][0]["recommended"] is True

@pytest.mark.django_db
@patch("trip.views.get_geocoder")
def test_search_rejects_origin_equal_to_destination(mock_geocoder):
    mock_geocoder.return_value = FakeGeocoder({"Same City": (41.85, -87.65)})
    body = _valid_body()
    body["origin"] = body["destination"] = "Same City"
    response = APIClient().post("/api/search/", data=body, format="json")
    assert response.status_code == 400

def test_search_rejects_invalid_payload():
    response = APIClient().post("/api/search/", data={"origin": "x"}, format="json")
    assert response.status_code == 400
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest backend/trip/tests/test_search_view.py -v`
Expected: FAIL

- [ ] **Step 3: Implement `providers_factory.py`** with `get_geocoder()`/`get_route_provider()`/`get_weather_provider()` constructing the real Mapbox/Open-Meteo classes from `settings.MAPBOX_API_TOKEN` (real implementations arrive in Task 12; for now these can import the Task 7/8 classes directly since they already exist).

- [ ] **Step 4: Implement `SearchView.post`** in `backend/trip/views.py`: validate via `TripSearchRequestSerializer`; call `get_geocoder()` to resolve origin/destination, return 400 (`{"errors": {"origin": "..."}}`) if the two points are within 1 mile of each other; call `get_route_provider().get_routes(...)`; for each returned route call `generate_checkpoints(...)`; collect all checkpoints across all routes and call `get_weather_cached(...)` once; `classify_risk(...)` each checkpoint into a `ClassifiedCheckpoint`; `summarize_route(...)` each route; `rank_routes(...)` the summaries; serialize with `RouteSummarySerializer(many=True)` and return `Response({"routes": serializer.data})`.

- [ ] **Step 5: Wire the URL** — add `path("search/", SearchView.as_view())` to `backend/trip/urls.py`.

- [ ] **Step 6: Run tests to verify they pass**

Run: `pytest backend/trip/tests/test_search_view.py -v`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add backend/trip/providers_factory.py backend/trip/views.py backend/trip/urls.py backend/trip/tests/test_search_view.py
git commit -m "feat: implement /api/search orchestrating geocoding, routing, weather, risk, and ranking"
```

---

## Task 12: Wire real providers end-to-end and manual smoke verification

**Files:**
- Modify: `backend/trip/providers_factory.py:get_geocoder,get_route_provider,get_weather_provider` (confirm real classes are used, reading `MAPBOX_API_TOKEN` from settings)
- Modify: `backend/.env.example` (confirm `MAPBOX_API_TOKEN` documented)

**Interfaces:**
- Consumes: `MapboxGeocoder`, `MapboxRouteProvider` (Task 7), `OpenMeteoWeatherProvider` (Task 8).
- Produces: a working `/api/search/` backed by real external APIs — no new code contract, this task is wiring + manual verification.

- [ ] **Step 1: Confirm `providers_factory.py`** constructs `MapboxGeocoder(api_token=settings.MAPBOX_API_TOKEN)`, `MapboxRouteProvider(api_token=settings.MAPBOX_API_TOKEN)`, `OpenMeteoWeatherProvider()` — adjust if Task 11 left placeholders.

- [ ] **Step 2: Manual smoke test against real APIs** (requires a free Mapbox token in `backend/.env`)

Run: `cd backend && python manage.py runserver`, then in another shell:
```bash
curl -X POST http://localhost:8000/api/search/ -H "Content-Type: application/json" -d '{
  "origin": "Chicago, IL", "destination": "Denver, CO",
  "departure_time": "<tomorrow ISO8601>", "load_weight_lbs": 20000, "interval_miles": 25
}'
```
Expected: `200` with 1–3 routes, each with non-empty `checkpoints`, real `wind_mph`/`rain_in_hr`/`snow_in_hr` values, and exactly one `recommended: true`.

- [ ] **Step 3: Confirm the automated suite still passes** (it doesn't hit real APIs — fakes are patched in)

Run: `pytest backend/ -v`
Expected: PASS (all prior tasks' tests)

- [ ] **Step 4: Commit**

```bash
git add backend/trip/providers_factory.py backend/.env.example
git commit -m "chore: wire real Mapbox/Open-Meteo providers into the search endpoint"
```

---

## Task 13: Backend CI workflow

**Files:**
- Create: `.github/workflows/ci.yml` (job: `backend`)

**Interfaces:**
- Produces: a GitHub Actions workflow running on push/PR: installs `backend/requirements-dev.txt`, runs `ruff check backend/`, runs `pytest backend/` with a Postgres service container.

- [ ] **Step 1: Write `.github/workflows/ci.yml`** with a `backend` job: `actions/checkout`, `actions/setup-python@v5` (3.12), a `postgres:16` service container with health check, `pip install -r backend/requirements-dev.txt`, `ruff check backend/`, `pytest backend/` (env: `DJANGO_SECRET_KEY=ci`, `DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres`).

- [ ] **Step 2: Verify locally** (approximate CI steps)

Run: `cd backend && ruff check . && pytest .`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add .github/workflows/ci.yml
git commit -m "ci: add backend lint and test workflow"
```

---

## Task 14: Frontend project scaffold

**Files:**
- Create: `frontend/package.json`, `frontend/tsconfig.json`, `frontend/vite.config.ts`, `frontend/index.html`
- Create: `frontend/.eslintrc.cjs`, `frontend/.prettierrc`, `frontend/.env.example`
- Create: `frontend/src/main.tsx`, `frontend/src/App.tsx`, `frontend/src/index.css`
- Modify: root `.gitignore` (add `node_modules/`, `dist/` if not already present from Task 1)

**Interfaces:**
- Produces: a Vite+React+TS app that renders a placeholder `App` and can run `vitest`, `eslint`, `tsc --noEmit`.

- [ ] **Step 1: Scaffold via Vite**

Run: `npm create vite@latest frontend -- --template react-ts` (then move into place if it creates a nested dir), `cd frontend && npm install`

- [ ] **Step 2: Add dev dependencies**

Run: `npm install -D vitest @testing-library/react @testing-library/jest-dom jsdom eslint prettier eslint-config-prettier` and runtime deps `npm install react-map-gl mapbox-gl`

- [ ] **Step 3: Configure `vite.config.ts`** with the `test` block (`environment: "jsdom"`, `globals: true`, setup file if needed).

- [ ] **Step 4: Write `.env.example`** (`VITE_MAPBOX_TOKEN`, `VITE_API_BASE_URL`).

- [ ] **Step 5: Replace the Vite template `App.tsx`** with a minimal placeholder (`<div>Weather-Aware Truck Routing</div>`) — full composition happens in Task 22.

- [ ] **Step 6: Verify the scaffold**

Run: `npm run build && npx vitest run && npx eslint src && npx tsc --noEmit`
Expected: all pass (no tests yet is fine — `vitest run` with zero test files exits 0 or reports "no tests found", acceptable at this step)

- [ ] **Step 7: Commit**

```bash
git add frontend/ .gitignore
git commit -m "chore: scaffold Vite + React + TypeScript frontend with lint/test tooling"
```

---

## Task 15: API client and response types

**Files:**
- Create: `frontend/src/api/types.ts`, `frontend/src/api/client.ts`
- Test: `frontend/src/api/client.test.ts`

**Interfaces:**
- Produces:
  ```typescript
  export type RiskLevel = "Low" | "Moderate" | "High" | "Severe" | "No Travel";

  export interface Checkpoint {
    sequence: number;
    distance_miles: number;
    lat: number;
    lon: number;
    eta: string;
    segment_miles: number;
    risk: RiskLevel;
    wind_mph: number;
    rain_in_hr: number;
    snow_in_hr: number;
  }

  export interface RouteSummary {
    route_id: string;
    checkpoints: Checkpoint[];
    route_geometry: [number, number][];
    total_distance_miles: number;
    total_duration_s: number;
    severe_miles: number;
    high_miles: number;
    avg_risk_score: number;
    recommended: boolean;
    caution: boolean;
  }

  export interface TripSearchRequest {
    origin: string;
    destination: string;
    departure_time: string;
    load_weight_lbs: number;
    interval_miles: 10 | 25 | 50;
  }

  export async function searchTrip(request: TripSearchRequest): Promise<RouteSummary[]>;
  ```
  Consumed by Task 18 (TripForm), Task 19 (RouteMap), Task 20 (HeatmapLayer), Task 21 (RouteSummaryPanel), Task 22 (App).

- [ ] **Step 1: Write the failing test** (mocks `global.fetch`)

```typescript
// frontend/src/api/client.test.ts
import { describe, it, expect, vi } from "vitest";
import { searchTrip } from "./client";

describe("searchTrip", () => {
  it("returns parsed routes on success", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ routes: [{ route_id: "0", recommended: true }] }),
    }) as unknown as typeof fetch;

    const routes = await searchTrip({
      origin: "A", destination: "B", departure_time: "2026-01-01T00:00:00Z",
      load_weight_lbs: 10000, interval_miles: 25,
    });
    expect(routes).toHaveLength(1);
    expect(routes[0].recommended).toBe(true);
  });

  it("throws with the server's error message on a non-ok response", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ errors: { origin: "too close to destination" } }),
    }) as unknown as typeof fetch;

    await expect(searchTrip({
      origin: "A", destination: "A", departure_time: "2026-01-01T00:00:00Z",
      load_weight_lbs: 10000, interval_miles: 25,
    })).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/api/client.test.ts`
Expected: FAIL (`client.ts` not defined)

- [ ] **Step 3: Implement `types.ts` and `client.ts`** — `searchTrip` does `fetch(`${import.meta.env.VITE_API_BASE_URL}/api/search/`, { method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(request) })`, throws an `Error` built from `errors` on non-ok, else returns `data.routes`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/api/client.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add frontend/src/api/
git commit -m "feat: add typed API client for the search endpoint"
```

---

## Task 16: `riskColor` pure mapping

**Files:**
- Create: `frontend/src/lib/riskColor.ts`
- Test: `frontend/src/lib/riskColor.test.ts`

**Interfaces:**
- Consumes: `RiskLevel` (Task 15).
- Produces: `export function riskColor(risk: RiskLevel): string` — a hex color, one per risk level, ordered light→severe (e.g. green→yellow→orange→red→black), used consistently by the map, heatmap legend, and summary panel.

- [ ] **Step 1: Write the failing test**

```typescript
// frontend/src/lib/riskColor.test.ts
import { describe, it, expect } from "vitest";
import { riskColor } from "./riskColor";

describe("riskColor", () => {
  it("returns a distinct color for each risk level", () => {
    const levels = ["Low", "Moderate", "High", "Severe", "No Travel"] as const;
    const colors = levels.map(riskColor);
    expect(new Set(colors).size).toBe(5);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/riskColor.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement `riskColor`** with a `Record<RiskLevel, string>` lookup.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/riskColor.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib/riskColor.ts frontend/src/lib/riskColor.test.ts
git commit -m "feat: add risk-level-to-color mapping shared by map, heatmap legend, and summary panel"
```

---

## Task 17: `recommendationDisplay` — caution banner logic

**Files:**
- Create: `frontend/src/lib/recommendationDisplay.ts`
- Test: `frontend/src/lib/recommendationDisplay.test.ts`

**Interfaces:**
- Consumes: `RouteSummary` (Task 15).
- Produces: `export function cautionMessage(route: RouteSummary): string | null` — returns a user-facing caution string when `route.recommended && route.caution`, else `null`.

- [ ] **Step 1: Write the failing tests**

```typescript
// frontend/src/lib/recommendationDisplay.test.ts
import { describe, it, expect } from "vitest";
import { cautionMessage } from "./recommendationDisplay";
import type { RouteSummary } from "../api/types";

const base: RouteSummary = {
  route_id: "0", checkpoints: [], route_geometry: [],
  total_distance_miles: 0, total_duration_s: 0,
  severe_miles: 0, high_miles: 0, avg_risk_score: 0,
  recommended: false, caution: false,
};

describe("cautionMessage", () => {
  it("returns null when the route is not recommended", () => {
    expect(cautionMessage({ ...base, caution: true })).toBeNull();
  });
  it("returns null when recommended but no caution", () => {
    expect(cautionMessage({ ...base, recommended: true, caution: false })).toBeNull();
  });
  it("returns a warning string when recommended and cautioned", () => {
    expect(cautionMessage({ ...base, recommended: true, caution: true })).toMatch(/safest/i);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/recommendationDisplay.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement `cautionMessage`** per the spec's resolved ambiguity #6 wording ("safest of the available routes, not necessarily safe").

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/recommendationDisplay.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib/recommendationDisplay.ts frontend/src/lib/recommendationDisplay.test.ts
git commit -m "feat: add caution-banner message logic for hazardous recommended routes"
```

---

## Task 18: Trip input validation and `TripForm`

**Files:**
- Create: `frontend/src/lib/tripValidation.ts`
- Test: `frontend/src/lib/tripValidation.test.ts`
- Create: `frontend/src/components/TripForm.tsx`

**Interfaces:**
- Consumes: `TripSearchRequest` (Task 15).
- Produces:
  ```typescript
  export interface TripFormErrors {
    origin?: string; destination?: string; departure_time?: string; load_weight_lbs?: string;
  }
  export function validateTripInput(input: Partial<TripSearchRequest>): TripFormErrors;
  ```
  and `TripForm({ onSubmit }: { onSubmit: (request: TripSearchRequest) => void })` — a controlled form for origin, destination, departure datetime, load weight, and an interval_miles `<select>` (10/25/50, default 25), calling `validateTripInput` on submit and only calling `onSubmit` when there are no errors. Consumed by Task 22 (App).

- [ ] **Step 1: Write the failing tests** for `validateTripInput` (mirrors backend bounds from Task 10 for fast client-side feedback)

```typescript
// frontend/src/lib/tripValidation.test.ts
import { describe, it, expect } from "vitest";
import { validateTripInput } from "./tripValidation";

describe("validateTripInput", () => {
  it("flags a non-positive load weight", () => {
    const errors = validateTripInput({ load_weight_lbs: 0 });
    expect(errors.load_weight_lbs).toBeDefined();
  });
  it("flags a missing origin", () => {
    const errors = validateTripInput({ origin: "" });
    expect(errors.origin).toBeDefined();
  });
  it("passes a fully valid input", () => {
    const errors = validateTripInput({
      origin: "Chicago, IL", destination: "Denver, CO",
      departure_time: new Date(Date.now() + 3600_000).toISOString(),
      load_weight_lbs: 20000, interval_miles: 25,
    });
    expect(Object.keys(errors)).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/tripValidation.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement `validateTripInput`** (non-empty origin/destination, `load_weight_lbs > 0`, `departure_time` parseable and in the future).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/tripValidation.test.ts`
Expected: PASS

- [ ] **Step 5: Implement `TripForm.tsx`** (presentational, not test-first per spec) wiring controlled inputs to `validateTripInput` and `onSubmit`.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/lib/tripValidation.ts frontend/src/lib/tripValidation.test.ts frontend/src/components/TripForm.tsx
git commit -m "feat: add trip input validation and the trip request form"
```

---

## Task 19: `RouteMap` — routes and checkpoints on the map

**Files:**
- Create: `frontend/src/components/RouteMap.tsx`

**Interfaces:**
- Consumes: `RouteSummary` (Task 15), `riskColor` (Task 16).
- Produces: `RouteMap({ routes }: { routes: RouteSummary[] })` — a `react-map-gl` `<Map>` with one line layer per route (`route_geometry`), colored by `recommended` (highlighted) vs not, and one marker per checkpoint colored via `riskColor(checkpoint.risk)`, with a popup/tooltip showing ETA and risk on hover or click.

- [ ] **Step 1: Implement `RouteMap.tsx`** using `react-map-gl`'s `<Map>`, `<Source>`/`<Layer>` (type `"line"`) per route geometry, and `<Marker>` per checkpoint. Token from `import.meta.env.VITE_MAPBOX_TOKEN`. (Presentational — no unit test per spec; verified manually in Task 22's dev-server check.)

- [ ] **Step 2: Typecheck and lint**

Run: `npx tsc --noEmit && npx eslint src/components/RouteMap.tsx`
Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add frontend/src/components/RouteMap.tsx
git commit -m "feat: add RouteMap rendering all routes and risk-colored checkpoints"
```

---

## Task 20: `HeatmapLayer` and the 0–48h forecast slider

**Files:**
- Create: `frontend/src/lib/forecastSlider.ts`
- Test: `frontend/src/lib/forecastSlider.test.ts`
- Create: `frontend/src/components/HeatmapLayer.tsx`

**Interfaces:**
- Consumes: `Checkpoint` (Task 15).
- Produces:
  ```typescript
  export function sliderValueToForecastHour(sliderValue: number, departureTime: string): Date;
  // sliderValue is 0-48, returned Date = departureTime + sliderValue hours
  ```
  and `HeatmapLayer({ routes, sliderHour }: { routes: RouteSummary[]; sliderHour: number })` — a `react-map-gl` `<Layer type="heatmap">` built from checkpoints across all routes, weighted by ordinal risk, filtered/faded to checkpoints near `sliderHour`'s forecast window; renders a range `<input type="range" min={0} max={48}>` controlling `sliderHour`.

- [ ] **Step 1: Write the failing test**

```typescript
// frontend/src/lib/forecastSlider.test.ts
import { describe, it, expect } from "vitest";
import { sliderValueToForecastHour } from "./forecastSlider";

describe("sliderValueToForecastHour", () => {
  it("adds the slider's hour offset to the departure time", () => {
    const result = sliderValueToForecastHour(5, "2026-01-01T00:00:00Z");
    expect(result.toISOString()).toBe("2026-01-01T05:00:00.000Z");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/forecastSlider.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement `sliderValueToForecastHour`.**

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/forecastSlider.test.ts`
Expected: PASS

- [ ] **Step 5: Implement `HeatmapLayer.tsx`** (presentational, no unit test per spec) using `sliderValueToForecastHour` to compute the active window and a GeoJSON `FeatureCollection` of checkpoint points with a `risk_score` property feeding the heatmap `weight` expression.

- [ ] **Step 6: Typecheck and lint**

Run: `npx tsc --noEmit && npx eslint src/components/HeatmapLayer.tsx`
Expected: no errors

- [ ] **Step 7: Commit**

```bash
git add frontend/src/lib/forecastSlider.ts frontend/src/lib/forecastSlider.test.ts frontend/src/components/HeatmapLayer.tsx
git commit -m "feat: add weather heatmap layer with 0-48h forecast slider"
```

---

## Task 21: `RouteSummaryPanel`

**Files:**
- Create: `frontend/src/components/RouteSummaryPanel.tsx`
- Create: `frontend/src/components/RiskLegend.tsx`

**Interfaces:**
- Consumes: `RouteSummary` (Task 15), `riskColor` (Task 16), `cautionMessage` (Task 17).
- Produces: `RouteSummaryPanel({ routes }: { routes: RouteSummary[] })` — one card per route (distance, duration, severe/high miles, avg risk, ETA), the recommended card visually highlighted, rendering `cautionMessage(route)` as a banner when non-null. `RiskLegend` renders the 5 risk levels with `riskColor` swatches.

- [ ] **Step 1: Implement `RiskLegend.tsx`** (presentational, maps the 5 `RiskLevel` values through `riskColor`).

- [ ] **Step 2: Implement `RouteSummaryPanel.tsx`** (presentational) using `cautionMessage` and `riskColor`; no unit test per spec.

- [ ] **Step 3: Typecheck and lint**

Run: `npx tsc --noEmit && npx eslint src/components`
Expected: no errors

- [ ] **Step 4: Commit**

```bash
git add frontend/src/components/RouteSummaryPanel.tsx frontend/src/components/RiskLegend.tsx
git commit -m "feat: add route summary cards with recommendation highlight and caution banner"
```

---

## Task 22: App composition and manual verification

**Files:**
- Modify: `frontend/src/App.tsx`

**Interfaces:**
- Consumes: `TripForm` (18), `RouteMap` (19), `HeatmapLayer` (20), `RouteSummaryPanel` (21), `searchTrip` (15).
- Produces: the composed single-page app — `TripForm` submission calls `searchTrip`, stores `RouteSummary[]` in component state, renders `RouteMap` + `HeatmapLayer` + `RouteSummaryPanel` once results arrive; shows a loading state during the request and an error message if `searchTrip` rejects.

- [ ] **Step 1: Implement `App.tsx`** wiring local state (`routes`, `loading`, `error`) and the four components above; plain `useState`, no context/Redux needed at this scope.

- [ ] **Step 2: Manual verification against the running backend**

Run (two terminals): `cd backend && python manage.py runserver` and `cd frontend && npm run dev`; open the dev server URL, submit a real trip, confirm routes render on the map, checkpoints are colored by risk, the heatmap slider updates the layer, and the recommended route's summary card is highlighted (with caution banner if applicable).

- [ ] **Step 3: Full frontend verification**

Run: `cd frontend && npx tsc --noEmit && npx eslint src && npx vitest run && npm run build`
Expected: all pass

- [ ] **Step 4: Commit**

```bash
git add frontend/src/App.tsx
git commit -m "feat: compose trip form, map, heatmap, and summary panel into the full app"
```

---

## Task 23: Frontend CI job

**Files:**
- Modify: `.github/workflows/ci.yml` (add job: `frontend`)

**Interfaces:**
- Produces: a `frontend` job in the existing workflow running on push/PR: `actions/setup-node@v4` (Node 20), `npm ci`, `npx tsc --noEmit`, `npx eslint src`, `npx vitest run`, `npm run build`.

- [ ] **Step 1: Add the `frontend` job** to `.github/workflows/ci.yml`, working-directory `frontend/`.

- [ ] **Step 2: Verify locally** (approximate CI steps)

Run: `cd frontend && npm ci && npx tsc --noEmit && npx eslint src && npx vitest run && npm run build`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add .github/workflows/ci.yml
git commit -m "ci: add frontend typecheck, lint, test, and build job"
```

---

## Task 24: Deployment config and README

**Files:**
- Create: `render.yaml` (repo root)
- Create: `frontend/vercel.json`
- Create: `README.md` (repo root)

**Interfaces:**
- Produces: a Render blueprint (`render.yaml`) defining a Django web service (`backend/`, gunicorn, env vars `DJANGO_SECRET_KEY`/`MAPBOX_API_TOKEN`/`FRONTEND_ORIGIN`/`DATABASE_URL` from a linked Postgres) and a `frontend/vercel.json` setting the response headers from the spec's security-headers table on the static build plus the SPA rewrite rule.

- [ ] **Step 1: Write `render.yaml`** — one `web` service (`backend/`, build: `pip install -r requirements-dev.txt`, start: `gunicorn config.wsgi --bind 0.0.0.0:$PORT`, env `DJANGO_SETTINGS_MODULE=config.settings.prod`) and one `pserv`/managed Postgres database, env vars wired per Global Constraints.

- [ ] **Step 2: Write `frontend/vercel.json`** with a `headers` block applying CSP/`X-Frame-Options`/`Referrer-Policy`/`Permissions-Policy` (from Global Constraints) to all routes, and a rewrite of `/* -> /index.html` for client-side routing.

- [ ] **Step 3: Write root `README.md`** covering: what the app does (2–3 sentences), architecture summary (link to the design doc), local setup for both `backend/` and `frontend/` (env vars, install, run, test commands), deployment notes (Render cold-start caveat from the spec), and a short "Loom walkthrough checklist" (record: trip submission → 3 routes on map → checkpoint risk colors → heatmap slider scrub → recommended route + caution banner if triggered → a quick code tour of the risk/recommendation engines and their tests).

- [ ] **Step 4: Verify render.yaml syntax**

Run: `python -c "import yaml; yaml.safe_load(open('render.yaml'))"`
Expected: no error

- [ ] **Step 5: Commit**

```bash
git add render.yaml frontend/vercel.json README.md
git commit -m "docs: add deployment config for Render/Vercel and project README"
```

---

## Self-Review Notes

- **Spec coverage:** trip input (Task 10/18) · 3 routes (Task 7/11) · configurable-interval checkpoints with ETA (Task 4) · risk classification incl. load rules (Task 3) · recommendation ranking (Task 5) · map with routes/checkpoints/risk/ETA/summary (Task 19/21) · 0–48h heatmap slider (Task 20) · hosted deployment (Task 24) · GitHub repo with incremental commits (every task) · security headers (Task 1, 24) · TDD (Tasks 3,4,5,7,8,9,10,11,15,16,17,18,20) · CI (Task 13, 23).
- **Type consistency:** `RiskLevel` (Task 3) flows unchanged through `ClassifiedCheckpoint`/`RouteRiskSummary` (Task 5), the DRF serializers (Task 10), and the TS `RiskLevel`/`Checkpoint`/`RouteSummary` types (Task 15) — field names kept snake_case end-to-end per Global Constraints to avoid a transform layer.
- **Review Focus:** all 5 items map to a task with an explicit test (listed inline next to each item above).
