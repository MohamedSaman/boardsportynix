"""Excel (.xlsx) cleaning, club deduplication, player normalization, and MongoDB importer."""

from __future__ import annotations

import io
import re
import secrets
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from pymongo.database import Database

from .helpers import (
    ACCENT_PALETTE,
    clean_email,
    clean_phone_sl,
    clean_player_name,
    gdrive_to_thumbnail,
    make_short_code,
    next_team_code_and_rank,
    nic_to_dob,
    normalize_club_name,
    normalize_nic_sl,
    now_utc,
    recalculate_team_verification,
    strip_id,
    to_iso_z,
)
from .verification import apply_identity_change
from .locations import infer_vavuniya_area, resolve_vavuniya_coords

# Club names that should be dropped if they only hold cross-club duplicate rows
GHOST_DUPLICATE_CLUBS = {"united star sports club"}


def _parse_excel_date(value: Any) -> tuple[str, str]:
    """Return (iso_date_YYYY_MM_DD, raw_str) from openpyxl Date/Datetime/serial/text."""
    if value is None or str(value).strip() == "":
        return "", ""
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%d"), value.strftime("%Y-%m-%d")
    if isinstance(value, date):
        return value.strftime("%Y-%m-%d"), value.strftime("%Y-%m-%d")
    raw = str(value).strip()
    # Excel serial date number
    if re.match(r"^\d+(\.\d+)?$", raw):
        try:
            dt = datetime(1899, 12, 30) + timedelta(days=float(raw))
            return dt.strftime("%Y-%m-%d"), raw
        except (ValueError, OverflowError):
            return "", raw
    for fmt in ("%Y-%m-%d", "%m/%d/%Y", "%d/%m/%Y", "%m-%d-%Y", "%d-%m-%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(raw.split(" ")[0], fmt).strftime("%Y-%m-%d"), raw
        except ValueError:
            continue
    return "", raw


def _parse_excel_timestamp(value: Any) -> str:
    if value is None or str(value).strip() == "":
        return ""
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%dT%H:%M:%S")
    if isinstance(value, date):
        return value.strftime("%Y-%m-%dT00:00:00")
    raw = str(value).strip()
    if re.match(r"^\d+(\.\d+)?$", raw):
        try:
            dt = datetime(1899, 12, 30) + timedelta(days=float(raw))
            return dt.strftime("%Y-%m-%dT%H:%M:%S")
        except (ValueError, OverflowError):
            return raw
    return raw


def _parse_batting_style(raw: str) -> tuple[str, str]:
    low = (raw or "").lower()
    if "left" in low:
        return "Left-hand bat", "left_hand_bat"
    return "Right-hand bat", "right_hand_bat"


def _parse_bowling_style(raw: str) -> tuple[str, str]:
    low = (raw or "").lower()
    if not low or "none" in low or "இல்லை" in raw:
        return "None", "none"
    if "left" in low:
        if "fast" in low:
            return "Left-arm fast", "left_arm_fast"
        if "spin" in low:
            return "Left-arm spin", "left_arm_orthodox"
        return "Left-arm medium", "left_arm_medium"
    if "fast" in low:
        return "Right-arm fast", "right_arm_fast"
    if "spin" in low:
        return "Right-arm spin", "right_arm_off_spin"
    return "Right-arm medium", "right_arm_medium"


def _parse_jersey(raw: Any) -> tuple[int, str, bool]:
    """Return (jersey_int, raw_str, is_unusual)."""
    if raw is None or str(raw).strip() == "":
        return 0, "", False
    s = str(raw).strip()
    if re.match(r"^\d+\.0+$", s):
        s = s.split(".", 1)[0]
    if re.match(r"^\d+$", s):
        num = int(s)
        return num, s, (num < 0 or num > 99)
    m = re.search(r"\d+", s)
    if m:
        num = int(m.group(0))
        return num, s, True
    return 0, s, True


def _detect_columns(headers: list[str]) -> dict[str, int]:
    """Map semantic keys to 0-based column indices with positional fallback."""
    defaults = {
        "serial": 0,
        "timestamp": 1,
        "name": 2,
        "dob": 3,
        "has_nic": 4,
        "nic": 5,
        "phone": 6,
        "whatsapp": 7,
        "email": 8,
        "address": 9,
        "club": 10,
        "photo": 11,
        "jersey": 12,
        "batting": 13,
        "bowling": 14,
        "wk": 15,
        "prev_played": 16,
        "prev_club": 17,
        "release_date": 18,
        "release_letter": 19,
        "declaration": 20,
        "reg_status": 21,
    }
    if not headers:
        return defaults

    mapping = dict(defaults)
    for idx, h in enumerate(headers):
        low = str(h or "").strip().lower()
        if "s.no" in low or low in ("no", "no.", "#", "serial"):
            mapping["serial"] = idx
        elif "timestamp" in low:
            mapping["timestamp"] = idx
        elif "full name" in low or ("player" in low and "name" in low):
            mapping["name"] = idx
        elif "date of birth" in low or low == "dob":
            mapping["dob"] = idx
        elif "do you have" in low and "identity" in low:
            mapping["has_nic"] = idx
        elif "nic number" in low or low == "nic":
            mapping["nic"] = idx
        elif "phone" in low and "whatsapp" not in low:
            mapping["phone"] = idx
        elif "whatsapp" in low:
            mapping["whatsapp"] = idx
        elif "email" in low:
            mapping["email"] = idx
        elif "address" in low:
            mapping["address"] = idx
        elif "registered club" in low or ("club" in low and "previous" not in low and "which" not in low and "release" not in low):
            mapping["club"] = idx
        elif "photo" in low:
            mapping["photo"] = idx
        elif "jersey" in low:
            mapping["jersey"] = idx
        elif "batting" in low:
            mapping["batting"] = idx
        elif "bowling" in low:
            mapping["bowling"] = idx
        elif "wicket keeper" in low:
            mapping["wk"] = idx
        elif "previously played" in low:
            mapping["prev_played"] = idx
        elif "which club" in low:
            mapping["prev_club"] = idx
        elif "release date" in low:
            mapping["release_date"] = idx
        elif "release letter" in low:
            mapping["release_letter"] = idx
        elif "declaration" in low:
            mapping["declaration"] = idx
        elif "registration status" in low:
            mapping["reg_status"] = idx
    return mapping


def _completeness_score(rec: dict[str, Any]) -> tuple[int, int, int, int, int]:
    """Higher score = better record to keep when merging same-club duplicates."""
    return (
        1 if rec["emailStatus"] in ("valid", "auto_fixed") else 0,
        1 if rec["phoneNormalized"] else 0,
        1 if rec["dobStatus"] in ("valid", "recovered_from_nic") else 0,
        1 if rec["hasReleaseLetter"] or not rec["hasPreviousClub"] else 0,
        -rec["excelRow"],  # prefer earlier official submission on tie
    )


def _merge_missing_fields(primary: dict[str, Any], duplicate: dict[str, Any]) -> None:
    """Backfill blank/invalid fields on primary record from a same-club duplicate."""
    if primary["emailStatus"] not in ("valid", "auto_fixed") and duplicate["emailStatus"] in ("valid", "auto_fixed"):
        primary["email"] = duplicate["email"]
        primary["emailNormalized"] = duplicate["emailNormalized"]
        primary["emailStatus"] = duplicate["emailStatus"]
        if "invalid_email" in primary["dataQualityFlags"]:
            primary["dataQualityFlags"].remove("invalid_email")
    if not primary["phoneNormalized"] and duplicate["phoneNormalized"]:
        primary["phone"] = duplicate["phone"]
        primary["phoneNormalized"] = duplicate["phoneNormalized"]
        if "invalid_phone" in primary["dataQualityFlags"]:
            primary["dataQualityFlags"].remove("invalid_phone")
    if not primary["whatsappNormalized"] and duplicate["whatsappNormalized"]:
        primary["whatsapp"] = duplicate["whatsapp"]
        primary["whatsappNormalized"] = duplicate["whatsappNormalized"]
    if primary["dobStatus"] not in ("valid", "recovered_from_nic") and duplicate["dobStatus"] in ("valid", "recovered_from_nic"):
        primary["dob"] = duplicate["dob"]
        primary["dobStatus"] = duplicate["dobStatus"]
        if "suspect_dob" in primary["dataQualityFlags"]:
            primary["dataQualityFlags"].remove("suspect_dob")
    if not primary["photoDriveUrl"] and duplicate["photoDriveUrl"]:
        primary["photoDriveUrl"] = duplicate["photoDriveUrl"]
        primary["avatarUrl"] = duplicate["avatarUrl"]


def parse_and_clean_excel(file_bytes: bytes, file_name: str = "upload.xlsx") -> dict[str, Any]:
    """Parse an uploaded .xlsx file, normalize/clean all teams and players, and detect issues."""
    wb = openpyxl.load_workbook(io.BytesIO(file_bytes), data_only=True)
    ws = wb.active

    raw_rows: list[tuple[int, list[Any]]] = []
    for r_idx, row in enumerate(ws.iter_rows(values_only=True), start=1):
        vals = list(row)
        if any(v is not None and str(v).strip() != "" for v in vals):
            raw_rows.append((r_idx, vals))

    if len(raw_rows) < 2:
        raise ValueError("Excel sheet has no data rows beneath the header.")

    headers = [str(x or "").strip() for x in raw_rows[0][1]]
    cols = _detect_columns(headers)

    def cell(row_vals: list[Any], key: str) -> Any:
        idx = cols.get(key, -1)
        if idx < 0 or idx >= len(row_vals):
            return ""
        return row_vals[idx]

    parsed_records: list[dict[str, Any]] = []
    club_aliases: dict[str, set[str]] = defaultdict(set)
    auto_fix_counts: Counter[str] = Counter()

    for excel_row, vals in raw_rows[1:]:
        raw_name = str(cell(vals, "name") or "").strip()
        raw_club = str(cell(vals, "club") or "").strip()
        if not raw_name and not raw_club:
            continue

        clean_name = clean_player_name(raw_name)
        if clean_name != raw_name:
            auto_fix_counts["name_normalized"] += 1

        club_canonical, club_norm = normalize_club_name(raw_club)
        if raw_club and raw_club != club_canonical:
            club_aliases[club_norm].add(raw_club)
            if raw_club.lower() != club_norm:
                auto_fix_counts["club_typo_merged"] += 1

        has_nic_raw = str(cell(vals, "has_nic") or "").strip().lower()
        raw_nic = str(cell(vals, "nic") or "").strip()
        disp_nic, nic12, nic_status = normalize_nic_sl(raw_nic)
        has_nic = has_nic_raw != "no" if has_nic_raw else bool(raw_nic)
        if nic_status == "auto_fixed":
            auto_fix_counts["nic_auto_fixed"] += 1

        dob_iso, dob_raw = _parse_excel_date(cell(vals, "dob"))
        dob_status = "valid"
        if not dob_iso:
            dob_status = "missing"
        else:
            try:
                yr = int(dob_iso[:4])
                if yr < 1955 or yr > 2016:
                    dob_status = "suspect"
            except ValueError:
                dob_status = "suspect"

        if dob_status in ("suspect", "missing") and nic12:
            recovered = nic_to_dob(nic12)
            if recovered:
                dob_iso = recovered
                dob_status = "recovered_from_nic"
                auto_fix_counts["dob_recovered_from_nic"] += 1

        raw_phone = str(cell(vals, "phone") or "").strip()
        phone_disp, phone_norm, phone_alt, phone_status = clean_phone_sl(raw_phone)
        if phone_status == "auto_fixed":
            auto_fix_counts["phone_auto_fixed"] += 1

        raw_wa = str(cell(vals, "whatsapp") or "").strip()
        wa_disp, wa_norm, _wa_alt, wa_status = clean_phone_sl(raw_wa)

        flags: list[str] = []
        if phone_status in ("invalid", "missing") and wa_norm:
            phone_disp, phone_norm, phone_status = wa_disp, wa_norm, "auto_fixed"
            flags.append("phone_fallback_whatsapp")
            auto_fix_counts["phone_fallback_whatsapp"] += 1
        elif phone_status == "invalid":
            flags.append("invalid_phone")

        raw_email = str(cell(vals, "email") or "").strip()
        email_disp, email_norm, email_status = clean_email(raw_email)
        if email_status == "auto_fixed":
            auto_fix_counts["email_auto_fixed"] += 1
        elif email_status == "invalid":
            flags.append("invalid_email")

        if nic_status == "invalid":
            flags.append("invalid_nic")
        if dob_status == "suspect":
            flags.append("suspect_dob")
        elif dob_status == "recovered_from_nic":
            flags.append("dob_recovered_from_nic")

        raw_address = re.sub(r"\s+", " ", str(cell(vals, "address") or "").strip())
        area = infer_vavuniya_area([raw_address], club_canonical)

        raw_photo = str(cell(vals, "photo") or "").strip()
        avatar_url = gdrive_to_thumbnail(raw_photo) if raw_photo else ""

        jersey_num, jersey_raw, jersey_unusual = _parse_jersey(cell(vals, "jersey"))
        if jersey_unusual:
            flags.append("unusual_jersey")

        batting_label, batting_code = _parse_batting_style(str(cell(vals, "batting") or ""))
        bowling_label, bowling_code = _parse_bowling_style(str(cell(vals, "bowling") or ""))
        is_wk = str(cell(vals, "wk") or "").strip().lower() == "yes"
        if is_wk:
            role = "Wicket-Keeper"
            primary_role_code = "wicket_keeper"
        elif bowling_label == "None":
            role = "Batsman"
            primary_role_code = "batter"
        else:
            role = "All-Rounder"
            primary_role_code = "all_rounder"

        prev_played = str(cell(vals, "prev_played") or "").strip().lower() == "yes"
        prev_club_raw = str(cell(vals, "prev_club") or "").strip()
        prev_club = "" if prev_club_raw.lower() in ("", "no", "yes", "none", "-") else prev_club_raw
        release_date_iso, release_date_raw = _parse_excel_date(cell(vals, "release_date"))
        release_letter_raw = str(cell(vals, "release_letter") or "").strip().lower()
        has_release_letter = release_letter_raw == "yes"
        if prev_played and not has_release_letter:
            flags.append("missing_release_letter")

        decl_raw = str(cell(vals, "declaration") or "").strip()
        declaration_accepted = bool(decl_raw)

        serial_raw = cell(vals, "serial")
        try:
            serial_no = int(float(str(serial_raw))) if str(serial_raw or "").strip() else excel_row - 1
        except ValueError:
            serial_no = excel_row - 1

        reg_ts = _parse_excel_timestamp(cell(vals, "timestamp"))
        excel_reg_status = str(cell(vals, "reg_status") or "").strip()

        parsed_records.append({
            "excelRow": excel_row,
            "sourceSerialNo": serial_no,
            "registrationTimestamp": reg_ts,
            "excelStatus": excel_reg_status,
            "name": clean_name or f"Player Row {excel_row}",
            "rawName": raw_name,
            "clubCanonical": club_canonical,
            "clubNorm": club_norm,
            "rawClub": raw_club,
            "hasNic": has_nic,
            "nic": disp_nic,
            "nicRaw": raw_nic,
            "nicNormalized": nic12,
            "nicStatus": nic_status,
            "dob": dob_iso,
            "dobRaw": dob_raw,
            "dobStatus": dob_status,
            "phone": phone_disp,
            "phoneRaw": raw_phone,
            "phoneNormalized": phone_norm,
            "phoneAlt": phone_alt,
            "whatsapp": wa_disp,
            "whatsappNormalized": wa_norm,
            "email": email_disp,
            "emailRaw": raw_email,
            "emailNormalized": email_norm,
            "emailStatus": email_status,
            "address": raw_address,
            "area": area,
            "photoDriveUrl": raw_photo,
            "avatarUrl": avatar_url,
            "jersey": jersey_num,
            "jerseyRaw": jersey_raw,
            "role": role,
            "primaryRoleCode": primary_role_code,
            "isWicketKeeper": is_wk,
            "batting": batting_label,
            "bowling": bowling_label,
            "battingStyleCode": batting_code,
            "bowlingStyleCode": bowling_code,
            "hasPreviousClub": prev_played,
            "previousClub": prev_club,
            "releaseDate": release_date_iso or release_date_raw,
            "hasReleaseLetter": has_release_letter,
            "declarationAccepted": declaration_accepted,
            "dataQualityFlags": flags,
        })

    # ------------------------------------------------------------------
    # Deduplication: Pass 1 (Valid/Auto-Fixed NIC), Pass 2 (Blank NIC)
    # ------------------------------------------------------------------
    issues: list[dict[str, Any]] = []
    clean_players: list[dict[str, Any]] = []
    archived_duplicates: list[dict[str, Any]] = []

    by_nic: dict[str, list[dict[str, Any]]] = defaultdict(list)
    no_nic_key_rows: list[dict[str, Any]] = []

    for rec in parsed_records:
        if rec["nicNormalized"]:
            by_nic[rec["nicNormalized"]].append(rec)
        else:
            no_nic_key_rows.append(rec)

    # Resolve NIC groups
    for nic12, group in by_nic.items():
        if len(group) == 1:
            clean_players.append(group[0])
            continue

        distinct_clubs = {g["clubNorm"] for g in group}
        if len(distinct_clubs) == 1:
            # Same-club duplicate submissions: pick best, backfill missing fields, archive rest
            group_sorted = sorted(group, key=_completeness_score, reverse=True)
            primary = group_sorted[0]
            for dup in group_sorted[1:]:
                _merge_missing_fields(primary, dup)
                archived_duplicates.append({**dup, "duplicateType": "duplicate_same_club", "keptExcelRow": primary["excelRow"]})
                issues.append({
                    "excelRow": dup["excelRow"],
                    "serialNo": dup["sourceSerialNo"],
                    "issueType": "duplicate_same_club",
                    "severity": "info",
                    "clubName": dup["clubCanonical"],
                    "playerName": dup["name"],
                    "rawValue": f"NIC {dup['nic']} (Row {dup['excelRow']} duplicates Row {primary['excelRow']})",
                    "suggestedFix": f"Merged into {primary['name']} (Row {primary['excelRow']}) under {primary['clubCanonical']}",
                    "status": "resolved",
                    "nicNormalized": nic12,
                })
            clean_players.append(primary)
        else:
            # Cross-club duplicate NIC!
            # Prefer non-ghost club (e.g. drop 1-row United Star SC in favor of Lucky Star SC)
            non_ghost = [g for g in group if g["clubNorm"] not in GHOST_DUPLICATE_CLUBS]
            if len({g["clubNorm"] for g in non_ghost}) == 1:
                primary_pool = sorted(non_ghost, key=_completeness_score, reverse=True)
                primary = primary_pool[0]
                for dup in group:
                    if dup["excelRow"] == primary["excelRow"]:
                        continue
                    _merge_missing_fields(primary, dup)
                    archived_duplicates.append({**dup, "duplicateType": "duplicate_cross_club_resolved", "keptExcelRow": primary["excelRow"]})
                    issues.append({
                        "excelRow": dup["excelRow"],
                        "serialNo": dup["sourceSerialNo"],
                        "issueType": "duplicate_cross_club",
                        "severity": "info",
                        "clubName": dup["clubCanonical"],
                        "playerName": dup["name"],
                        "rawValue": f"NIC {dup['nic']} submitted in {dup['clubCanonical']} & {primary['clubCanonical']}",
                        "suggestedFix": f"Auto-resolved to {primary['clubCanonical']} (dropped duplicate ghost club {dup['clubCanonical']})",
                        "status": "resolved",
                        "nicNormalized": nic12,
                    })
                clean_players.append(primary)
            else:
                # True cross-club dispute: keep first VALID - UNIQUE (or earliest row) and log dispute
                group_sorted = sorted(
                    group,
                    key=lambda r: (0 if r["excelStatus"] == "VALID - UNIQUE" else 1, r["excelRow"]),
                )
                primary = group_sorted[0]
                if "duplicate_cross_club" not in primary["dataQualityFlags"]:
                    primary["dataQualityFlags"].append("duplicate_cross_club")
                other_clubs = sorted({d["clubCanonical"] for d in group_sorted[1:] if d["clubNorm"] != primary["clubNorm"]})
                primary["conflictingClubs"] = other_clubs
                for dup in group_sorted[1:]:
                    is_same = dup["clubNorm"] == primary["clubNorm"]
                    archived_duplicates.append({
                        **dup,
                        "duplicateType": "duplicate_same_club" if is_same else "duplicate_cross_club",
                        "keptExcelRow": primary["excelRow"],
                    })
                    issues.append({
                        "excelRow": dup["excelRow"],
                        "serialNo": dup["sourceSerialNo"],
                        "issueType": "duplicate_same_club" if is_same else "duplicate_cross_club",
                        "severity": "info" if is_same else "error",
                        "clubName": dup["clubCanonical"],
                        "playerName": dup["name"],
                        "rawValue": f"NIC {dup['nic']} in both {primary['clubCanonical']} (Row {primary['excelRow']}) and {dup['clubCanonical']} (Row {dup['excelRow']})",
                        "suggestedFix": f"Kept in {primary['clubCanonical']}; Board review required to confirm transfer/club ownership",
                        "status": "resolved" if is_same else "open",
                        "nicNormalized": nic12,
                    })
                clean_players.append(primary)

    # Pass 2: Deduplicate blank/invalid NIC rows by (clubNorm, lowercase name, phoneNormalized)
    by_fallback_key: dict[tuple[str, str, str], list[dict[str, Any]]] = defaultdict(list)
    for rec in no_nic_key_rows:
        key = (rec["clubNorm"], rec["name"].strip().lower(), rec["phoneNormalized"] or str(rec["excelRow"]))
        by_fallback_key[key].append(rec)

    for _key, group in by_fallback_key.items():
        if len(group) == 1:
            clean_players.append(group[0])
            continue
        group_sorted = sorted(group, key=_completeness_score, reverse=True)
        primary = group_sorted[0]
        for dup in group_sorted[1:]:
            _merge_missing_fields(primary, dup)
            archived_duplicates.append({**dup, "duplicateType": "duplicate_same_club", "keptExcelRow": primary["excelRow"]})
            issues.append({
                "excelRow": dup["excelRow"],
                "serialNo": dup["sourceSerialNo"],
                "issueType": "duplicate_same_club",
                "severity": "info",
                "clubName": dup["clubCanonical"],
                "playerName": dup["name"],
                "rawValue": f"Duplicate player without NIC (Row {dup['excelRow']} matches Row {primary['excelRow']})",
                "suggestedFix": f"Merged into {primary['name']} (Row {primary['excelRow']}) under {primary['clubCanonical']}",
                "status": "resolved",
                "nicNormalized": None,
            })
        clean_players.append(primary)

    # Sort clean players by original Excel row order
    clean_players.sort(key=lambda r: r["excelRow"])

    # Detect shared emails across distinct clean players
    email_counts = Counter(p["emailNormalized"] for p in clean_players if p["emailNormalized"])
    shared_email_set = {em for em, cnt in email_counts.items() if cnt > 1}
    for p in clean_players:
        if p["emailNormalized"] in shared_email_set:
            if "shared_email" not in p["dataQualityFlags"]:
                p["dataQualityFlags"].append("shared_email")

    # Emit field-level review issues for open quality flags
    flag_meta = {
        "invalid_nic": ("error", lambda p: f"Malformed NIC: {p['nicRaw']!r}", "Confirm 9-digit+V or 12-digit Sri Lankan NIC with player"),
        "invalid_email": ("warning", lambda p: f"Invalid email: {p['emailRaw']!r}", "Update player email before Sportynix Mobile App verification"),
        "invalid_phone": ("error", lambda p: f"Invalid phone: {p['phoneRaw']!r}", "Update valid 10-digit Sri Lankan mobile number (07X XXX XXXX)"),
        "suspect_dob": ("warning", lambda p: f"Suspect DOB: {p['dobRaw']!r}", "Verify date of birth with player ID"),
        "dob_recovered_from_nic": ("info", lambda p: f"Raw DOB {p['dobRaw']!r} replaced with {p['dob']} from NIC {p['nic']}", "Auto-recovered exact birth date from Sri Lankan NIC"),
        "missing_release_letter": ("warning", lambda p: f"Transferred from {p['previousClub'] or 'previous club'} without release letter", "Collect signed release letter before tournament clearance"),
        "unusual_jersey": ("info", lambda p: f"Unusual jersey value: {p['jerseyRaw']!r} -> parsed #{p['jersey']}", "Confirm standard squad jersey number (1-99)"),
    }
    for p in clean_players:
        for flag in p["dataQualityFlags"]:
            if flag not in flag_meta:
                continue
            sev, raw_fn, fix_msg = flag_meta[flag]
            issues.append({
                "excelRow": p["excelRow"],
                "serialNo": p["sourceSerialNo"],
                "issueType": flag,
                "severity": sev,
                "clubName": p["clubCanonical"],
                "playerName": p["name"],
                "rawValue": raw_fn(p),
                "suggestedFix": fix_msg,
                "status": "resolved" if flag == "dob_recovered_from_nic" else "open",
                "nicNormalized": p["nicNormalized"],
            })

    # Group clean players by canonical club to build Team objects
    by_club: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for p in clean_players:
        by_club[p["clubNorm"]].append(p)

    teams_prepared: list[dict[str, Any]] = []
    for idx, club_norm in enumerate(sorted(by_club.keys()), start=1):
        squad = by_club[club_norm]
        canonical_name = squad[0]["clubCanonical"]
        addresses = [p["address"] for p in squad if p["address"]]
        inferred_area = infer_vavuniya_area(addresses, canonical_name)
        ground = f"{inferred_area} Ground"
        coords = resolve_vavuniya_coords(inferred_area, ground)
        contact_phone = next((p["phone"] for p in squad if p["phoneNormalized"]), "")
        flagged_in_club = sum(1 for p in squad if any(f not in ("dob_recovered_from_nic", "shared_email", "unusual_jersey") for f in p["dataQualityFlags"]))
        aliases = sorted(club_aliases.get(club_norm, set()))
        teams_prepared.append({
            "name": canonical_name,
            "normalizedName": club_norm,
            "aliases": aliases,
            "shortCode": make_short_code(canonical_name),
            "accent": ACCENT_PALETTE[(idx - 1) % len(ACCENT_PALETTE)],
            "district": "Vavuniya",
            "area": inferred_area,
            "ground": ground,
            "lat": coords["lat"],
            "lng": coords["lng"],
            "mapX": coords["mapX"],
            "mapY": coords["mapY"],
            "phone": contact_phone,
            "registeredPlayersCount": len(squad),
            "flaggedPlayersCount": flagged_in_club,
        })

    issue_counts = Counter(i["issueType"] for i in issues)
    return {
        "fileName": file_name,
        "totalRows": len(parsed_records),
        "teamsCount": len(teams_prepared),
        "cleanPlayersCount": len(clean_players),
        "duplicatesArchivedCount": len(archived_duplicates),
        "openIssuesCount": sum(1 for i in issues if i["status"] == "open"),
        "autoFixes": dict(auto_fix_counts),
        "issueBreakdown": dict(issue_counts),
        "teams": teams_prepared,
        "players": clean_players,
        "archivedDuplicates": archived_duplicates,
        "issues": issues,
    }


def _next_vav_id(db: Database[dict[str, Any]], used_ids: set[str], counter: list[int]) -> str:
    while True:
        pid = f"VAV-{counter[0]}"
        counter[0] += 1
        if pid not in used_ids and not db.players.find_one({"id": pid}):
            used_ids.add(pid)
            return pid


def commit_excel_import(
    db: Database[dict[str, Any]],
    parsed: dict[str, Any],
    uploaded_by: str = "Board Admin",
    create_dispute_enquiries: bool = True,
) -> dict[str, Any]:
    """Idempotently upsert cleaned teams, players, import batch, and review issues into MongoDB."""
    batch_id = f"imp-{secrets.token_hex(4)}"
    now_iso = to_iso_z(now_utc())
    today_str = datetime.now().strftime("%Y-%m-%d")
    current_year = datetime.now().year

    teams_created = 0
    teams_updated = 0
    club_norm_to_team: dict[str, dict[str, Any]] = {}

    for idx, t in enumerate(parsed["teams"], start=1):
        existing = db.teams.find_one(
            {"$or": [{"normalizedName": t["normalizedName"]}, {"name": re.compile(f"^{re.escape(t['name'])}$", re.I)}]},
            {"_id": 0},
        )
        if existing:
            team_id = existing["id"]
            merged_aliases = sorted(set(existing.get("aliases") or []) | set(t["aliases"]))
            updates = {
                "name": t["name"],
                "normalizedName": t["normalizedName"],
                "aliases": merged_aliases,
                "district": "Vavuniya",
                "area": existing.get("area") or t["area"],
                "ground": existing.get("ground") or t["ground"],
                "lat": existing.get("lat") or t["lat"],
                "lng": existing.get("lng") or t["lng"],
                "mapX": existing.get("mapX") or t["mapX"],
                "mapY": existing.get("mapY") or t["mapY"],
                "phone": existing.get("phone") or t["phone"],
                "importBatchId": batch_id,
            }
            db.teams.update_one({"id": team_id}, {"$set": updates})
            teams_updated += 1
            club_norm_to_team[t["normalizedName"]] = {**existing, **updates}
        else:
            code, rank, accent = next_team_code_and_rank(db)
            slug = re.sub(r"[^a-z0-9]+", "-", t["normalizedName"]).strip("-")[:32] or f"club-{idx}"
            team_id = f"team-{slug}"
            while db.teams.find_one({"id": team_id}):
                team_id = f"team-{slug}-{secrets.token_hex(2)}"
            team_doc = {
                "id": team_id,
                "name": t["name"],
                "normalizedName": t["normalizedName"],
                "aliases": t["aliases"],
                "code": code,
                "shortCode": t["shortCode"],
                "accent": t["accent"] or accent,
                "district": "Vavuniya",
                "area": t["area"],
                "ground": t["ground"],
                "lat": t["lat"],
                "lng": t["lng"],
                "mapX": t["mapX"],
                "mapY": t["mapY"],
                "winRate": 0,
                "tournamentsCount": 0,
                "captain": "TBD (Assign Captain)",
                "captainPlayerId": None,
                "captainRole": "Captain",
                "manager": "",
                "phone": t["phone"],
                "status": "Active",
                "rank": rank,
                "regDate": today_str,
                "logoUrl": "",
                "coverUrl": f"/grounds/ground-{(rank % 3) + 1}.svg",
                "registeredPlayersCount": t["registeredPlayersCount"],
                "flaggedPlayersCount": t["flaggedPlayersCount"],
                "appVerified": False,
                "verificationStatus": "Unverified",
                "verifiedPlayersCount": 0,
                "mobileTeamId": None,
                "teamSportRating": 0.0,
                "source": "excel-import",
                "importBatchId": batch_id,
                "externalId": None,
                "createdAt": now_iso,
            }
            db.teams.insert_one(team_doc)
            teams_created += 1
            club_norm_to_team[t["normalizedName"]] = strip_id(team_doc) or team_doc

    # Prepare sequential VAV-XXXX player IDs
    used_ids: set[str] = {str(d["id"]) for d in db.players.find({}, {"id": 1})}
    next_num = [1001]
    existing_nums = [int(m.group(1)) for pid in used_ids if (m := re.match(r"^VAV-(\d+)$", pid))]
    if existing_nums:
        next_num[0] = max(existing_nums) + 1

    players_inserted = 0
    players_updated = 0
    row_to_player_id: dict[int, str] = {}

    for idx, p in enumerate(parsed["players"], start=1):
        team_doc = club_norm_to_team[p["clubNorm"]]
        team_id = team_doc["id"]

        # Match existing player by nicNormalized first, then by (teamId + name + phoneNormalized)
        existing_player = None
        if p["nicNormalized"]:
            existing_player = db.players.find_one({"nicNormalized": p["nicNormalized"]}, {"_id": 0})
        if not existing_player and p["phoneNormalized"]:
            existing_player = db.players.find_one(
                {"teamId": team_id, "name": p["name"], "phoneNormalized": p["phoneNormalized"]},
                {"_id": 0},
            )
        if not existing_player and not p["nicNormalized"]:
            existing_player = db.players.find_one(
                {"teamId": team_id, "name": p["name"], "dob": p["dob"]},
                {"_id": 0},
            )

        history = [{"period": f"{current_year}–Present", "club": team_doc["name"], "status": "Active"}]
        if p["hasPreviousClub"] and p["previousClub"]:
            rel_period = f"Released {p['releaseDate']}" if p["releaseDate"] else "Previous Club"
            history.append({
                "period": rel_period,
                "club": p["previousClub"],
                "status": "Transferred" if p["hasReleaseLetter"] else "Release Pending",
            })

        avatar_url = p["avatarUrl"] or f"/avatars/player-{((idx - 1) % 8) + 1}.svg"

        player_fields: dict[str, Any] = {
            "teamId": team_id,
            "name": p["name"],
            "rawName": p["rawName"],
            "role": p["role"],
            "primaryRoleCode": p["primaryRoleCode"],
            "isWicketKeeper": p["isWicketKeeper"],
            "jersey": p["jersey"],
            "jerseyRaw": p["jerseyRaw"],
            "area": p["area"],
            "hasNic": p["hasNic"],
            "nic": p["nic"],
            "nicRaw": p["nicRaw"],
            "nicNormalized": p["nicNormalized"],
            "nicStatus": p["nicStatus"],
            "dob": p["dob"],
            "dobRaw": p["dobRaw"],
            "dobStatus": p["dobStatus"],
            "phone": p["phone"],
            "phoneNormalized": p["phoneNormalized"],
            "phoneAlt": p["phoneAlt"],
            "whatsapp": p["whatsapp"],
            "whatsappNormalized": p["whatsappNormalized"],
            "email": p["email"],
            "emailRaw": p["emailRaw"],
            "emailNormalized": p["emailNormalized"],
            "emailStatus": p["emailStatus"],
            "address": p["address"],
            "photoDriveUrl": p["photoDriveUrl"],
            "avatarUrl": avatar_url,
            "batting": p["batting"],
            "bowling": p["bowling"],
            "battingStyleCode": p["battingStyleCode"],
            "bowlingStyleCode": p["bowlingStyleCode"],
            "hasPreviousClub": p["hasPreviousClub"],
            "previousClub": p["previousClub"],
            "releaseDate": p["releaseDate"],
            "hasReleaseLetter": p["hasReleaseLetter"],
            "declarationAccepted": p["declarationAccepted"],
            "registrationTimestamp": p["registrationTimestamp"],
            "sourceSerialNo": p["sourceSerialNo"],
            "excelRow": p["excelRow"],
            "dataQualityFlags": p["dataQualityFlags"],
            "importBatchId": batch_id,
        }

        if existing_player:
            pid = existing_player["id"]
            if existing_player.get("appVerified"):
                # An old spreadsheet must not undo a verified player's corrected
                # details. The one thing it may add is a missing NIC.
                protected = {"phone", "phoneNormalized", "email", "emailRaw", "emailNormalized", "emailStatus"}
                if existing_player.get("nicNormalized") or not p["nicNormalized"]:
                    protected |= {"hasNic", "nic", "nicRaw", "nicNormalized", "nicStatus"}
                player_fields = {k: v for k, v in player_fields.items() if k not in protected}
            db.players.update_one(
                {"id": pid}, {"$set": apply_identity_change(db, existing_player, player_fields)},
            )
            players_updated += 1
        else:
            pid = _next_vav_id(db, used_ids, next_num)
            new_doc = {
                "id": pid,
                **player_fields,
                "status": "Active - Playing",
                "emergencyContact": "",
                "matches": 0,
                "runs": 0,
                "wickets": 0,
                "sr": 0.0,
                "sportRate": 0.0,
                "emailVerifiedInApp": False,
                "phoneVerifiedInApp": False,
                "appVerified": False,
                "verificationStatus": "Unverified",
                "mobileUserId": None,
                "verifiedAt": None,
                "isCaptain": False,
                "history": history,
                "source": "excel-import",
                "externalId": None,
                "createdAt": now_iso,
            }
            db.players.insert_one(new_doc)
            players_inserted += 1

        row_to_player_id[p["excelRow"]] = pid
        p["assignedPlayerId"] = pid
        p["assignedTeamId"] = team_id

    # Recalculate team squad/verification/flagged counts
    for team_doc in club_norm_to_team.values():
        recalculate_team_verification(db, team_doc["id"])

    # Replace open issues from previous runs of same filename only by storing per batch
    review_docs: list[dict[str, Any]] = []
    dispute_enquiries_created = 0
    for issue in parsed["issues"]:
        club_norm = normalize_club_name(issue["clubName"])[1]
        t_doc = club_norm_to_team.get(club_norm)
        p_id = row_to_player_id.get(issue["excelRow"])
        rev_doc = {
            "id": f"rev-{secrets.token_hex(4)}",
            "batchId": batch_id,
            "excelRow": issue["excelRow"],
            "serialNo": issue["serialNo"],
            "issueType": issue["issueType"],
            "severity": issue["severity"],
            "playerId": p_id,
            "teamId": t_doc["id"] if t_doc else None,
            "clubName": issue["clubName"],
            "playerName": issue["playerName"],
            "rawValue": issue["rawValue"],
            "suggestedFix": issue["suggestedFix"],
            "status": issue["status"],
            "createdAt": now_iso,
        }
        review_docs.append(rev_doc)

        # Create a Board Enquiry for unresolved cross-club dual registrations
        if create_dispute_enquiries and issue["issueType"] == "duplicate_cross_club" and issue["status"] == "open":
            subj = f"Dual-Club Registration Dispute: {issue['playerName']}"
            if not db.enquiries.find_one({"subject": subj}):
                db.enquiries.insert_one({
                    "id": f"enq-{secrets.token_hex(4)}",
                    "subject": subj,
                    "from": f"Excel Import Audit ({issue['clubName']})",
                    "category": "Player Dispute",
                    "date": datetime.now().strftime("%b %d, %Y"),
                    "status": "New",
                    "message": f"{issue['rawValue']}. {issue['suggestedFix']}.",
                    "reply": "",
                    "createdAt": now_iso,
                })
                dispute_enquiries_created += 1

    if review_docs:
        db.import_review_queue.insert_many(review_docs)

    batch_doc = {
        "id": batch_id,
        "fileName": parsed["fileName"],
        "uploadedBy": uploaded_by,
        "status": "committed",
        "totalRows": parsed["totalRows"],
        "teamsCreated": teams_created,
        "teamsUpdated": teams_updated,
        "playersInserted": players_inserted,
        "playersUpdated": players_updated,
        "duplicatesArchived": parsed["duplicatesArchivedCount"],
        "openIssuesCount": parsed["openIssuesCount"],
        "disputeEnquiriesCreated": dispute_enquiries_created,
        "autoFixes": parsed["autoFixes"],
        "issueBreakdown": parsed["issueBreakdown"],
        "createdAt": now_iso,
    }
    db.import_batches.insert_one(batch_doc)

    return strip_id(batch_doc) or batch_doc


def export_cleaned_workbook(parsed: dict[str, Any], output_path: Path) -> Path:
    """Export a clean multi-sheet Excel workbook (Summary, Teams, Players_Clean, Review_And_Duplicates)."""
    wb = openpyxl.Workbook()

    header_fill = PatternFill(start_color="0A8442", end_color="0A8442", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True)
    warn_fill = PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid")
    err_fill = PatternFill(start_color="FEE2E2", end_color="FEE2E2", fill_type="solid")

    def style_header(ws: Any) -> None:
        ws.freeze_panes = "A2"
        for cell in ws[1]:
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = Alignment(vertical="center", horizontal="left")

    def autosize(ws: Any, max_width: int = 42) -> None:
        for col_idx in range(1, ws.max_column + 1):
            letter = get_column_letter(col_idx)
            longest = 10
            for row in ws.iter_rows(min_col=col_idx, max_col=col_idx, values_only=True):
                val = str(row[0] or "")
                if len(val) > longest:
                    longest = len(val)
            ws.column_dimensions[letter].width = min(longest + 3, max_width)

    # Sheet 1: Summary
    ws_sum = wb.active
    ws_sum.title = "Summary"
    ws_sum.append(["Metric", "Value"])
    summary_rows = [
        ("Source File", parsed["fileName"]),
        ("Total Raw Rows Read", parsed["totalRows"]),
        ("Clean Canonical Vavuniya Clubs", parsed["teamsCount"]),
        ("Unique Cleaned Players", parsed["cleanPlayersCount"]),
        ("Duplicate Rows Archived", parsed["duplicatesArchivedCount"]),
        ("Open Admin Review Items", parsed["openIssuesCount"]),
    ]
    for k, v in parsed["autoFixes"].items():
        summary_rows.append((f"Auto-Fix: {k}", v))
    for k, v in parsed["issueBreakdown"].items():
        summary_rows.append((f"Issue Category: {k}", v))
    for r in summary_rows:
        ws_sum.append(list(r))
    style_header(ws_sum)
    autosize(ws_sum)

    # Sheet 2: Teams
    ws_teams = wb.create_sheet("Teams")
    ws_teams.append([
        "Club Name (Clean)", "Short Code", "District", "Inferred Area",
        "Home Ground", "Lat", "Lng", "Contact Phone",
        "Players Count", "Flagged Players", "Merged Raw Aliases",
    ])
    for t in parsed["teams"]:
        ws_teams.append([
            t["name"], t["shortCode"], t["district"], t["area"],
            t["ground"], t["lat"], t["lng"], t["phone"],
            t["registeredPlayersCount"], t["flaggedPlayersCount"], ", ".join(t["aliases"]),
        ])
    style_header(ws_teams)
    autosize(ws_teams)

    # Sheet 3: Players_Clean
    ws_players = wb.create_sheet("Players_Clean")
    ws_players.append([
        "Board ID", "Excel Row", "S.No", "Club Name (Clean)", "Full Name (Clean)",
        "DOB (YYYY-MM-DD)", "DOB Status", "Has NIC", "NIC (Display)", "NIC (12-Digit)", "NIC Status",
        "Phone", "Phone (E.164)", "Alt Phone", "WhatsApp", "Email", "Email Status",
        "Area", "Address", "Jersey", "Role", "Wicket Keeper", "Batting Style", "Bowling Style",
        "Previous Club", "Release Date", "Release Letter", "Photo Thumbnail URL", "Data Quality Flags",
    ])
    for p in parsed["players"]:
        ws_players.append([
            p.get("assignedPlayerId", ""), p["excelRow"], p["sourceSerialNo"], p["clubCanonical"], p["name"],
            p["dob"], p["dobStatus"], "Yes" if p["hasNic"] else "No", p["nic"], p["nicNormalized"] or "", p["nicStatus"],
            p["phone"], p["phoneNormalized"], p["phoneAlt"], p["whatsapp"], p["email"], p["emailStatus"],
            p["area"], p["address"], p["jersey"], p["role"], "Yes" if p["isWicketKeeper"] else "No",
            p["batting"], p["bowling"], p["previousClub"], p["releaseDate"],
            "Yes" if p["hasReleaseLetter"] else ("No" if p["hasPreviousClub"] else ""),
            p["avatarUrl"], ", ".join(p["dataQualityFlags"]),
        ])
        if any(f in ("invalid_nic", "invalid_phone", "duplicate_cross_club") for f in p["dataQualityFlags"]):
            for c in ws_players[ws_players.max_row]:
                c.fill = err_fill
        elif any(f in ("invalid_email", "suspect_dob", "missing_release_letter") for f in p["dataQualityFlags"]):
            for c in ws_players[ws_players.max_row]:
                c.fill = warn_fill
    style_header(ws_players)
    autosize(ws_players)

    # Sheet 4: Review_And_Duplicates
    ws_rev = wb.create_sheet("Review_And_Duplicates")
    ws_rev.append([
        "Excel Row", "S.No", "Issue Type", "Severity", "Status",
        "Club Name", "Player Name", "Raw Details", "Suggested Fix",
    ])
    for i in sorted(parsed["issues"], key=lambda x: (0 if x["severity"] == "error" else (1 if x["severity"] == "warning" else 2), x["excelRow"])):
        ws_rev.append([
            i["excelRow"], i["serialNo"], i["issueType"], i["severity"], i["status"],
            i["clubName"], i["playerName"], i["rawValue"], i["suggestedFix"],
        ])
        if i["severity"] == "error":
            for c in ws_rev[ws_rev.max_row]:
                c.fill = err_fill
        elif i["severity"] == "warning":
            for c in ws_rev[ws_rev.max_row]:
                c.fill = warn_fill
    style_header(ws_rev)
    autosize(ws_rev, max_width=60)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(str(output_path))
    return output_path
