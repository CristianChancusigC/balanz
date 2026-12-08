import argparse
import getpass
import os
import sys
from collections.abc import Sequence

from pydantic import ValidationError
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.security import normalize_identifier
from app.db.session import SessionLocal
from app.modules.users.models import Profile, UserRole
from app.modules.users.schemas import AdminCreateUserRequest
from app.modules.users.service import create_user


def create_admin_command(
    db: Session,
    *,
    email: str,
    username: str,
    display_name: str,
    password: str,
) -> tuple[int, str]:
    """Create the initial admin account idempotently.

    Returns (exit_code, message).
    """
    try:
        validated = AdminCreateUserRequest(
            email=email,
            username=username,
            display_name=display_name,
            password=password,
            role=UserRole.ADMIN,
        )
    except ValidationError as exc:
        first_error = exc.errors()[0].get("msg", "Datos inválidos")
        return 1, f"Error de validación: {first_error}"

    normalized_email = normalize_identifier(validated.email)
    normalized_username = normalize_identifier(validated.username)

    existing = db.execute(
        select(Profile).where(
            or_(Profile.email == normalized_email, Profile.username == normalized_username)
        )
    ).scalar_one_or_none()

    if existing is not None:
        if (
            existing.email == normalized_email
            and existing.username == normalized_username
            and existing.role == UserRole.ADMIN.value
        ):
            return (
                0,
                f"El administrador '{existing.username}' ({existing.email}) ya existe; no se realizaron cambios.",
            )
        return (
            1,
            f"Conflicto: ya existe una cuenta con email '{existing.email}' o username '{existing.username}'.",
        )

    created = create_user(
        db,
        email=validated.email,
        username=validated.username,
        display_name=validated.display_name,
        password=validated.password,
        role=UserRole.ADMIN,
    )
    return 0, f"Administrador creado correctamente: {created.username} ({created.email})"


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m app.cli", description="CLI administrativa de Balanz")
    subparsers = parser.add_subparsers(dest="command", required=True)

    admin_parser = subparsers.add_parser(
        "create-admin",
        help="Crear la cuenta administradora inicial de forma idempotente",
    )
    admin_parser.add_argument("--email", default=os.getenv("BALANZ_ADMIN_EMAIL"))
    admin_parser.add_argument("--username", default=os.getenv("BALANZ_ADMIN_USERNAME"))
    admin_parser.add_argument("--display-name", default=os.getenv("BALANZ_ADMIN_DISPLAY_NAME"))
    admin_parser.add_argument("--password", default=os.getenv("BALANZ_ADMIN_PASSWORD"))
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)

    if args.command == "create-admin":
        email = args.email or input("Email del administrador: ").strip()
        username = args.username or input("Username del administrador: ").strip()
        display_name = args.display_name or input("Nombre visible: ").strip()
        password = args.password or getpass.getpass("Contraseña (mín. 8 caracteres): ")

        with SessionLocal() as db:
            code, message = create_admin_command(
                db,
                email=email,
                username=username,
                display_name=display_name,
                password=password,
            )
        stream = sys.stdout if code == 0 else sys.stderr
        print(message, file=stream)
        return code

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
