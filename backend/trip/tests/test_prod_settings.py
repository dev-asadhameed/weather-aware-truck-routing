import importlib


def test_prod_settings_configure_secure_proxy_ssl_header(monkeypatch):
    # Render (and most PaaS hosts) terminate TLS at an edge proxy and forward
    # over plain HTTP with X-Forwarded-Proto: https. Without this setting,
    # request.is_secure() is False behind the proxy, so SECURE_SSL_REDIRECT
    # issues a redirect the proxy immediately undoes -> infinite redirect loop.
    monkeypatch.setenv("FRONTEND_ORIGIN", "https://example.com")
    monkeypatch.setenv("DJANGO_SECRET_KEY", "test-secret-key-for-tests")

    from config.settings import prod

    importlib.reload(prod)

    assert prod.SECURE_PROXY_SSL_HEADER == ("HTTP_X_FORWARDED_PROTO", "https")
