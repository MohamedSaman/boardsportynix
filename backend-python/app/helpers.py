"""Shared validation, normalization, ID generation, and mobile verification helpers."""

from __future__ import annotations

import re
import secrets
import unicodedata
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException
from pymongo.database import Database

from .identity import normalize_email, normalize_phone as normalize_phone_sl

NIC_PATTERN = re.compile(r"^(\d{9}[VvXx]|\d{12})$")
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$")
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

# Known typo aliases -> canonical club names (normalized lowercase key -> display name)
CLUB_NAME_ALIASES: dict[str, str] = {
    "sarswathi sports club": "Saraswathy Sports Club",
    "saraswathy sports club": "Saraswathy Sports Club",
    "ilayatharagi sports club": "Ilayatharagai Sports Club",
    "ilayatharagai sports club": "Ilayatharagai Sports Club",
    "loards sports club": "Lords Sports Club",
    "star squard": "Star Squad",
    "rcc sports club": "RCC Sports Club",
    "vsr sports club": "VSR Sports Club",
    "xi kings sports club": "XI Kings Sports Club",
    "e one star sports club": "E One Star Sports Club",
    "malaimakal sports club": "MalaiMakal Sports Club",
    "malarmakal sports club": "MalarMakal Sports Club",
    "star boyz cricket club": "Star Boyz Cricket Club",
}

PRESERVE_ACRONYMS = {"RCC", "VSR", "XI", "CC", "SC", "FC", "SL", "U19", "U21"}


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


def clean_email(raw_email: str) -> tuple[str, str, str]:
    """Sanitize and auto-fix obvious email typos.

    Returns (display_email, normalized_email, status) where status is one of:
    'valid', 'auto_fixed', 'invalid', 'missing'.
    """
    raw = unicodedata.normalize("NFKC", str(raw_email or "")).strip()
    if not raw or raw.lower() in ("no", "none", "nil", "n/a", "-", "--", "."):
        return "", "", "missing"

    if EMAIL_PATTERN.match(raw) and " " not in raw:
        low = raw.lower()
        # Catch common typos even when structurally valid
        fixed = low
        for bad, good in (
            ("@gamil.com", "@gmail.com"),
            ("@gemal.com", "@gmail.com"),
            ("@gmial.com", "@gmail.com"),
            ("@gnail.com", "@gmail.com"),
            ("@gmai.com", "@gmail.com"),
            ("@gmail.cm", "@gmail.com"),
            ("@gmail.co", "@gmail.com"),
            ("@icloud.cm", "@icloud.com"),
            ("@yahoo.cm", "@yahoo.com"),
        ):
            if fixed.endswith(bad):
                fixed = fixed[: -len(bad)] + good
        if fixed.startswith("www."):
            fixed = fixed[4:]
        if fixed != low:
            return fixed, fixed, "auto_fixed"
        return raw, low, "valid"

    # Attempt safe structural auto-fixes
    candidate = raw
    candidate = re.sub(r"^\s*www\.\s*", "", candidate, flags=re.IGNORECASE)
    candidate = candidate.replace("&", "@").replace("•", ".")
    candidate = re.sub(r"\s*@\s*", "@", candidate)
    candidate = re.sub(r"\s*\.\s*", ".", candidate)
    candidate = re.sub(r"\s+", "", candidate)
    candidate = candidate.lower()

    # Handle missing '@' right before known domains e.g. 'name123gamil.com'
    if "@" not in candidate:
        m = re.match(r"^([a-z0-9._-]+?)(gmail|gamil|gemal|yahoo|icloud)\.com$", candidate)
        if m:
            candidate = f"{m.group(1)}@{m.group(2)}.com"

    # Fix domain typos & missing .com
    for bad, good in (
        ("@gamil.com", "@gmail.com"),
        ("@gemal.com", "@gmail.com"),
        ("@gmial.com", "@gmail.com"),
        ("@gnail.com", "@gmail.com"),
        ("@gmai.com", "@gmail.com"),
        ("@gmail.cm", "@gmail.com"),
        ("@gmail.con", "@gmail.com"),
        ("@icloud.cm", "@icloud.com"),
    ):
        if candidate.endswith(bad):
            candidate = candidate[: -len(bad)] + good

    if re.search(r"@(gmail|gmai|gamil|yahoo|icloud|hotmail|outlook)$", candidate):
        candidate = re.sub(r"@(gmai|gamil)$", "@gmail", candidate) + ".com"

    # Fix stray digit after '@' like 'vijit@96gmail.com' -> 'vijit96@gmail.com'
    m_swapped = re.match(r"^([a-z0-9._-]+)@(\d+)(gmail|yahoo|icloud)\.com$", candidate)
    if m_swapped:
        candidate = f"{m_swapped.group(1)}{m_swapped.group(2)}@{m_swapped.group(3)}.com"

    if EMAIL_PATTERN.match(candidate):
        return candidate, candidate, "auto_fixed"
    return "", "", "invalid"


def format_phone_display(phone_norm: str, raw: str = "") -> str:
    if len(phone_norm) == 11 and phone_norm.startswith("94"):
        return f"+94 {phone_norm[2:4]} {phone_norm[4:7]} {phone_norm[7:]}"
    if phone_norm and raw.strip().startswith("+"):
        return f"+{phone_norm}"
    return raw.strip()


def clean_phone_sl(raw_phone: str) -> tuple[str, str, str, str]:
    """Parse phone field including slash-separated numbers, float artifacts, and intl numbers.

    Returns (display_phone, normalized_digits, alt_phone, status) where status is
    'valid', 'auto_fixed', 'international', 'invalid', or 'missing'.
    """
    raw = unicodedata.normalize("NFKC", str(raw_phone or "")).strip()
    if not raw:
        return "", "", "", "missing"

    alt_phone = ""
    primary_raw = raw
    auto_fixed = False

    # Split dual phones like '0764698754/0714698754'
    if "/" in raw or "," in raw:
        parts = [p.strip() for p in re.split(r"[/,]+", raw) if p.strip()]
        if parts:
            primary_raw = parts[0]
            if len(parts) > 1:
                alt_norm = normalize_phone_sl(parts[1])
                alt_phone = format_phone_display(alt_norm, parts[1]) if alt_norm else parts[1]
                auto_fixed = True

    # Strip Excel float precision glitches like '754442729.10000002'
    if re.match(r"^\d{9,11}\.\d+$", primary_raw):
        primary_raw = primary_raw.split(".", 1)[0]
        auto_fixed = True

    norm = normalize_phone_sl(primary_raw)
    if len(norm) == 11 and norm.startswith("947"):
        return format_phone_display(norm, primary_raw), norm, alt_phone, ("auto_fixed" if auto_fixed else "valid")

    # Preserve valid non-SL international numbers like UK +44 7479357904
    if primary_raw.startswith("+") and 10 <= len(norm) <= 15:
        return f"+{norm}", norm, alt_phone, "international"

    return primary_raw, "", alt_phone, "invalid"


def normalize_nic_sl(raw_nic: str) -> tuple[str, str | None, str]:
    """Normalize Sri Lankan NIC (9-digit V/X or 12-digit) to canonical 12-digit format.

    Returns (display_nic, nic_normalized_12, status) where status is
    'valid', 'auto_fixed', 'invalid', or 'missing'.
    """
    raw = unicodedata.normalize("NFKC", str(raw_nic or "")).strip()
    if not raw:
        return "", None, "missing"

    cleaned = re.sub(r"[\s\-]+", "", raw).upper()
    # Handle float formatting from Excel numeric cells e.g. '199427002116.0'
    if re.match(r"^\d{9,12}\.0+$", cleaned):
        cleaned = cleaned.split(".", 1)[0]

    # Standard 9-digit + V/X -> canonical 12-digit (19YY DDD 0SSS C)
    if re.match(r"^\d{9}[VX]$", cleaned):
        nic12 = "19" + cleaned[:5] + "0" + cleaned[5:9]
        return cleaned, nic12, "valid"

    # Standard 12-digit
    if re.match(r"^\d{12}$", cleaned):
        return cleaned, cleaned, "valid"

    # Auto-fix 1: 9 pure digits missing trailing 'V'
    if re.match(r"^\d{9}$", cleaned):
        disp = f"{cleaned}V"
        nic12 = "19" + cleaned[:5] + "0" + cleaned[5:9]
        return disp, nic12, "auto_fixed"

    # Auto-fix 2: 12 digits with accidental trailing V/X
    m12v = re.match(r"^(\d{12})[VX]$", cleaned)
    if m12v:
        nic12 = m12v.group(1)
        return nic12, nic12, "auto_fixed"

    # Auto-fix 3: 9 digits with dot before V/X or 'B' typo next to 'V'
    m9typo = re.match(r"^(\d{9})\.?([VXB])$", cleaned)
    if m9typo:
        suffix = "V" if m9typo.group(2) == "B" else m9typo.group(2)
        digits = m9typo.group(1)
        disp = f"{digits}{suffix}"
        nic12 = "19" + digits[:5] + "0" + digits[5:9]
        return disp, nic12, "auto_fixed"

    return cleaned, None, "invalid"


def nic_to_dob(nic_12: str | None) -> str | None:
    """Derive YYYY-MM-DD birth date from a canonical 12-digit Sri Lankan NIC."""
    if not nic_12 or not re.match(r"^\d{12}$", nic_12):
        return None
    year = int(nic_12[:4])
    doy = int(nic_12[4:7])
    if doy > 500:
        doy -= 500
    if not (1 <= doy <= 366) or not (1945 <= year <= 2018):
        return None
    ref_leap = datetime(2000, 1, 1) + timedelta(days=doy - 1)
    try:
        return datetime(year, ref_leap.month, ref_leap.day).strftime("%Y-%m-%d")
    except ValueError:
        return datetime(year, 2, 28).strftime("%Y-%m-%d")


def clean_player_name(raw_name: str) -> str:
    """Normalize mathematical fancy Unicode fonts, collapse spacing, and clean casing."""
    normalized = unicodedata.normalize("NFKC", str(raw_name or "")).strip()
    normalized = re.sub(r"\s+", " ", normalized)
    if not normalized:
        return ""
    # If contains non-Latin script (e.g. Tamil), keep script intact without aggressive casing
    if any(ord(ch) > 255 for ch in normalized):
        return normalized
    # Clean spacing after initials like 'S.nithushan' -> 'S. Nithushan'
    normalized = re.sub(r"\.(?=[A-Za-z])", ". ", normalized)
    normalized = re.sub(r"\s+", " ", normalized).strip()
    # Title-case words while preserving short uppercase initials and parentheticals
    parts: list[str] = []
    for word in normalized.split(" "):
        if word.startswith("(") and word.endswith(")") and len(word) > 2:
            parts.append("(" + word[1:-1].title() + ")")
        elif len(word) <= 2 and word.endswith("."):
            parts.append(word.upper())
        elif word.isupper() and len(word) <= 3:
            parts.append(word)
        else:
            parts.append(word[:1].upper() + word[1:].lower())
    return " ".join(parts)


def normalize_club_name(raw_club: str) -> tuple[str, str]:
    """Return (canonical_display_name, normalized_lookup_key) for a Vavuniya club."""
    raw = unicodedata.normalize("NFKC", str(raw_club or "")).strip()
    raw = re.sub(r"\s+", " ", raw)
    key = raw.lower()
    if key in CLUB_NAME_ALIASES:
        canonical = CLUB_NAME_ALIASES[key]
        return canonical, canonical.lower()
    if not raw:
        return "Unassigned Club", "unassigned club"

    words: list[str] = []
    for w in raw.split(" "):
        up = w.upper()
        if up in PRESERVE_ACRONYMS:
            words.append(up)
        else:
            words.append(w[:1].upper() + w[1:].lower())
    canonical = " ".join(words)
    return canonical, canonical.lower()


def gdrive_to_thumbnail(url: str) -> str:
    """Convert Google Drive share/open URL into a directly renderable thumbnail URL."""
    raw = (url or "").strip()
    if not raw:
        return ""
    m = re.search(r"[?&]id=([A-Za-z0-9_-]+)", raw) or re.search(r"/file/d/([A-Za-z0-9_-]+)", raw)
    if m:
        return f"https://drive.google.com/thumbnail?id={m.group(1)}&sz=w400"
    return raw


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
    display_nic, nic12, status = normalize_nic_sl(raw_nic)
    if status not in ("valid", "auto_fixed") or not nic12:
        raise HTTPException(
            status_code=400,
            detail="Valid Sri Lankan NIC number is required (e.g. 199812345678 or 981234567V).",
        )
    return display_nic


def make_short_code(name: str) -> str:
    parts = [p for p in re.split(r"\s+", name.strip()) if p]
    if len(parts) >= 2:
        return (parts[0][0] + parts[1][0]).upper()
    clean = re.sub(r"[^A-Za-z0-9]", "", name).upper()
    return (clean[:2] or "VC").ljust(2, "X")


def next_team_code_and_rank(db: Database[dict[str, Any]]) -> tuple[str, int, str]:
    count = db.teams.count_documents({}) + 1
    code = f"SPX-VAV-{count:03d}"
    while db.teams.find_one({"code": code}):
        count += 1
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
    """Update team counts, appVerified, and verificationStatus idempotently based on squad."""
    if not team_id:
        return
    squad = list(
        db.players.find(
            {"teamId": team_id},
            {"appVerified": 1, "isCaptain": 1, "sportRate": 1, "dataQualityFlags": 1},
        )
    )
    total = len(squad)
    verified_players = [p for p in squad if p.get("appVerified")]
    verified_count = len(verified_players)
    flagged_count = sum(1 for p in squad if p.get("dataQualityFlags"))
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
        "registeredPlayersCount": total,
        "flaggedPlayersCount": flagged_count,
        "verifiedPlayersCount": verified_count,
        "appVerified": app_verified,
        "verificationStatus": verification_status,
    }
    if avg_rating > 0:
        updates["teamSportRating"] = avg_rating

    db.teams.update_one({"id": team_id}, {"$set": updates})
