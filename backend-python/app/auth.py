"""Password hashing, MongoDB session auth, and Role-Based Access Control (RBAC)."""

from __future__ import annotations

import hashlib
import hmac
import secrets
from typing import Any

from fastapi import HTTPException
from pymongo.database import Database

PERMISSION_KEYS: tuple[str, ...] = (
    "editTeams",
    "editPlayers",
    "verifyPlayers",
    "editTournaments",
    "manageLinks",
    "manageEnquiries",
    "manageSettings",
    "manageUsers",
)

ROLE_PRESETS: dict[str, dict[str, bool]] = {
    "President": {k: True for k in PERMISSION_KEYS},
    "Secretary": {
        "editTeams": True,
        "editPlayers": True,
        "verifyPlayers": True,
        "editTournaments": True,
        "manageLinks": True,
        "manageEnquiries": True,
        "manageSettings": False,
        "manageUsers": False,
    },
    "Treasurer": {
        "editTeams": False,
        "editPlayers": False,
        "verifyPlayers": False,
        "editTournaments": True,
        "manageLinks": False,
        "manageEnquiries": True,
        "manageSettings": False,
        "manageUsers": False,
    },
    "Club Coordinator": {
        "editTeams": False,
        "editPlayers": True,
        "verifyPlayers": False,
        "editTournaments": False,
        "manageLinks": True,
        "manageEnquiries": False,
        "manageSettings": False,
        "manageUsers": False,
    },
    "Tester": {k: False for k in PERMISSION_KEYS},
}


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    derived = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1, dklen=64)
    return f"{salt}:{derived.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    if ":" not in stored_hash:
        return False
    salt, hex_digest = stored_hash.split(":", 1)
    derived = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1, dklen=64)
    return hmac.compare_digest(derived.hex(), hex_digest)


def resolve_permissions(role: str, raw_perms: dict[str, Any] | None = None) -> dict[str, bool]:
    base = dict(ROLE_PRESETS.get(role, ROLE_PRESETS["Tester"]))
    if isinstance(raw_perms, dict):
        for key in PERMISSION_KEYS:
            if key in raw_perms:
                base[key] = bool(raw_perms[key])
    return base


def sanitize_user(doc: dict[str, Any] | None) -> dict[str, Any] | None:
    if not doc:
        return None
    out = {k: v for k, v in doc.items() if k not in ("_id", "passwordHash")}
    out["permissions"] = resolve_permissions(str(out.get("role") or "Tester"), out.get("permissions"))
    return out


def seed_default_users(db: Database[dict[str, Any]], now_iso: str) -> None:
    if db.users.count_documents({}) > 0:
        return

    default_pw = hash_password("Sportynix@2026")
    users = [
        {
            "id": "usr-president",
            "fullName": "Board President",
            "email": "president@sportynix.lk",
            "phone": "+94 77 100 0001",
            "role": "President",
            "teamId": None,
            "area": "Vavuniya Town",
            "status": "Active",
            "permissions": resolve_permissions("President"),
            "passwordHash": default_pw,
            "source": "board",
            "createdAt": now_iso,
        },
        {
            "id": "usr-secretary",
            "fullName": "Board Secretary",
            "email": "secretary@sportynix.lk",
            "phone": "+94 77 100 0002",
            "role": "Secretary",
            "teamId": None,
            "area": "Vavuniya Town",
            "status": "Active",
            "permissions": resolve_permissions("Secretary"),
            "passwordHash": default_pw,
            "source": "board",
            "createdAt": now_iso,
        },
        {
            "id": "usr-treasurer",
            "fullName": "Board Treasurer",
            "email": "treasurer@sportynix.lk",
            "phone": "+94 77 100 0003",
            "role": "Treasurer",
            "teamId": None,
            "area": "Vavuniya Town",
            "status": "Active",
            "permissions": resolve_permissions("Treasurer"),
            "passwordHash": default_pw,
            "source": "board",
            "createdAt": now_iso,
        },
        {
            "id": "usr-tester",
            "fullName": "System Tester",
            "email": "tester@sportynix.lk",
            "phone": "+94 77 100 0004",
            "role": "Tester",
            "teamId": None,
            "area": "Vavuniya Town",
            "status": "Active",
            "permissions": resolve_permissions("Tester"),
            "passwordHash": default_pw,
            "source": "board",
            "createdAt": now_iso,
        },
    ]
    db.users.insert_many(users)


def get_session_user(db: Database[dict[str, Any]], token: str | None) -> dict[str, Any] | None:
    if not token:
        return None
    sess = db.user_sessions.find_one({"token": token}, {"_id": 0})
    if not sess:
        return None
    user = db.users.find_one({"id": sess["userId"]}, {"_id": 0})
    if not user or user.get("status") != "Active":
        return None
    return sanitize_user(user)


def require_user(db: Database[dict[str, Any]], token: str | None) -> dict[str, Any]:
    user = get_session_user(db, token)
    if not user:
        raise HTTPException(status_code=401, detail="Please sign in to view board data.")
    return user


def require_permission(db: Database[dict[str, Any]], token: str | None, perm_key: str) -> dict[str, Any]:
    user = get_session_user(db, token)
    if not user:
        raise HTTPException(status_code=401, detail="Please sign in to perform this action.")
    perms = user.get("permissions") or {}
    if not perms.get(perm_key, False):
        raise HTTPException(
            status_code=403,
            detail=f"Permission denied: role '{user.get('role')}' does not have '{perm_key}' access.",
        )
    return user
