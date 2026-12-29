"""Player verification: match with the Sportynix app, then board admin approval.

    Unverified -> Pending Approval -> App Verified
                                   -> Rejected

Matching never verifies anyone. approve_request() is the only code that may set
appVerified=True on a player.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import secrets
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta
from typing import Any
from urllib.parse import urlsplit

from fastapi import HTTPException
from pymongo import ASCENDING, ReturnDocument
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from .helpers import now_utc, recalculate_team_verification, to_iso_z
from .identity import normalize_board_id

logger = logging.getLogger(__name__)

UNVERIFIED = "Unverified"
PENDING = "Pending Approval"
VERIFIED = "App Verified"
REJECTED = "Rejected"

BATCH_SIZE = 100
MIN_APP_AGE = 13

REASON_MESSAGES = {
    "matched": "Matched with a Sportynix app account. Waiting for board approval.",
    "no_account": "No Sportynix app account uses this phone number yet.",
    "under_13": "Under 13. The Sportynix app does not accept this player yet.",
    "phone_not_verified": "The player has an app account but has not verified the phone number by OTP.",
    "id_not_entered": "The player has not entered a NIC or Board ID in the app yet.",
    "id_mismatch": "The NIC or Board ID entered in the app is different from the board's.",
    "wrong_id_type": "The player entered the wrong type of ID in the app (NIC instead of Board ID, or the reverse).",
    "several_accounts": "More than one app account uses this phone number.",
    "account_already_linked": "This app account is already linked to another board player.",
    "different_account": "The new NIC belongs to a different app account from the one already linked.",
    "incomplete_board_details": "The board record needs a valid phone number and NIC.",
    "updated": "The player's ID in the app now matches the board's.",
}


class SyncError(Exception):
    """The Sportynix app backend is not configured or could not be used."""


# ---------------------------------------------------------------------------
# App backend client
# ---------------------------------------------------------------------------
def _settings(db: Database[dict[str, Any]]) -> tuple[str, str]:
    cfg = db.mobile_sync_config.find_one({"id": 1}, {"_id": 0}) or {}
    url = (os.getenv("MOBILE_API_URL") or str(cfg.get("baseUrl") or "")).strip().rstrip("/")
    key = (os.getenv("MOBILE_API_KEY") or str(cfg.get("apiKey") or "")).strip()
    return url.removesuffix("/api"), key


def is_configured(db: Database[dict[str, Any]]) -> bool:
    return all(_settings(db))


def _call(db: Database[dict[str, Any]], endpoint: str, body: dict[str, Any]) -> dict[str, Any]:
    url, key = _settings(db)
    if not url or not key:
        raise SyncError("The Sportynix app connection is not set up. Set MOBILE_API_URL and MOBILE_API_KEY.")
    parts = urlsplit(url)
    if parts.scheme != "https" and parts.hostname not in ("localhost", "127.0.0.1"):
        raise SyncError("MOBILE_API_URL must use https.")
    request = urllib.request.Request(
        f"{url}/api/board-sync/{endpoint}/",
        data=json.dumps({"boardCode": os.getenv("BOARD_CODE", "VAV"), **body}).encode(),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {key}",
            # Cloudflare in front of the app API blocks Python's default user agent (error 1010)
            "User-Agent": "SportynixBoard/1.0",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            data = json.loads(response.read())
    except urllib.error.HTTPError as exc:
        raise SyncError(f"The Sportynix app backend refused the request (HTTP {exc.code}).") from exc
    except (OSError, ValueError) as exc:
        raise SyncError("Could not reach the Sportynix app backend. Try again shortly.") from exc
    if not isinstance(data, dict):
        raise SyncError("The Sportynix app backend sent an unexpected answer.")
    return data


def _post(db: Database[dict[str, Any]], endpoint: str, players: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    results: dict[str, dict[str, Any]] = {}
    for start in range(0, len(players), BATCH_SIZE):
        data = _call(db, endpoint, {"players": players[start:start + BATCH_SIZE]})
        try:
            results.update({str(item["boardPlayerId"]): item for item in data["results"]})
        except (KeyError, TypeError) as exc:
            raise SyncError("The Sportynix app backend sent an unexpected answer.") from exc
    return results


# ---------------------------------------------------------------------------
# Matching
# ---------------------------------------------------------------------------
def _nic_upgrade(player: dict[str, Any]) -> dict[str, Any] | None:
    return (player.get("nicUpgrade") or None) if player.get("appVerified") else None


def lookup_details(player: dict[str, Any]) -> dict[str, Any]:
    """What this player is matched on: NIC, or Board ID when they have no NIC."""
    upgrade = _nic_upgrade(player)
    nic = upgrade["nicNormalized"] if upgrade else player.get("nicNormalized")
    if nic:
        id_type, id_value = "nic", nic
    elif str(player.get("nic") or "").strip():
        id_type, id_value = "nic", ""  # A NIC was given but is invalid: the board must correct it
    else:
        id_type, id_value = "board_id", normalize_board_id(player["id"])
    return {
        "boardPlayerId": player["id"],
        "idType": id_type,
        "idValue": id_value,
        "phone": player.get("phoneNormalized") or "",
        "email": player.get("emailNormalized") or "",
    }


def _needs_check(player: dict[str, Any]) -> bool:
    return not player.get("appVerified") or bool(_nic_upgrade(player))


def _is_under_age(player: dict[str, Any]) -> bool:
    try:
        born = date.fromisoformat(str(player.get("dob") or "")[:10])
    except ValueError:
        return False
    today = date.today()
    return today.year - born.year - ((today.month, today.day) < (born.month, born.day)) < MIN_APP_AGE


def _fingerprint(player: dict[str, Any], details: dict[str, Any], app_user: dict[str, Any]) -> str:
    """Identifies exactly what an admin saw, so a decision applies only to that."""
    shown = [
        details, player.get("name"), player.get("dob"),
        [app_user.get(k) for k in ("mobileUserId", "fullName", "dateOfBirth", "email", "phone", "idValue")],
    ]
    return hashlib.sha256(json.dumps(shown, sort_keys=True, default=str).encode()).hexdigest()


def _close_pending(db: Database[dict[str, Any]], player_id: str, why: str) -> None:
    db.verification_requests.update_many(
        {"playerId": player_id, "status": "Pending"},
        {"$set": {"status": "Cancelled", "closedReason": why, "updatedAt": to_iso_z(now_utc())}},
    )


def _set_result(db: Database[dict[str, Any]], player: dict[str, Any], reason: str, status: str) -> None:
    updates: dict[str, Any] = {"verificationReason": reason, "verificationCheckedAt": to_iso_z(now_utc())}
    if not player.get("appVerified"):
        updates["verificationStatus"] = status
    db.players.update_one({"id": player["id"], "appVerified": player.get("appVerified", False)}, {"$set": updates})


def _apply_result(
    db: Database[dict[str, Any]], details: dict[str, Any], result: dict[str, Any], recheck_rejected: bool,
) -> None:
    player = db.players.find_one({"id": details["boardPlayerId"]}, {"_id": 0})
    # Skip if the record was edited while the app backend was being asked
    if not player or not _needs_check(player) or lookup_details(player) != details:
        return
    player_id = player["id"]
    was_rejected = player.get("verificationStatus") == REJECTED
    app_user = result.get("user") or {}
    mobile_id = str(app_user.get("mobileUserId") or "")
    reason = str(result.get("reason") or "no_account")

    if result.get("matched") and mobile_id:
        linked_id = player.get("mobileUserId")
        if player.get("appVerified") and linked_id != mobile_id:
            reason = "different_account"
        elif db.players.find_one({"mobileUserId": mobile_id, "id": {"$ne": player_id}}):
            reason = "account_already_linked"
        else:
            fingerprint = _fingerprint(player, details, app_user)
            already_rejected = db.verification_requests.find_one(
                {"playerId": player_id, "status": "Rejected", "fingerprint": fingerprint}
            )
            reopened = db.verification_requests.find_one({"playerId": player_id, "status": "Pending"})
            if already_rejected and not reopened and not recheck_rejected:
                _set_result(db, player, "matched", REJECTED)
                return
            now = to_iso_z(now_utc())
            # Tried twice: a check running at the same moment may have just opened this
            # player's request, and then the second try updates it.
            for _ in range(2):
                try:
                    db.verification_requests.find_one_and_update(
                        {"playerId": player_id, "status": "Pending"},
                        {
                            "$set": {
                                "kind": "nic_change" if player.get("appVerified") else "verify",
                                "mobileUserId": mobile_id,
                                "emailStatus": result.get("emailStatus"),
                                "appUser": app_user,
                                "fingerprint": fingerprint,
                                "updatedAt": now,
                            },
                            "$setOnInsert": {"id": f"ver-{secrets.token_hex(6)}", "createdAt": now},
                        },
                        upsert=True,
                    )
                except DuplicateKeyError:
                    continue
                _set_result(db, player, "matched", PENDING)
                return
            reason = "account_already_linked"
    elif reason == "no_account" and _is_under_age(player):
        reason = "under_13"

    _close_pending(db, player_id, reason)
    _set_result(db, player, reason, REJECTED if was_rejected else UNVERIFIED)


def check_players(
    db: Database[dict[str, Any]], player_ids: list[str] | None = None, recheck_rejected: bool = False,
) -> dict[str, int]:
    """Look players up in the app and queue matches. None means everyone still unverified."""
    query: dict[str, Any] = {"$or": [{"appVerified": {"$ne": True}}, {"nicUpgrade": {"$type": "object"}}]}
    if player_ids is not None:
        query["id"] = {"$in": player_ids}
    lookups = [lookup_details(p) for p in db.players.find(query, {"_id": 0})]
    results = _post(db, "match", lookups) if lookups else {}
    for details in lookups:
        result = results.get(details["boardPlayerId"])
        if result:
            _apply_result(db, details, result, recheck_rejected)
    pending = db.verification_requests.count_documents(
        {"status": "Pending", **({"playerId": {"$in": player_ids}} if player_ids is not None else {})}
    )
    return {"checked": len(lookups), "pending": pending}


def check_quietly(db: Database[dict[str, Any]], player_ids: list[str] | None = None) -> None:
    """Background variant. Failures are picked up by the next scheduled check."""
    if not is_configured(db):
        return
    try:
        check_players(db, player_ids)
    except SyncError as exc:
        logger.warning("Verification check failed: %s", exc)


def refresh_stats(db: Database[dict[str, Any]], player_ids: list[str] | None = None) -> int:
    """Update cricket stats of linked players and flag deleted app accounts."""
    query: dict[str, Any] = {"appVerified": True, "mobileUserId": {"$type": "string"}}
    if player_ids is not None:
        query["id"] = {"$in": player_ids}
    linked = [
        {"boardPlayerId": p["id"], "mobileUserId": p["mobileUserId"], "teamId": p.get("teamId")}
        for p in db.players.find(query, {"_id": 0, "id": 1, "mobileUserId": 1, "teamId": 1})
    ]
    if not linked:
        return 0
    payload = [{k: p[k] for k in ("boardPlayerId", "mobileUserId")} for p in linked]
    results = _post(db, "stats", payload)
    updated = 0
    for item in linked:
        result = results.get(item["boardPlayerId"])
        if not result:
            continue
        updates: dict[str, Any] = {"appAccountMissing": not result.get("accountExists")}
        stats = result.get("stats") or {}
        if stats.get("matches"):  # Keep board-entered figures until the player has app matches
            updates.update({k: stats[k] for k in ("matches", "runs", "wickets", "sr", "economy", "sportRate") if k in stats})
            updated += 1
        db.players.update_one({"id": item["boardPlayerId"], "mobileUserId": item["mobileUserId"]}, {"$set": updates})
    for team_id in {p["teamId"] for p in linked}:
        recalculate_team_verification(db, team_id)
    return updated


def run_scheduled_check(db: Database[dict[str, Any]], every_minutes: int) -> bool:
    """Run the full check if due. Safe to call from several server processes."""
    if not is_configured(db):
        return False
    due_before = to_iso_z(now_utc() - timedelta(minutes=every_minutes))
    claimed = db.mobile_sync_config.find_one_and_update(
        {"id": 1, "$or": [{"lastAutoCheckAt": None}, {"lastAutoCheckAt": {"$lt": due_before}}]},
        {"$set": {"lastAutoCheckAt": to_iso_z(now_utc())}},
    )
    if not claimed:
        return False
    summary = check_players(db)
    refresh_stats(db)
    sync_app_teams(db)
    sync_player_cards(db)
    sync_team_media(db)
    sync_tournaments(db)
    logger.info("Verification check: %s", summary)
    return True


# ---------------------------------------------------------------------------
# Club teams in the app
# ---------------------------------------------------------------------------
def queue_app_team(db: Database[dict[str, Any]], team_id: str | None) -> None:
    """Mark a club to be sent to the app. Each call gets its own ticket, see sync_app_teams."""
    if team_id:
        db.teams.update_one(
            {"id": team_id}, {"$set": {"appTeamSyncPending": True, "appTeamSyncTicket": secrets.token_hex(8)}},
        )


def sync_app_teams(db: Database[dict[str, Any]]) -> int:
    """Send queued clubs to the app. A club stays queued until the app has answered.

    The app creates the team once the captain is verified, makes the captain its
    admin, and adds every verified player of the club.
    """
    synced = 0
    # "Not False" also takes clubs from before this feature, once
    wanted = {"_id": 0, "id": 1, "name": 1, "area": 1, "appTeamSyncTicket": 1}
    for team in db.teams.find({"appTeamSyncPending": {"$ne": False}}, wanted):
        squad = db.players.find(
            {"teamId": team["id"], "appVerified": True, "mobileUserId": {"$type": "string"}},
            {"_id": 0, "id": 1, "mobileUserId": 1, "isCaptain": 1},
        )
        players = [
            {"boardPlayerId": p["id"], "mobileUserId": p["mobileUserId"], "isCaptain": bool(p.get("isCaptain"))}
            for p in squad
        ]
        updates: dict[str, Any] = {}
        if players:
            answer = _call(db, "team", {
                "team": {"boardTeamId": team["id"], "name": team["name"], "area": team.get("area")},
                "players": players[:BATCH_SIZE],
            })
            if answer.get("appTeamId"):
                updates.update({"mobileTeamId": str(answer["appTeamId"]), "mobileTeamSyncedAt": to_iso_z(now_utc())})
                synced += 1
        if updates:
            db.teams.update_one({"id": team["id"]}, {"$set": updates})
        # Done only if nobody queued the club again while its squad was being sent:
        # two officers accepting players of one club at once must not lose the later player
        db.teams.update_one(
            {"id": team["id"], "appTeamSyncTicket": team.get("appTeamSyncTicket")},
            {"$set": {"appTeamSyncPending": False}},
        )
    return synced


def _card_photo(player: dict[str, Any]) -> str:
    """The player's photo if the app can show it: a link, or a small uploaded picture."""
    photo = str(player.get("avatarUrl") or "")
    return photo if photo.startswith(("https://", "data:image/")) and len(photo) <= 400_000 else ""


def sync_player_cards(db: Database[dict[str, Any]], player_ids: list[str] | None = None) -> int:
    """Send verified players' ID cards to the app, and withdraw the card of anyone no longer verified."""
    query: dict[str, Any] = {"$or": [
        {"appVerified": True, "mobileUserId": {"$type": "string"}},
        {"appCardUserId": {"$type": "string"}},  # Has a card in the app that may need withdrawing
    ]}
    if player_ids is not None:
        query["id"] = {"$in": player_ids}
    players = list(db.players.find(query, {"_id": 0}))
    if not players:
        return 0
    clubs = {t["id"]: t["name"] for t in db.teams.find({}, {"_id": 0, "id": 1, "name": 1})}
    items = []
    for p in players:
        verified = bool(p.get("appVerified") and p.get("mobileUserId"))
        items.append({
            "boardPlayerId": p["id"],
            "mobileUserId": p["mobileUserId"] if verified else p.get("appCardUserId"),
            "verified": verified,
            "card": {
                "boardName": os.getenv("BOARD_NAME", "Vavuniya District Cricket Board"),
                "authority": os.getenv("BOARD_SHORT_NAME", "Vavuniya Board"),
                "season": os.getenv("BOARD_SEASON", "2026/27"),
                "photo": _card_photo(p),
                "phone": p.get("phone"),
                "email": p.get("email"),
                "batting": p.get("batting"),
                "bowling": p.get("bowling"),
                "emergencyContact": p.get("emergencyContact"),
                "name": p.get("name"),
                "club": clubs.get(p.get("teamId")) or "No club",
                "role": p.get("role"),
                "area": p.get("area"),
                "jersey": p.get("jersey"),
                "status": p.get("status"),
                "isCaptain": bool(p.get("isCaptain")),
            },
        })
    results = _post(db, "players", items)
    for item in items:
        if item["boardPlayerId"] in results:
            db.players.update_one(
                {"id": item["boardPlayerId"]},
                {"$set": {"appCardUserId": item["mobileUserId"] if item["verified"] else None}},
            )
    return len(items)


def sync_app_quietly(db: Database[dict[str, Any]], player_ids: list[str] | None = None) -> None:
    """Background variant. Whatever fails is sent again by the next scheduled check."""
    if not is_configured(db):
        return
    try:
        sync_app_teams(db)
        sync_player_cards(db, player_ids)
    except SyncError as exc:
        logger.warning("Sending teams and ID cards to the app failed: %s", exc)


# ---------------------------------------------------------------------------
# Tournaments hosted by the board's clubs in the app
# ---------------------------------------------------------------------------
TOURNAMENT_PENDING = "Pending Approval"
TOURNAMENT_REJECTED = "Rejected"
_ENTERED = ("approved", "finalized")
# App status -> (what the board shows, progress when no match has been played yet)
_APP_STAGES = {
    "draft": ("Approved", 5),
    "published": ("Approved", 5),
    "applications_open": ("Applications Open", 10),
    "applications_closed": ("Applications Closed", 20),
    "finalized": ("Teams Finalized", 30),
    "ongoing": ("Matches Running", 40),
    "completed": ("Completed", 100),
    "cancelled": ("Cancelled", 0),
}
DECISION_MESSAGES = {
    "not_found": "This tournament no longer exists in the Sportynix app.",
    "note_required": "Give the reason for rejecting, so the captain knows what to change.",
    "already_approved": "This tournament is already approved and teams may have applied, so it cannot be rejected.",
}


def _short_date(value: str | None) -> str:
    try:
        return datetime.fromisoformat(str(value)).strftime("%b %d, %Y")
    except ValueError:
        return ""


def _tournament_doc(row: dict[str, Any]) -> dict[str, Any]:
    """One app tournament in the shape the board's Tournaments page shows."""
    approval = row.get("approvalStatus")
    applications = [a for a in row.get("applications") or [] if isinstance(a, dict)]
    entered = [a for a in applications if a.get("status") in _ENTERED]
    stage, progress = _APP_STAGES.get(str(row.get("status")), ("Approved", 5))
    total, done = int(row.get("matchesTotal") or 0), int(row.get("matchesCompleted") or 0)
    if total and stage != "Completed":
        progress = max(progress, min(95, 40 + round(55 * done / total)))
    if approval == "pending":
        status, stage, progress = TOURNAMENT_PENDING, "Waiting for the board", 0
    elif approval == "rejected":
        status, stage, progress = TOURNAMENT_REJECTED, "Rejected", 0
    else:
        status = "Completed" if stage in ("Completed", "Cancelled") else "Ongoing"
    start, end = _short_date(row.get("startDate")), _short_date(row.get("endDate"))
    overs = f"{row['overs']} Overs" if row.get("overs") else str(row.get("format") or "")
    return {
        "code": f"#APP-{str(row['id'])[:6].upper()}",
        "name": str(row.get("name") or ""),
        "description": str(row.get("description") or ""),
        "organizerTeamId": row.get("hostBoardTeamId"),
        "organizerName": str(row.get("hostTeamName") or row.get("hostName") or "A club"),
        "hostName": str(row.get("hostName") or ""),
        "hostPhone": str(row.get("hostPhone") or ""),
        "venue": str(row.get("venue") or "Not set"),
        "status": status,
        "progress": progress,
        "stage": stage,
        "format": " • ".join(part for part in (overs, str(row.get("variant") or "").title()) if part),
        "dates": " – ".join(part for part in (start, end) if part) or "Dates not set",
        "teamsCount": len(entered),
        "teamCapacity": int(row.get("teamCapacity") or 0),
        "minPlayers": int(row.get("minPlayers") or 0),
        "applicationsWaiting": sum(1 for a in applications if a.get("status") == "pending"),
        "participatingIds": [a["boardTeamId"] for a in entered if a.get("boardTeamId")],
        "champion": row.get("champion"),
        "source": "app",
        "externalId": str(row["id"]),
        "approvalStatus": approval,
        "approvalNote": str(row.get("approvalNote") or ""),
        "createdAt": row.get("createdAt"),
    }


def sync_tournaments(db: Database[dict[str, Any]]) -> int:
    """Copy the tournaments of the board's clubs from the app. The app owns them; the board only decides."""
    rows = _call(db, "tournaments", {"players": []}).get("tournaments")
    if not isinstance(rows, list):
        raise SyncError("The Sportynix app backend sent an unexpected answer.")
    seen = []
    for row in rows:
        if not isinstance(row, dict) or not row.get("id"):
            continue
        doc_id = f"app-{row['id']}"
        seen.append(doc_id)
        db.tournaments.update_one({"id": doc_id}, {"$set": _tournament_doc(row)}, upsert=True)
    # A tournament its host deleted in the app
    db.tournaments.delete_many({"source": "app", "id": {"$nin": seen}})
    return len(seen)


def sync_team_media(db: Database[dict[str, Any]]) -> int:
    """Show the logo and banner a club set in the app, unless the board uploaded its own.

    logoFromApp / coverFromApp mark a picture that came from the app, so a later
    change in the app replaces it while a picture the board chose is left alone.
    """
    rows = _call(db, "team-media", {"players": []}).get("teams")
    if not isinstance(rows, list):
        raise SyncError("The Sportynix app backend sent an unexpected answer.")
    changed = 0
    for row in rows:
        if not isinstance(row, dict) or not row.get("boardTeamId"):
            continue
        team = db.teams.find_one({"id": str(row["boardTeamId"])}, {"_id": 0})
        if not team:
            continue
        updates: dict[str, Any] = {}
        for field, flag, stock in (("logoUrl", "logoFromApp", ""), ("coverUrl", "coverFromApp", "/grounds/")):
            current = str(team.get(field) or "")
            from_app = str(row.get(field) or "")
            if not from_app.startswith(("https://", "http://")):
                from_app = ""
            board_has_own = bool(current) and not team.get(flag) and not (stock and current.startswith(stock))
            if board_has_own:
                continue
            if from_app and from_app != current:
                updates.update({field: from_app, flag: True})
                if stock and not team.get(flag):
                    updates[f"{field}Before"] = current
            elif not from_app and team.get(flag):
                # The club removed its picture in the app
                updates.update({field: str(team.get(f"{field}Before") or ""), flag: False})
        if updates:
            db.teams.update_one({"id": team["id"]}, {"$set": updates})
            changed += 1
    return changed


def sync_team_media_if_due(db: Database[dict[str, Any]], seconds: int = 30) -> None:
    """Refresh club pictures when a page asks for the clubs, at most once per half minute. Never fails the page."""
    if not is_configured(db):
        return
    due_before = to_iso_z(now_utc() - timedelta(seconds=seconds))
    claimed = db.mobile_sync_config.find_one_and_update(
        {"id": 1, "$or": [{"lastTeamMediaAt": None}, {"lastTeamMediaAt": {"$exists": False}}, {"lastTeamMediaAt": {"$lt": due_before}}]},
        {"$set": {"lastTeamMediaAt": to_iso_z(now_utc())}},
    )
    if not claimed:
        return
    try:
        sync_team_media(db)
    except SyncError as exc:
        logger.warning("Reading club pictures from the app failed: %s", exc)


def sync_tournaments_quietly(db: Database[dict[str, Any]]) -> None:
    if not is_configured(db):
        return
    try:
        sync_tournaments(db)
    except SyncError as exc:
        logger.warning("Reading tournaments from the app failed: %s", exc)


def decide_tournament(
    db: Database[dict[str, Any]], tournament_id: str, approve: bool, note: str, actor: dict[str, Any],
) -> dict[str, Any]:
    """The board's decision on a club's tournament, sent to the app. Returns the tournament as it now is."""
    tournament = db.tournaments.find_one({"id": tournament_id, "source": "app"}, {"_id": 0})
    if not tournament:
        raise LookupError("Tournament not found.")
    note = note.strip()
    if not approve and not note:
        raise ValueError(DECISION_MESSAGES["note_required"])
    answer = _call(db, "tournament-decision", {
        "players": [], "tournamentId": tournament["externalId"],
        "decision": "approve" if approve else "reject", "note": note,
    })
    if not answer.get("ok"):
        if answer.get("reason") == "not_found":
            db.tournaments.delete_one({"id": tournament_id})
        raise ValueError(DECISION_MESSAGES.get(str(answer.get("reason")), "The Sportynix app refused this decision."))
    if answer.get("reason") != "already_decided":  # Keep who decided first
        db.tournaments.update_one({"id": tournament_id}, {"$set": {
            "decidedBy": actor.get("fullName") or actor.get("email"),
            "decidedByRole": actor.get("role"),
            "decidedAt": to_iso_z(now_utc()),
        }})
    sync_tournaments(db)
    return db.tournaments.find_one({"id": tournament_id}, {"_id": 0}) or tournament


def tournament_details(db: Database[dict[str, Any]], tournament_id: str) -> dict[str, Any]:
    """One tournament in full. For an app tournament the teams, fixtures and awards are read live."""
    tournament = db.tournaments.find_one({"id": tournament_id}, {"_id": 0})
    if not tournament:
        raise LookupError("Tournament not found.")
    empty = {"tournament": tournament, "info": None, "teams": [], "matches": [], "openSlots": 0, "awards": None}
    if tournament.get("source") != "app":
        return empty
    answer = _call(db, "tournament", {"players": [], "tournamentId": tournament["externalId"]})
    if not answer.get("ok"):
        raise LookupError(DECISION_MESSAGES["not_found"])
    info = answer.get("tournament") if isinstance(answer.get("tournament"), dict) else {}
    # Keep the card in step with what was just read
    db.tournaments.update_one({"id": tournament_id}, {"$set": _tournament_doc(info)})
    # Players on a scorecard get their profile figures refreshed, so a live match shows on their card too
    scored = {
        str(person["boardPlayerId"])
        for match in answer.get("matches") or [] if isinstance(match, dict)
        for inning in match.get("innings") or [] if isinstance(inning, dict)
        for person in [*(inning.get("batters") or []), *(inning.get("bowlers") or [])]
        if isinstance(person, dict) and person.get("boardPlayerId")
    }
    if scored:
        try:
            refresh_stats(db, sorted(scored))
        except SyncError as exc:
            logger.warning("Stats refresh for scorecard players failed: %s", exc)
    return {
        "tournament": db.tournaments.find_one({"id": tournament_id}, {"_id": 0}) or tournament,
        "info": info,
        "teams": answer.get("teams") or [],
        "matches": answer.get("matches") or [],
        "openSlots": int(answer.get("openSlots") or 0),
        "awards": answer.get("awards"),
    }


# ---------------------------------------------------------------------------
# Team changes: a player leaving, being removed from, or joining a club's app team
# ---------------------------------------------------------------------------
TEAM_CHANGE_MESSAGES = {
    "not_found": "This request no longer exists in the Sportynix app.",
    "note_required": "Give the reason for rejecting, so the player and the captain know why.",
    "not_ready": "The captain has not approved this request yet.",
}


def _change_player(db: Database[dict[str, Any]], row: dict[str, Any]) -> dict[str, Any] | None:
    """The board's player behind a request, if the app account is a verified board player."""
    wanted = {"_id": 0, "id": 1, "name": 1, "teamId": 1, "role": 1, "avatarUrl": 1, "isCaptain": 1, "history": 1, "appVerified": 1}
    board_id, mobile_id = str(row.get("boardPlayerId") or ""), str(row.get("mobileUserId") or "")
    player = db.players.find_one({"id": board_id, "appVerified": True}, wanted) if board_id else None
    if not player and mobile_id:
        player = db.players.find_one({"mobileUserId": mobile_id, "appVerified": True}, wanted)
    return player


def _team_change_row(db: Database[dict[str, Any]], row: dict[str, Any], names: dict[str, str]) -> dict[str, Any]:
    player = _change_player(db, row)
    log = db.team_change_log.find_one({"id": str(row.get("id"))}, {"_id": 0}) or {}
    team_id = str(row.get("boardTeamId") or "")
    from_ids = [t for t in row.get("currentBoardTeamIds") or [] if t != team_id]
    return {
        "id": str(row.get("id")),
        "kind": row.get("kind"),
        "status": row.get("status"),
        "reason": row.get("reason") or "",
        "note": row.get("note") or "",
        "createdAt": row.get("createdAt"),
        "decidedAt": row.get("decidedAt"),
        "teamId": team_id,
        "teamName": names.get(team_id) or row.get("teamName") or "",
        "playerName": (player or {}).get("name") or row.get("playerName") or "",
        "appName": row.get("playerName") or "",
        "playerId": (player or {}).get("id"),
        "playerRole": (player or {}).get("role") or "",
        "playerPhoto": (player or {}).get("avatarUrl") or "",
        # False: an app account the board has not verified as one of its players
        "registered": bool(player),
        "boardClub": names.get(str((player or {}).get("teamId") or ""), ""),
        "fromTeams": [names.get(t, t) for t in from_ids],
        "requestedBy": row.get("requestedBy") or "",
        "captain": row.get("captain") or "",
        "decidedBy": log.get("decidedBy") or "",
        "decidedByRole": log.get("decidedByRole") or "",
    }


def list_team_changes(db: Database[dict[str, Any]]) -> dict[str, Any]:
    """Requests waiting for the board and the last ones it decided, read live from the app."""
    if not is_configured(db):
        return {"pending": [], "decided": [], "waitingForCaptain": 0, "connected": False}
    answer = _call(db, "team-changes", {"players": []})
    names = {t["id"]: t.get("name") or "" for t in db.teams.find({}, {"_id": 0, "id": 1, "name": 1})}

    def rows(key: str) -> list[dict[str, Any]]:
        return [_team_change_row(db, row, names) for row in answer.get(key) or [] if isinstance(row, dict)]

    return {
        "pending": rows("pending"),
        "decided": rows("decided"),
        "waitingForCaptain": int(answer.get("waitingForCaptain") or 0),
        "connected": True,
    }


def _move_player(db: Database[dict[str, Any]], player: dict[str, Any], new_team_id: str | None) -> None:
    """Record in the board's register that the player left their club, or moved to another."""
    old_team_id = player.get("teamId")
    if old_team_id == new_team_id:
        return
    club = "Unassigned"
    if new_team_id:
        club = (db.teams.find_one({"id": new_team_id}, {"_id": 0, "name": 1}) or {}).get("name") or "Unassigned"
    history = list(player.get("history") or [])
    for entry in history:
        if entry.get("status") == "Active":
            entry["status"] = "Transferred" if new_team_id else "Left"
    history.insert(0, {"period": f"{datetime.now().year}–Present", "club": club, "status": "Active"})
    db.players.update_one({"id": player["id"]}, {"$set": {"teamId": new_team_id, "isCaptain": False, "history": history}})
    recalculate_team_verification(db, old_team_id)
    recalculate_team_verification(db, new_team_id)


def decide_team_change(
    db: Database[dict[str, Any]], request_id: str, approve: bool, note: str, actor: dict[str, Any],
) -> dict[str, Any]:
    """The board's final decision, sent to the app. Only an approval changes the team."""
    note = note.strip()
    if not approve and not note:
        raise ValueError(TEAM_CHANGE_MESSAGES["note_required"])
    answer = _call(db, "team-change-decision", {
        "players": [], "requestId": request_id, "decision": "approve" if approve else "reject", "note": note,
    })
    if not answer.get("ok"):
        raise ValueError(TEAM_CHANGE_MESSAGES.get(str(answer.get("reason")), "The Sportynix app refused this decision."))
    row = answer.get("request") if isinstance(answer.get("request"), dict) else {}
    moved = None
    if answer.get("reason") != "already_decided":  # Keep who decided first
        db.team_change_log.update_one({"id": str(request_id)}, {"$set": {
            "id": str(request_id), "kind": row.get("kind"), "approved": approve, "note": note,
            "decidedBy": actor.get("fullName") or actor.get("email"),
            "decidedByRole": actor.get("role"),
            "decidedAt": to_iso_z(now_utc()),
        }}, upsert=True)
    if row.get("status") == "approved":
        player = _change_player(db, row)
        team_id = str(row.get("boardTeamId") or "")
        if player and team_id and db.teams.find_one({"id": team_id}, {"_id": 1}):
            if row.get("kind") == "join":
                _move_player(db, player, team_id)
                moved = player["id"]
            elif player.get("teamId") == team_id:  # leave or remove
                _move_player(db, player, None)
                moved = player["id"]
    names = {t["id"]: t.get("name") or "" for t in db.teams.find({}, {"_id": 0, "id": 1, "name": 1})}
    return {"request": _team_change_row(db, row, names), "movedPlayerId": moved}


def set_app_identity(db: Database[dict[str, Any]], player: dict[str, Any]) -> str:
    """Replace the ID the player saved in the app with the board's. Returns the app's reason.

    Players cannot change a saved ID in the app, so this is how a mistyped one is corrected.
    """
    details = lookup_details(player)
    return str(_post(db, "identity", [details]).get(details["boardPlayerId"], {}).get("reason") or "no_account")


# ---------------------------------------------------------------------------
# Changes to a player's phone, email or ID
# ---------------------------------------------------------------------------
_IDENTITY_KEYS = ("nicNormalized", "phoneNormalized", "emailNormalized")
_NIC_KEYS = ("nic", "nicRaw", "nicNormalized", "nicStatus", "hasNic")


def apply_identity_change(
    db: Database[dict[str, Any]], existing: dict[str, Any], updates: dict[str, Any],
) -> dict[str, Any]:
    """Return the updates to save, resetting verification when identity details change.

    A player verified by Board ID who gets a NIC stays verified. The NIC waits in
    nicUpgrade until it matches the same app account and an admin approves it.
    """
    changed = {k for k in _IDENTITY_KEYS if k in updates and (updates[k] or "") != (existing.get(k) or "")}
    if not changed:
        return updates

    if existing.get("appVerified") and existing.get("verifiedIdType") == "board_id" and changed == {"nicNormalized"}:
        kept = {k: v for k, v in updates.items() if k not in _NIC_KEYS}
        kept["nicUpgrade"] = {k: updates[k] for k in _NIC_KEYS if k in updates}
        _close_pending(db, existing["id"], "details_changed")
        return kept

    _close_pending(db, existing["id"], "details_changed")
    return {
        **(existing.get("nicUpgrade") or {}),
        **updates,
        "appVerified": False,
        "verificationStatus": UNVERIFIED,
        "verificationReason": None,
        "mobileUserId": None,
        "verifiedAt": None,
        "verifiedBy": None,
        "verifiedIdType": None,
        "nicUpgrade": None,
    }


# ---------------------------------------------------------------------------
# Admin review
# ---------------------------------------------------------------------------
def _warnings(player: dict[str, Any], request: dict[str, Any]) -> list[str]:
    app_user = request["appUser"]
    found = []
    if request.get("emailStatus") != "match":
        found.append(f"email_{request.get('emailStatus') or 'mismatch'}")

    def words(name: Any) -> set[str]:
        return {w for w in re.split(r"\W+", str(name or "").lower()) if len(w) > 2}

    if not words(player.get("name")) & words(app_user.get("fullName")):
        found.append("name_differs")
    board_dob, app_dob = str(player.get("dob") or "")[:10], app_user.get("dateOfBirth")
    if board_dob and app_dob and board_dob != app_dob:
        found.append("dob_differs")
    return found


def list_requests(db: Database[dict[str, Any]], status: str) -> list[dict[str, Any]]:
    order = ("createdAt", ASCENDING) if status == "Pending" else ("updatedAt", -1)
    requests = list(db.verification_requests.find({"status": status}, {"_id": 0}).sort(*order).limit(500))
    players = {p["id"]: p for p in db.players.find({"id": {"$in": [r["playerId"] for r in requests]}}, {"_id": 0})}
    teams = {t["id"]: t["name"] for t in db.teams.find({}, {"_id": 0, "id": 1, "name": 1})}
    out = []
    for request in requests:
        player = players.get(request["playerId"])
        if not player:
            continue
        nic = (_nic_upgrade(player) or player).get("nic")
        out.append({
            **request,
            "warnings": _warnings(player, request),
            "boardPlayer": {
                "id": player["id"],
                "name": player.get("name"),
                "dob": player.get("dob") or None,
                "idType": "nic" if nic else "board_id",
                "idValue": nic or player["id"],
                "phone": player.get("phone"),
                "email": player.get("email"),
                "teamName": teams.get(player.get("teamId")),
                "photoUrl": player.get("avatarUrl"),
            },
        })
    return out


def _get_pending(db: Database[dict[str, Any]], request_id: str) -> tuple[dict[str, Any], dict[str, Any]]:
    request = db.verification_requests.find_one({"id": request_id}, {"_id": 0})
    if not request:
        raise HTTPException(status_code=404, detail="Verification request not found.")
    player = db.players.find_one({"id": request["playerId"]}, {"_id": 0})
    if request["status"] != "Pending" or not player:
        raise HTTPException(status_code=409, detail="This request has already been handled.")
    return request, player


def _decide(db: Database[dict[str, Any]], request_id: str, status: str, actor: dict[str, Any], note: str = "") -> bool:
    now = to_iso_z(now_utc())
    return db.verification_requests.find_one_and_update(
        {"id": request_id, "status": "Pending"},
        {"$set": {"status": status, "decidedBy": actor.get("fullName"), "decidedById": actor.get("id"),
                  "decidedAt": now, "updatedAt": now, "note": note}},
        return_document=ReturnDocument.AFTER,
    ) is not None


def approve_request(
    db: Database[dict[str, Any]], request_id: str, fingerprint: str, actor: dict[str, Any],
) -> dict[str, Any]:
    request, player = _get_pending(db, request_id)
    try:
        check_players(db, [player["id"]])  # The app account may have changed since the match
    except SyncError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    current = db.verification_requests.find_one({"id": request_id, "status": "Pending"}, {"_id": 0})
    if not current:
        raise HTTPException(status_code=409, detail="This player no longer matches the app account.")
    if current["fingerprint"] != fingerprint:
        raise HTTPException(status_code=409, detail="The player's details have changed. Review them again before approving.")

    player = db.players.find_one({"id": player["id"]}, {"_id": 0}) or player
    details = lookup_details(player)
    updates: dict[str, Any] = {
        "appVerified": True,
        "verificationStatus": VERIFIED,
        "verificationReason": None,
        "mobileUserId": current["mobileUserId"],
        "verifiedIdType": details["idType"],
        "verifiedAt": to_iso_z(now_utc()),
        "verifiedBy": actor.get("fullName"),
        "verificationRequestId": request_id,
        "appAccountMissing": False,
        "nicUpgrade": None,
    }
    if current["kind"] == "nic_change":
        updates.update(_nic_upgrade(player) or {})
    # The filter makes this fail if the player was edited in the last moment
    unchanged = {"id": player["id"], **{k: player.get(k) for k in (*_IDENTITY_KEYS, "nicUpgrade", "appVerified")}}
    try:
        saved = db.players.update_one(unchanged, {"$set": updates})
    except DuplicateKeyError as exc:
        raise HTTPException(
            status_code=409, detail="That app account or NIC already belongs to another verified player.",
        ) from exc
    if not saved.matched_count:
        raise HTTPException(status_code=409, detail="The player was just edited. Review the details again.")
    _decide(db, request_id, "Approved", actor)
    recalculate_team_verification(db, player.get("teamId"))
    queue_app_team(db, player.get("teamId"))
    return db.players.find_one({"id": player["id"]}, {"_id": 0}) or player


def reject_request(db: Database[dict[str, Any]], request_id: str, note: str, actor: dict[str, Any]) -> dict[str, Any]:
    request, player = _get_pending(db, request_id)
    if not note:
        raise HTTPException(status_code=400, detail="Give a reason for rejecting this player.")
    if not _decide(db, request_id, "Rejected", actor, note):
        raise HTTPException(status_code=409, detail="This request has already been handled.")
    if request["kind"] == "nic_change":
        db.players.update_one({"id": player["id"]}, {"$set": {"nicUpgrade": None, "verificationReason": None}})
    else:
        db.players.update_one(
            {"id": player["id"], "appVerified": {"$ne": True}},
            {"$set": {"verificationStatus": REJECTED, "verificationNote": note}},
        )
    return db.players.find_one({"id": player["id"]}, {"_id": 0}) or player


def ensure_indexes(db: Database[dict[str, Any]]) -> None:
    requests = db.verification_requests
    requests.create_index([("id", ASCENDING)], unique=True)
    requests.create_index([("playerId", ASCENDING), ("status", ASCENDING)])
    # One open request per player, and one per app account
    for field in ("playerId", "mobileUserId"):
        requests.create_index(
            [(field, ASCENDING)], name=f"one_pending_per_{field}", unique=True,
            partialFilterExpression={"status": "Pending"},
        )


def require_review_of_old_verifications(db: Database[dict[str, Any]]) -> None:
    """Players verified before approvals existed go back through the queue. Runs once per player."""
    old = list(db.players.find(
        {"appVerified": True, "verificationRequestId": {"$exists": False}}, {"_id": 0, "id": 1, "teamId": 1},
    ))
    if old:
        db.players.update_many(
            {"id": {"$in": [p["id"] for p in old]}},
            {"$set": {"appVerified": False, "verificationStatus": UNVERIFIED, "mobileUserId": None, "verifiedAt": None}},
        )
