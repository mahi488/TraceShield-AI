from datetime import datetime, timedelta, timezone

import jwt
from pwdlib import PasswordHash

from fastapi import HTTPException, status

from backend.database import DB_NAME


password_hash = PasswordHash.recommended()

ALGORITHM = "HS256"


def hash_password(password: str) -> str:
    return password_hash.hash(password)


def verify_password(password: str, hashed_password: str) -> bool:
    return password_hash.verify(password, hashed_password)


def create_access_token(
    user_id: int,
    expires_minutes: int,
) -> str:
    from dotenv import dotenv_values
    import os

    config = dotenv_values(".env")
    secret_key = os.getenv("JWT_SECRET_KEY") or config.get(
        "JWT_SECRET_KEY"
    )

    if not secret_key:
        raise RuntimeError("JWT_SECRET_KEY is not configured")

    expire = datetime.now(timezone.utc) + timedelta(
        minutes=expires_minutes
    )

    payload = {
        "sub": str(user_id),
        "exp": expire,
        "iat": datetime.now(timezone.utc),
    }

    return jwt.encode(payload, secret_key, algorithm=ALGORITHM)


def decode_access_token(token: str) -> dict:
    from dotenv import dotenv_values
    import os

    config = dotenv_values(".env")
    secret_key = os.getenv("JWT_SECRET_KEY") or config.get(
        "JWT_SECRET_KEY"
    )

    if not secret_key:
        raise RuntimeError("JWT_SECRET_KEY is not configured")

    try:
        return jwt.decode(
            token,
            secret_key,
            algorithms=[ALGORITHM],
        )
    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        )