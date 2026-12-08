from urllib.parse import urlparse

from fastapi import HTTPException, Request, status

STATE_CHANGING_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def _extract_host(url: str) -> str | None:
    parsed = urlparse(url)
    if not parsed.scheme or not parsed.netloc:
        return None
    return parsed.netloc.lower()


def _expected_hosts(request: Request) -> set[str]:
    hosts: set[str] = set()
    for header_name in ("x-forwarded-host", "host"):
        raw = request.headers.get(header_name)
        if raw:
            first = raw.split(",")[0].strip().lower()
            if first:
                hosts.add(first)
    if request.url.netloc:
        hosts.add(request.url.netloc.lower())
    return hosts


def verify_same_origin(request: Request) -> None:
    """Defense-in-depth CSRF check for cookie-authenticated state-changing requests.

    Pairs with SameSite=Lax cookies under Balanz's same-origin topology.
    Rejects cross-site browser requests based on Fetch Metadata (`Sec-Fetch-Site`)
    and `Origin` / `Referer` host verification.
    """
    if request.method.upper() not in STATE_CHANGING_METHODS:
        return

    sec_fetch_site = request.headers.get("sec-fetch-site")
    if sec_fetch_site and sec_fetch_site.strip().lower() == "cross-site":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Solicitud rechazada por política de origen",
        )

    expected = _expected_hosts(request)

    origin = request.headers.get("origin")
    if origin:
        origin_host = _extract_host(origin)
        if not origin_host or origin_host not in expected:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Solicitud rechazada por política de origen",
            )
        return

    referer = request.headers.get("referer")
    if referer:
        referer_host = _extract_host(referer)
        if not referer_host or referer_host not in expected:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Solicitud rechazada por política de origen",
            )
