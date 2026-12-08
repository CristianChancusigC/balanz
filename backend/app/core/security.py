import hashlib
import secrets

from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_LENGTH = 128

_password_hasher = PasswordHasher(type=Type.ID)
# Dummy Argon2id hash used to keep verification timing consistent when a user does not exist.
_DUMMY_PASSWORD_HASH = _password_hasher.hash("balanz-dummy-timing-password-do-not-use")


def normalize_identifier(value: str) -> str:
    """Normalize email or username by trimming surrounding whitespace and lowercasing."""
    return value.strip().lower()


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against an Argon2id hash."""
    try:
        return _password_hasher.verify(password_hash, plain_password)
    except (VerifyMismatchError, InvalidHashError, VerificationError):
        return False


def verify_dummy_password(plain_password: str) -> None:
    """Perform a dummy Argon2id verification to reduce timing discrepancies."""
    verify_password(plain_password, _DUMMY_PASSWORD_HASH)


def password_needs_rehash(password_hash: str) -> bool:
    return _password_hasher.check_needs_rehash(password_hash)


def generate_session_token() -> str:
    """Generate a high-entropy opaque session token (256 bits)."""
    return secrets.token_urlsafe(32)


def hash_session_token(raw_token: str) -> str:
    """Return the SHA-256 hex digest of an opaque session token for DB persistence."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
