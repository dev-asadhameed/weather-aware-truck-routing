from rest_framework.test import APIClient


def test_health_returns_json_for_a_real_browsers_accept_header():
    # DRF's BrowsableAPIRenderer is on by default and needs templates/
    # staticfiles this project doesn't configure -> a plain browser hit
    # on any endpoint 500s instead of just getting JSON back. A real browser
    # sends a */*;q=0.8 fallback alongside text/html, which should still
    # negotiate to JSON once BrowsableAPIRenderer is gone.
    response = APIClient().get(
        "/api/health/",
        HTTP_ACCEPT="text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    )
    assert response.status_code == 200
    assert response["Content-Type"].startswith("application/json")


def test_responses_set_x_frame_options_deny():
    response = APIClient().get("/api/health/")
    assert response["X-Frame-Options"] == "DENY"


def test_responses_set_permissions_policy():
    # Django has no built-in setting for this one (unlike X-Frame-Options,
    # HSTS, nosniff, referrer-policy), so it needs its own middleware.
    response = APIClient().get("/api/health/")
    assert response["Permissions-Policy"] == "geolocation=(), camera=(), microphone=()"
