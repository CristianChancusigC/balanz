import time
from collections import deque
from threading import Lock


class LoginRateLimiter:
    """In-memory sliding-window rate limiter for failed login attempts."""

    def __init__(
        self,
        *,
        max_attempts_per_key: int = 5,
        max_attempts_per_ip: int = 20,
        window_seconds: int = 300,
    ) -> None:
        self._max_attempts_per_key = max_attempts_per_key
        self._max_attempts_per_ip = max_attempts_per_ip
        self._window_seconds = window_seconds
        self._key_attempts: dict[str, deque[float]] = {}
        self._ip_attempts: dict[str, deque[float]] = {}
        self._lock = Lock()

    def _prune(self, bucket: deque[float], now: float) -> None:
        cutoff = now - self._window_seconds
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()

    def is_limited(self, *, client_ip: str, identifier: str) -> bool:
        now = time.monotonic()
        composite_key = f"{client_ip}:{identifier}"
        with self._lock:
            key_bucket = self._key_attempts.get(composite_key)
            if key_bucket is not None:
                self._prune(key_bucket, now)
                if len(key_bucket) >= self._max_attempts_per_key:
                    return True

            ip_bucket = self._ip_attempts.get(client_ip)
            if ip_bucket is not None:
                self._prune(ip_bucket, now)
                if len(ip_bucket) >= self._max_attempts_per_ip:
                    return True

        return False

    def record_failure(self, *, client_ip: str, identifier: str) -> None:
        now = time.monotonic()
        composite_key = f"{client_ip}:{identifier}"
        with self._lock:
            key_bucket = self._key_attempts.setdefault(composite_key, deque())
            self._prune(key_bucket, now)
            key_bucket.append(now)

            ip_bucket = self._ip_attempts.setdefault(client_ip, deque())
            self._prune(ip_bucket, now)
            ip_bucket.append(now)

    def clear_key(self, *, client_ip: str, identifier: str) -> None:
        composite_key = f"{client_ip}:{identifier}"
        with self._lock:
            self._key_attempts.pop(composite_key, None)

    def reset(self) -> None:
        with self._lock:
            self._key_attempts.clear()
            self._ip_attempts.clear()


login_rate_limiter = LoginRateLimiter()
