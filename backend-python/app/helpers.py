"""Shared validation, normalization, ID generation, and mobile verification helpers."""

from __future__ import annotations

import json
import re
import secrets
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException
from pymongo.database import Database

NIC_PATTERN = re.compile(r"^(\d{9}[VvXx]|\d{12})$")
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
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


def normalize_email(raw_email: str) -> str:
    return (raw_email or "").strip().lower()


def normalize_phone_sl(raw_phone: str) -> str:
    """Normalize Sri Lankan phone formats (+94 77..., 077..., 77...) to digits E.164 (94XXXXXXXXX)."""
    digits = re.sub(r"\D+", "", raw_phone or "")
    if not digits:
        return ""
    if digits.startswith("0094") and len(digits) >= 13:
        digits = "94" + digits[4:]
    elif digits.startswith("0") and len(digits) == 10:
        digits = "94" + digits[1:]
    elif len(digits) == 9 and digits.startswith("7"):
        digits = "94" + digits
    return digits


def validate_email_and_phone(raw_email: str, raw_phone: str, require_both: bool = True) -> tuple[str, str]:
    email_norm = normalize_email(raw_email)
    phone_norm = normalize_phone_sl(raw_phone)
    if require_both:
        if not email_norm or not EMAIL_PATTERN.match(email_norm):
            raise HTTPException(
                status_code=400,
                detail="Valid player Email is required so Sportynix Mobile App login can verify the account.",
            )
        if not phone_norm or len(phone_norm) < 9:
            raise HTTPException(
                status_code=400,
                detail="Valid Phone number is required so Sportynix Mobile App login can verify the account.",
            )
    return email_norm, phone_norm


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


def recalculate_team_verification(db: Database[dict[str, Any]], team_id: str | None) -> None:
    """Update team verifiedPlayersCount, appVerified, and verificationStatus based on squad."""
    if not team_id:
        return
    squad = list(db.players.find({"teamId": team_id}, {"appVerified": 1, "isCaptain": 1, "sportRate": 1}))
    total = len(squad)
    verified_players = [p for p in squad if p.get("appVerified")]
    verified_count = len(verified_players)
    captain_verified = any(p.get("appVerified") and p.get("isCaptain") for p in squad)

    if verified_count == 0:
        app_verified = False
        verification_status = "Unverified"
    elif captain_verified or verified_count >= 7 or (total > 0 and verified_count == total):
        app_verified = True
        verification_status = "App Verified"
    else:
        app_verified = False
        verification_status = "Partially Verified"

    rated = [float(p.get("sportRate") or 0) for p in verified_players if float(p.get("sportRate") or 0) > 0]
    avg_rating = round(sum(rated) / len(rated), 1) if rated else 0.0

    updates: dict[str, Any] = {
        "verifiedPlayersCount": verified_count,
        "appVerified": app_verified,
        "verificationStatus": verification_status,
    }
    if avg_rating > 0:
        updates["teamSportRating"] = avg_rating

    db.teams.update_one({"id": team_id}, {"$set": updates})


def _django_headers(cfg: dict[str, Any]) -> dict[str, str]:
    api_key = str(cfg.get("apiKey") or "").strip()
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
        headers["x-api-key"] = api_key
    return headers


def notify_django_pending_registration(
    db: Database[dict[str, Any]],
    entity_type: str,
    record: dict[str, Any],
) -> None:
    """Best-effort push to Django mobile backend when a team or player is registered on Board."""
    cfg = db.mobile_sync_config.find_one({"id": 1}, {"_id": 0}) or {}
    base_url = str(cfg.get("baseUrl") or "").strip().rstrip("/")
    api_key = str(cfg.get("apiKey") or "").strip()
    if not base_url or not api_key:
        return

    url = f"{base_url}/board-sync/pending-users/"
    body = json.dumps({"entityType": entity_type, "record": record}).encode("utf-8")
    req = urllib.request.Request(url, data=body, headers=_django_headers(cfg), method="POST")
    try:
        with urllib.request.urlopen(req, timeout=4) as resp:
            status_code = resp.status
        db.mobile_sync_logs.insert_one({
            "id": f"sync-{secrets.token_hex(4)}",
            "direction": "push",
            "entityType": entity_type,
            "recordsSynced": 1,
            "status": "Success",
            "message": f"Pushed new {entity_type} ({record.get('id')}) to Django backend ({status_code}).",
            "createdAt": to_iso_z(now_utc()),
        })
    except Exception as exc:
        db.mobile_sync_logs.insert_one({
            "id": f"sync-{secrets.token_hex(4)}",
            "direction": "push",
            "entityType": entity_type,
            "recordsSynced": 0,
            "status": "Error",
            "message": f"Pending push to Django failed for {record.get('id')}: {exc}",
            "createdAt": to_iso_z(now_utc()),
        })


def query_django_verify_lookup(
    db: Database[dict[str, Any]],
    email: str,
    phone: str,
) -> dict[str, Any]:
    """Query configured Django mobile backend to check if email + phone is logged in/verified."""
    cfg = db.mobile_sync_config.find_one({"id": 1}, {"_id": 0}) or {}
    base_url = str(cfg.get("baseUrl") or "").strip().rstrip("/")
    api_key = str(cfg.get("apiKey") or "").strip()
    if not base_url or not api_key:
        return {
            "configured": False,
            "verified": False,
            "message": "Mobile Backend API Base URL & API Key are not configured yet.",
        }

    url = f"{base_url}/board-sync/verify-lookup/"
    body = json.dumps({
        "email": normalize_email(email),
        "phone": phone,
        "phoneNormalized": normalize_phone_sl(phone),
    }).encode("utf-8")
    req = urllib.request.Request(url, data=body, headers=_django_headers(cfg), method="POST")
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        return {"configured": True, **data}
    except urllib.error.HTTPError as exc:
        return {
            "configured": True,
            "verified": False,
            "message": f"Django API returned HTTP {exc.code} during verification lookup.",
        }
    except Exception as exc:
        return {
            "configured": True,
            "verified": False,
            "message": f"Could not reach Django Mobile Backend ({base_url}): {exc}",
        }
