# Project Decisions Log

This document records every significant decision made while building this
project — what was decided, why, and what was rejected — from initial scope
through the final code review. It consolidates working documents (a design
doc and an implementation plan) that guided the build but aren't part of
this repo's history.

## 1. Context and Intent

This is a take-home technical assessment ("Full Stack Developer —
Weather-Aware Truck Routing"). A truck driver enters a trip (origin,
destination, departure time, load weight); the app proposes up to 3 routes,
samples forecast weather along each at an ETA-aware checkpoint interval,
classifies risk against fixed wind/rain/snow + load-weight rules, recommends
the safest practical route, and visualizes all of it on a map with a 0–48h
weather heatmap slider.

The brief's evaluation rubric: 40% routing/weather/risk/recommendation
logic, 40% UI/map/heatmap smoothness, 15% code quality, 5% documentation.
It explicitly states: **"Prioritize correctness and clarity over extra
features."** That line governed every scope decision below.

## 2. Scope

**Goals:** trip input (origin/destination/departure time/load weight) →
3 routes → ETA-aware checkpoints at a configurable interval → risk
classification per the brief's exact thresholds and load-escalation rules →
route ranking (fewest severe miles → fewest high miles → lowest avg risk →
shortest time) → map with routes/checkpoints/risk/ETA/summary → 0–48h
weather heatmap.

**Non-goals:** real truck routing restrictions (bridge height, HOS, hazmat —
load weight here only feeds risk, not route legality), user accounts/auth,
saved trip history, multi-stop trips, live continuous weather polling,
mobile/offline support.

**Anti-goals (things deliberately avoided even though they'd look
"impressive"):** over-engineering the backend (no microservices, no
Celery/Redis, no Kubernetes) given the brief's explicit code-quality-is-only-15%
and correctness-over-extras framing; inventing unstated business rules where
the brief is ambiguous (see §6); a map/heatmap that's visually rich but
janky under interaction, since the rubric explicitly weights smoothness.

## 3. Architecture and Technology Choices

**Routing / geocoding / weather APIs — Mapbox + Open-Meteo.**
Mapbox (Directions with `alternatives=true`, Geocoding, Mapbox GL JS)
covers routing/geocoding/map-rendering under one free-tier account.
Open-Meteo is free and keyless and supports batched multi-coordinate
requests — important because 3 routes × many checkpoints can mean 100+
weather lookups per search.
*Rejected:* Google Routes + OpenWeatherMap (requires a Google Cloud billing
account even on the free tier — friction for a take-home); OSRM public demo
+ NWS (OSRM's public server isn't meant for sustained use and gives no
alternate-route guarantee; NWS is US-only and awkward per-checkpoint).

**Geocoding — Mapbox, not Open-Meteo's own geocoding API.** Open-Meteo
also offers a free geocoding API, but Mapbox was already a mandatory
dependency regardless of the weather-provider choice — routing
(`alternatives=true`) and map rendering (Mapbox GL JS) have no
Open-Meteo equivalent at all. Given a Mapbox account/token was
unavoidable either way, using it for geocoding too means one provider
to integrate, one adapter/fake pair, one response shape to parse
(including the `country_code` extraction the same-country rule in §10
depends on) — versus a second geocoding provider for zero capability
gain. The city-autocomplete feature (§10) follows the same logic,
reusing Mapbox's geocoding rather than adding a third provider.

**Weather provider rate limiting — per-IP (Open-Meteo), accepted as a
free-tier trade-off.** Open-Meteo's keyless free tier rate-limits by
source IP rather than by account. Render's free hosting tier shares
outbound IPs across customers, so another tenant's traffic can
occasionally exhaust the shared quota and produce a 429 on a request
this app would otherwise make successfully (see §11 for how this was
diagnosed and made to fail gracefully). Two account-based alternatives
were evaluated and rejected:

| | Open-Meteo (chosen) | WeatherAPI.com | OpenWeatherMap |
|---|---|---|---|
| Rate limiting | Per source IP | Per account | Per account |
| Batching | ~100+ locations/request | **None on free tier** — bulk requests are Pro+/Business/Enterprise only | Up to 5 locations/request (`group` endpoint) |
| Calls needed per search (~84 checkpoints, this project's typical case) | 1 | **~84** | ~17 |
| Forecast granularity | Hourly | Hourly | **3-hourly** (coarser than the hourly ETA match `_hour_index` relies on) |

*Rejected:* WeatherAPI.com — no free-tier batching turns 1 request per
search into ~84, a request-fan-out rewrite rather than a provider swap.
OpenWeatherMap — no card required and batches enough to stay well
under its 60-calls/min limit, but trades hourly forecast granularity
for 3-hourly, a real precision loss against what's shipped today. Both
would also need a new adapter, a new fake, new unit tests, and
re-verification that the risk-classification inputs still line up — a
genuine rewrite to fix an occasional, already-gracefully-handled 502
rather than a config change, which the brief's "prioritize correctness
and clarity over extra features" (§1) weighs against. Kept Open-Meteo;
the rate limit is treated as an accepted free-tier trade-off, in the
same category as Render's cold starts and lack of SSH.

**Backend processing — synchronous Django view, no task queue.**
One request does geocode → routes → checkpoints → weather → risk →
recommendation → response, with a Postgres-backed weather cache (keyed on
rounded lat/lon + forecast hour, 20-minute TTL, 2-decimal rounding ≈0.7mi
granularity) so overlapping checkpoints across the 3 routes don't trigger
duplicate external calls.
*Rejected:* Celery + Redis — real infra overhead (worker process, Redis
add-on, polling/websocket plumbing) for something that doesn't need to
survive beyond one request/response cycle. Directly conflicts with the
brief's "extra features" warning.

**Database — PostgreSQL, exactly one table.**
Only `WeatherCache` is persisted. An earlier draft of the design also
proposed `Search`/`Route`/`Checkpoint` tables; dropped on review because
nothing in the goals needs a retrieval-by-ID endpoint and "saved trip
history" is an explicit non-goal — those tables would have been unused
write-only bookkeeping. Route/checkpoint data is computed as plain Python
dataclasses within a single request and serialized directly into the
response. `WeatherCache` itself is plain `FloatField`/`DateTimeField`
columns with a `unique_together` composite constraint — no
PostGIS-specific types, JSON/array columns, or full-text search.

Postgres itself was chosen for platform fit, not a technical
requirement this schema needs: Render's free tier includes a natively
managed, zero-extra-setup Postgres instance, and Django's ORM/tooling
(`dj-database-url`, migrations) treats it as the default first-class
backend — the path of least friction for a free-tier hosted deliverable.
*Rejected:* SQLite (file gets wiped on every redeploy on free-tier
hosting — wrong for a *hosted* deliverable); a vector DB (nothing here is
a similarity-search problem); PostGIS (the only geospatial need is
"round lat/lon for a cache key," which plain floats handle without a
spatial extension); MySQL (not for any technical gap — this schema would
run unchanged on it — but it would've meant provisioning a separate
managed database service outside Render's native offering for zero
schema benefit).

**Checkpoint sampling interval — a single configurable parameter, not
tiered.** The brief says "sample weather every 10 / 25 / 50 miles." Read
literally, that's a sampling-rate parameter (like a frame rate or zoom
level) with three preset options — not an unstated adaptive scheme. Built
as `interval_miles ∈ {10, 25, 50}` (default 25), user-selectable.
*Rejected:* tiered/adaptive sampling (dense near-term, sparse far-term) —
superficially more sophisticated, but the brief never states distance
thresholds for tiers, so building them means inventing unwritten business
rules and adding undocumented complexity nobody asked for.

**Map / heatmap rendering — Mapbox GL JS via `react-map-gl`.** Its native
WebGL heatmap layer is the right tool for the explicitly-graded
"smoothness and performance" criterion.
*Rejected:* Leaflet + Leaflet.heat — simpler and key-free, but its
canvas-based heatmap is visibly less smooth when the slider is scrubbed
quickly.

**Hosting — Vercel (frontend) + Render (backend + Postgres), both free
tier.** Standard split, both support a monorepo subdirectory as the build
root (`rootDir` / Vercel's root-directory setting), so the monorepo
structure (§8) costs nothing on the hosting side. Render's free tier
cold-starts (~30s) after idling — a known, accepted trade-off, called out
in the README for anyone demoing the hosted link. Vercel is on the free
**Hobby** plan.

Render's free instance tier also doesn't support SSH access to the
running service (SSH requires a paid instance type) — for this
assessment that's an accepted limitation, not an oversight: free-tier
logs are still available via the dashboard/API for debugging, and
there's no operational need to shell into the box for a stateless
Django API with no local file state to inspect. If this were a real
production deployment rather than a take-home assessment, upgrading to
a paid instance for SSH access (plus eliminating the cold-start) would
be the natural next step.

**Design pattern usage — one seam, deliberately, nowhere else.** Routing
and weather providers sit behind small interfaces (`RouteProvider`,
`WeatherProvider`, `Geocoder`) with one concrete implementation each
(Mapbox, Open-Meteo) and fakes for testing — a Strategy/Adapter-style seam
justified because it's the one place the app genuinely benefits from
swappability (provider outage, future provider swap, risk-engine tests
independent of network calls). No other part of the app gets a pattern
applied for its own sake — the brief's "design patterns if needed" was read
as permission, not a quota.

## 4. Security

- All secrets via environment variables; `.env` gitignored from the first
  commit, `.env.example` committed instead.
- Django settings split into `base.py` / `dev.py` / `prod.py`.
- Server-side input validation (bounded load weight, departure time window,
  `interval_miles` choice-restricted) before any external API call — both
  for correctness and to stop the backend being used as an open proxy to
  upstream APIs.
- CORS locked to an explicit origin allow-list in production (no wildcard).
- DRF throttling on the search endpoint (the one path that fans out to
  paid-adjacent upstream APIs).
- Security headers: `SECURE_SSL_REDIRECT` + `SECURE_PROXY_SSL_HEADER`
  (required behind Render's TLS-terminating proxy — see §7), HSTS (1yr,
  subdomains, preload), secure cookies, `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY` (via `XFrameOptionsMiddleware`, actually
  installed — see §7), `Referrer-Policy: strict-origin-when-cross-origin`,
  a custom `Permissions-Policy` middleware (Django has no native setting for
  it), and a CSP on the frontend (via `vercel.json`) scoped to `'self'` +
  the actual backend domain + Mapbox's required domains + `worker-src blob:`
  (Mapbox GL JS needs this to run its internal Web Workers under a strict
  CSP).
- `DEFAULT_RENDERER_CLASSES` restricted to `JSONRenderer` — DRF's
  BrowsableAPIRenderer is on by default and needs templates this project
  doesn't configure (see §7).

## 5. Development Methodology — TDD

Risk classification, checkpoint generation, route ranking, provider
parsing, serializers, and the search view were all built red→green→refactor:
write a failing test against the brief's literal rule tables (including
every boundary value), watch it fail, implement, watch it pass. Frontend
pure logic (`riskColor`, `cautionMessage`, `validateTripInput`,
`sliderValueToForecastHour`) followed the same pattern; purely
presentational React components were not written test-first (an explicit,
agreed scope decision — there's no meaningful way to unit-test "does this
WebGL map look right").

## 6. Resolved Ambiguities From the Brief

The brief is silent on several things a wrong guess would have gotten
wrong. Resolved as follows:

1. **How wind/rain/snow combine into one risk level.** Classify each
   dimension independently against its band table, take the **worst**
   across the three, then apply load-escalation as an **upgrade-only**
   step (escalation never downgrades a base level that was already worse
   from rain/snow alone).
2. **Open-Meteo field/unit mapping.** Sustained wind (`wind_speed_10m`),
   not gusts. Rain and snow as two separate fields (matching the brief's
   two separate rows). **Wind is requested in mph explicitly**
   (`wind_speed_unit=mph`) — Open-Meteo's default is km/h, and this was
   actually gotten wrong on the first pass; see §7.
3. **Mile attribution for "severe/high miles."** Each checkpoint owns the
   segment *behind* it (from the previous checkpoint to itself) — in
   practice this means every mile of the route is attributed exactly once
   and segment miles sum to the route total. (This differs from an earlier
   draft of the design doc, which described *forward* attribution —
   corrected here; forward attribution would leave the first interval
   unowned and the final checkpoint owning zero miles.)
4. **Fewer than 3 routes returned.** Mapbox's `alternatives=true` is
   best-effort, not guaranteed. The app handles 1–3 routes without erroring
   and without assuming a fixed count. Verified directly against Mapbox's
   API (bypassing this app entirely) across several very different pairs —
   Chicago↔Denver, NYC↔LA, San Francisco↔LA (a classic 3-distinct-highway
   case: I-5, US-101, CA-1) — and every one came back with 2 routes, never
   3; this is Mapbox's current behavior for these pairs, not a bug or
   limit introduced by this app.
   *Rejected: forcing a third route.* A third option could be coerced by
   re-querying with `exclude=motorway` (or similar) whenever Mapbox
   returns fewer than 3, forcing a path distinct enough to count. Rejected
   because this is a safety tool — fabricating a "third option" by
   deliberately avoiding highways just to fill a slot risks presenting the
   driver a route that's objectively worse (longer, slower, through worse
   terrain) for no reason other than hitting a number, which is the
   opposite of what route comparison is for. It also reads past what the
   brief actually asks: "up to 3 routes," not exactly 3. Showing however
   many *genuinely distinct* routes Mapbox finds (1–3) was kept as the
   correct behavior for a routing-safety app, not a shortfall to patch
   over.
5. **Checkpoints beyond the 0–48h heatmap window.** Risk classification and
   ranking cover the *entire* route regardless of duration (Open-Meteo
   forecasts out to 16 days). The 0–48h heatmap slider is a separate,
   intentionally-bounded visualization of the same underlying data — not a
   second data pipeline.
6. **When the "recommended" route is itself hazardous.** The ranking always
   produces a top choice, even if every route carries severe/no-travel
   mileage. The UI shows an explicit caution banner ("safest of the
   available routes, not necessarily safe") whenever the recommended route
   still contains severe-or-worse mileage, rather than presenting it
   identically to a genuinely low-risk recommendation.
7. **How a checkpoint's ETA is computed.** Not a constant average speed
   over the whole route — `generate_checkpoints` (`checkpoints.py`) builds
   a running total of Mapbox's own per-segment distance *and* duration
   (`segment_distances_m`/`segment_durations_s`, which already reflect
   real road conditions — city streets vs. highway, turns, etc.), then
   linearly interpolates duration *within* whichever segment a checkpoint's
   target distance falls into. A flat average-speed estimate was rejected:
   it would silently mis-time every checkpoint on a route with any mix of
   road types, which in turn would sample weather for the wrong hour at
   every checkpoint — directly undermining the "ETA-aware" requirement
   this entire feature is built around.

## 7. What Went Wrong During the Build, and How It Was Caught

**A live smoke test against the real Mapbox + Open-Meteo APIs (not just the
mocked test suite) caught a real bug:** `RiskLevel` is a `(str, Enum)`, and
`Enum.__str__` shadows the `str` mixin by default — so DRF's `CharField`
(which calls `str()`) was serializing risk as `"RiskLevel.LOW"` instead of
`"Low"`, despite every mocked test passing. Fixed with an explicit
`__str__` override, plus a regression test covering all five risk levels.
This is the reason a live, real-data smoke test was treated as part of the
build, not an optional nice-to-have — it's the only thing that would have
caught this.

**A full independent code review (a fresh reviewer, no context from the
build, instructed to actually run both test suites and probe the live
running app) found three more correctness/security bugs the green test
suite was hiding, and ~12 real UX/robustness gaps.** All of them were fixed,
each with a failing test written first:

- **Open-Meteo returns wind speed in km/h by default; it was stored
  unconverted as mph.** Every wind-based risk level was wrong by a factor
  of ~1.6. The reviewer proved this with a live query where it actually
  flipped which route the app recommended. Fixed by requesting
  `wind_speed_unit=mph` explicitly.
- **`SECURE_SSL_REDIRECT=True` with no `SECURE_PROXY_SSL_HEADER`** is an
  infinite redirect loop behind Render's TLS-terminating proxy — the
  hosted backend would have been completely unreachable, and nothing local
  would have reproduced it. Fixed.
- **Load-escalation boundary conditions used `<= 54` / `<= 44`**, missing
  fractional wind values inside their own bands (e.g. 54.9 mph never
  escalated to No Travel despite being in the 45–54 band). Fixed to
  `< 55` / `< 45`, matching the band functions themselves.
- An ungeocodable address raised an unhandled `IndexError` → 500; a city
  pair with no drivable route silently returned `200 {"routes": []}` with
  no UI feedback; any upstream timeout/5xx was an unhandled 500. Fixed with
  a `GeocodingError` type, an empty-route guard, and a
  `requests.RequestException` → 502 mapping.
- The frontend's error parsing (`new Error(JSON.stringify(data.errors))`)
  produced a blank alert for DRF's throttle/auth response shape
  (`{"detail": ...}`, no `errors` key) and crashed on a non-JSON error body
  before the `ok` check. Fixed with an `errors → detail → status` fallback
  chain.
- DRF's `BrowsableAPIRenderer` was on by default with no templates
  configured — any browser hitting an endpoint directly got a 500. Fixed:
  JSON-only renderer.
- `XFrameOptionsMiddleware` was never installed, so the configured
  `X_FRAME_OPTIONS=DENY` was inert; `Permissions-Policy` had no Django-native
  setting and was simply missing. Both fixed.
- `render.yaml`'s `preDeployCommand` is a paid-instance Render feature,
  and both services are pinned to the free plan — the `WeatherCache`
  migration would have silently never run in production. Fixed by folding
  `migrate` into `buildCommand`, which runs on every plan tier.
- The heatmap slider's "hour zero" was the first checkpoint's ETA rather
  than the actual departure time, and nothing capped the slider at the
  trip's duration — most of a long trip's 0–48h range silently showed a
  blank heatmap. Fixed: departure time threaded through properly, slider
  capped at the trip duration, explicit "no data for this hour" state
  instead of a silent blank map.
- The heatmap's per-point weight (1–5) was unnormalized and
  `heatmap-color` was undefined, so Mapbox's default density ramp
  saturated for any cluster regardless of risk level — Low and No Travel
  looked identical. Fixed: weight normalized to 0–1, color ramp built from
  the same risk palette used everywhere else in the UI.
- The map never fit its viewport to the actual route — on any
  real-distance trip, the route ran off-screen immediately after search.
  Fixed with a computed bounding box + `fitBounds`. Likely the single
  highest-visual-impact fix in the whole review.
- A dense/long route could produce hundreds of distinct weather-lookup
  locations in one unbatched request, risking a URL-too-long failure with
  no error handling. Fixed: requests chunked into batches of 100 locations.
- `_hour_index` raised an unhandled `ValueError` for any ETA past
  Open-Meteo's 16-day forecast window (reachable since departure can be up
  to 14 days out, plus trip duration). Fixed: clamps to the nearest
  available hour.
- Test coverage gaps were backfilled: the ranking's three untested
  tie-breakers (fewest-high-miles, lowest-avg-risk, shortest-time — three
  quarters of the graded preference order), the view returning exactly one
  `recommended: true` among multiple routes, and the Open-Meteo
  multi-location response-parsing branch (the one every real multi-route
  search actually takes, previously only exercised in its single-location
  form).

**Deferred (flagged, not fixed — judged genuinely minor, left for a human
call):** `segment_miles`'s backward-attribution wording mismatch against an
earlier design-doc draft (the code's behavior is arguably the better rule;
only the doc wording was stale); a fragile `id()`-based join key in the
search view; no `max_length` on free-text address fields; no
submit-disabled state on the trip form during a search; legacy Mapbox
Geocoding v5 vs. current v6; gunicorn's default timeout vs. worst-case
upstream latency; `WeatherCache` rows are never pruned; the full
`overview=full` route polyline is sent to the client uncompressed/unsimplified;
hundreds of DOM `<Marker>` elements at the densest checkpoint interval will
stutter on pan/zoom; the frontend inherited some unmodified Vite
boilerplate CSS; Prettier isn't enforced in CI; Python dependencies are
version ranges, not exact pins; the README's deployment checklist didn't
originally call out `ALLOWED_HOSTS`.

## 8. Repository Structure — Monorepo

Backend (`backend/`) and frontend (`frontend/`) live in one repository,
deliberately:

- The brief asks for "a GitHub repository" — singular.
- One engineer built both halves of a single coupled feature (the API
  contract between the risk engine and the frontend's types has to stay in
  lockstep); a cross-stack change belongs in one commit, not a coordinated
  two-repo dance.
- Both Render and Vercel natively support "this is a subdirectory of a
  bigger repo," so the monorepo costs nothing on the deployment side.

A split into separate repos would make sense if the two sides had
genuinely independent release cadences, separate owning teams, or either
side needed to be reused by multiple different consumers — none of which
applies here.

## 9. Git Branching Strategy

- **`main`** — kept empty (a single initialization commit). Nothing is
  merged here directly.
- **`develop`** — the integration branch PRs target. Also starts empty.
- **`feature/weather-aware-truck-routing`** — contains the full,
  linear implementation history (one commit per build step, TDD red→green
  cycles visible in the log) and is what gets opened as a pull request
  against `develop` for review.

This mirrors a standard trunk/feature-branch + PR review workflow rather
than committing the implementation directly to `main` — chosen specifically
so the work can be reviewed as a PR rather than as a wall of pre-existing
history on the default branch.

Internal planning documents that guided the build (a design doc covering
every item in §3 and §6 in more detail, and a 24-task TDD implementation
plan) were used as working documents during development but are not
included in this repository — their substance is captured above.

## 10. Post-Merge Iteration (UI polish, autocomplete, country rule)

After the initial implementation was reviewed and merged into `develop`,
a second round of work landed on `feature/city-autocomplete-and-validation-parity`,
driven by actual visual/usability feedback on the hosted deployment
(screenshots of the real running app, not just code review):

**UI styling pass.** The first hosted screenshot showed labels and inputs
crammed together with no spacing — `index.css` was still the unmodified
Vite template stylesheet, styled for a landing page that no longer
existed in this app. Replaced it with a real design system (spacing/color
tokens, light+dark palettes), restructured the trip form into labeled
fields in a responsive grid, and styled the route summary cards and risk
legend consistently. This was flagged as a deferred "Minor" in the final
review (§7) and is now fixed.

**Frontend/backend validation parity.** Audited `validateTripInput`
(frontend) against `TripSearchRequestSerializer` (backend) and found 3
real gaps: no max load weight (backend caps at 200,000 lbs), no max
departure-time window (backend caps at 14 days out), and no
`interval_miles` choice restriction on the frontend. Fixed all three so a
client can no longer submit a value the backend would reject anyway.

**Frontend validation moved to Zod.** `validateTripInput` was a
hand-rolled set of if-checks; replaced with a Zod schema on request,
keeping the exact same `validateTripInput(input) -> TripFormErrors`
signature so nothing calling it had to change. All existing tests pass
unchanged against the new implementation.

**Search call moved to React Query.** `App`'s manual
`useState(loading/error) + try/catch` around `searchTrip` was replaced
with `@tanstack/react-query`'s `useMutation` on request, for standard
data-fetching state management (`isPending`/`isError`/`data`) instead of
hand-rolled equivalents.

**Shared components extracted.** `Button` and `FormField` were pulled out
of `TripForm` into `components/common/` so button styling/disabled-state
and the label+input+error layout live in one place rather than being
duplicated per field — also on request, after noticing the form had no
reusable primitives despite five near-identical fields.

**City autocomplete.** Origin and destination are now
`CityAutocompleteInput` (debounced 300ms, 2-character minimum) querying
Mapbox's geocoding autocomplete — the same provider already used
server-side, so no new API dependency.

**Origin/destination restricted to the same country.** This product is
for domestic trucking, so a cross-country trip is treated as invalid, not
just unusual. Decided and enforced in two places, deliberately:
- **Backend (authoritative):** `Geocoder.geocode()` now returns a
  `GeocodeResult(lat, lon, country_code)` instead of a bare tuple, with
  `country_code` parsed from Mapbox's response context. `SearchView`
  rejects the request with a 400 if origin and destination resolve to
  different countries (skipped, not blocked, if either country is
  unknown — missing geocoding metadata shouldn't block a trip).
- **Frontend (UX nudge, not enforcement):** once an origin is selected,
  destination's autocomplete suggestions are filtered to that country via
  Mapbox's own `country` parameter, so the restriction is discoverable
  before submit instead of only surfacing as a 400 after.
A client-only restriction was deliberately rejected as insufficient — the
frontend narrows *suggestions*, but someone can still type an unlisted
destination by hand, so the rule only actually holds if the backend
enforces it independently. This mirrors the project's standing rule from
§7: never trust a client-only check for a real business rule.

**A real TDD process slip, caught by verifying rather than assuming.**
While adding the cross-country rejection test, the implementation had
already been written before the test (a one-off deviation from the
project's red-green discipline). Verifying it honestly — temporarily
removing the check and re-running the test — revealed the test was a
*false positive*: it passed with or without the check, because it reused
an empty `FakeRouteProvider` that independently triggers the existing
"no route found" 400 through a different code path. Fixed by giving the
test a real, non-empty route and weather fake, so a 400 could only come
from the country check itself; confirmed true RED (200, not a false 400)
before re-adding the implementation. Recorded here because it's the same
category of near-miss as the `RiskLevel.__str__` bug in §7 — a green
suite that wasn't actually testing what it claimed to.

## 11. Live Debugging — Intermittent 502 on `/api/search/`

After the hosted app was reachable end-to-end, real search requests
against production started returning `502 {"detail": "The weather
service is temporarily unavailable"}` while `/api/health/` stayed green.

**The error message itself was undiagnosable.** `SearchView` deliberately
returns a generic 502 on any `requests.RequestException` from the
provider calls (§7), so the client never sees the real upstream error —
correct for not leaking upstream details to a caller, but it also meant
Render's logs showed nothing but the access-log line for the failed
request, no traceback. Fixed by adding `logger.exception(...)` in both
`except requests.RequestException` blocks in `views.py` before returning
the 502, so the real exception is captured server-side without changing
what the client sees.

**Root cause, found via the real traceback:** `requests.exceptions.
HTTPError: 429 Client Error: Too Many Requests` from Open-Meteo. The same
request against the same Open-Meteo URL returned `200` when run from a
different machine's IP, confirming this isn't a bug in how we call the
API — Render's free tier shares outbound IPs across many customers'
services, and Open-Meteo rate-limits unauthenticated requests per
source IP. Another tenant sharing that IP can exhaust the quota and
produce a 429 on a request we'd otherwise make successfully.

**Fix: bounded retry with backoff on 429** in
`OpenMeteoWeatherProvider._get_with_retry` (`providers/open_meteo.py`) —
retries, honoring the response's `Retry-After` header when present and
falling back to exponential backoff otherwise. This absorbs a transient
shared-IP rate limit without hiding a persistent one — after
`MAX_RETRIES` the `HTTPError` still propagates and the client still sees
the existing, honest 502 (§3 covers why this rate limit is an accepted
trade-off rather than something eliminated outright).

**Second-order bug introduced by that fix, caught the same way.** The
first version retried 3 times with uncapped backoff (1s/2s/4s) and
trusted `Retry-After` verbatim. Re-testing live after deploying it
produced a *new* failure: a raw, unhandled-error HTML page (not our JSON
502) from a request that took over 30 seconds. The real traceback
(visible now thanks to the logging fix above) showed gunicorn's own
`WORKER TIMEOUT` firing *inside* `time.sleep(delay)` — gunicorn's sync
worker has a 30s default request timeout, and the retry backoff had
pushed total request time past it, so gunicorn killed the worker
mid-request before our own 502 handling ever got a chance to run.
Fixed by: capping the retry delay at `MAX_RETRY_DELAY_S` regardless of
source (our own backoff or an untrusted `Retry-After` value, which could
otherwise ask us to sleep arbitrarily long), lowering `MAX_RETRIES` from
3 to 2 to shrink the worst case, and raising gunicorn's own
`--timeout` to 90s in `render.yaml`'s `startCommand` for headroom. The
lesson generalizes: a retry/backoff fix changes a request's worst-case
latency, and that latency has to be checked against every timeout in the
chain (gunicorn, not just the HTTP client), not just against whether the
retry logic is "correct" in isolation.

This live debugging is also what surfaced the weather-provider and
geocoding-provider decisions recorded in §3 — the rate limit behind this
502 is the same one that section's provider comparison weighs against
switching away from Open-Meteo.
