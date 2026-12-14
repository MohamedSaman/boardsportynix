"""Shared validation, ID generation, and link-status helpers."""

from __future__ import annotations

import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException
from pymongo.database import Database

NIC_PATTERN = re.compile(r"^(\d{9}[VvXx]|\d{12})$")
ACCENT_PALETTE = [
    "#0A8442",
    "#0EA5E9",
    "#6366F1",
    "#F59E0B",
    "#10B981",
    "#EC4899",
    "#14B8A6",
    "#8B5CF6",
]


def strip_id(doc: dict[str, Any] | None) -> dict[str, Any] | None:
    if doc is None:
        return None
    return {k: v for k, v in doc.items() if k != "_id"}


def now_utc(offset_seconds: int = 0) -> datetime:
    return datetime.now(timezone.utc) + timedelta(seconds=offset_seconds)


def to_iso_z(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def parse_iso_datetime(value: str) -> datetime:
    raw = (value or "").strip()
    if not raw:
        raise HTTPException(status_code=400, detail="Expiry date & time is required.")
    if raw.endswith("Z"):
        raw = raw[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(raw)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid expiry date format.") from exc
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def enrich_link(doc: dict[str, Any]) -> dict[str, Any]:
    item = strip_id(doc) or {}
    is_active = bool(item.get("isActive", True))
    max_uses = item.get("maxUses")
    used_count = int(item.get("usedCount") or 0)

    is_expired = False
    expires_at = item.get("expiresAt")
    if expires_at:
        try:
            is_expired = parse_iso_datetime(str(expires_at)) <= now_utc()
        except HTTPException:
            is_expired = False

    if not is_active:
        effective = "Revoked"
    elif is_expired:
        effective = "Expired"
    elif max_uses is not None and used_count >= int(max_uses):
        effective = "Limit Reached"
    else:
        effective = "Active"

    item["isActive"] = is_active
    item["isExpired"] = is_expired
    item["effectiveStatus"] = effective
    return item


def normalize_and_validate_nic(raw_nic: str) -> str:
    nic = (raw_nic or "").strip().upper()
    if not NIC_PATTERN.match(nic):
        raise HTTPException(
            status_code=400,
            detail="Valid Sri Lankan NIC number is required (e.g. 199812345678 or 981234567V).",
        )
    return nic


def make_short_code(name: str) -> str:
    parts = [p for p in re.split(r"\s+", name.strip()) if p]
    if len(parts) >= 2:
        return (parts[0][0] + parts[1][0]).upper()
    clean = re.sub(r"[^A-Za-z0-9]", "", name).upper()
    return (clean[:2] or "VC").ljust(2, "X")


def next_team_code_and_rank(db: Database[dict[str, Any]]) -> tuple[str, int, str]:
    count = db.teams.count_documents({}) + 1
    code = f"SPX-VAV-{count:03d}"
    accent = ACCENT_PALETTE[(count - 1) % len(ACCENT_PALETTE)]
    return code, count, accent


def create_auto_member_link(
    db: Database[dict[str, Any]],
    team_id: str,
    team_name: str,
) -> dict[str, Any]:
    slug = re.sub(r"[^a-z0-9]+", "-", team_name.lower()).strip("-")[:18] or "club"
    token = f"{slug}-{secrets.token_hex(3)}"
    link_doc = {
        "id": f"lnk-{secrets.token_hex(4)}",
        "token": token,
        "type": "member",
        "title": f"{team_name} — Squad Member Registration",
        "teamId": team_id,
        "targetRole": None,
        "createdBy": "Sportynix Board System",
        "createdAt": to_iso_z(now_utc()),
        "expiresAt": to_iso_z(now_utc(3600 * 24 * 7)),
        "maxUses": 25,
        "usedCount": 0,
        "isActive": True,
        "notes": f"Share this invite link with players to join {team_name} with their Sri Lankan NIC & cricket profile.",
    }
    db.registration_links.insert_one(link_doc)
    return enrich_link(link_doc)
