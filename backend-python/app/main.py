"""FastAPI application for Sportynix Vavuniya District Cricket Board (MongoDB)."""

from __future__ import annotations

import asyncio
import hmac
import logging
import os
import re
import secrets
from contextlib import asynccontextmanager, suppress
from datetime import datetime
from pathlib import Path
from typing import Any

from fastapi import BackgroundTasks, Body, FastAPI, File, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .auth import (
    ROLE_PRESETS,
    get_session_user,
    hash_password,
    require_permission,
    require_user,
    resolve_permissions,
    sanitize_user,
    verify_password,
)
from . import verification
from .db import MONGODB_DB_NAME, get_db, init_db
from .excel_importer import commit_excel_import, parse_and_clean_excel
from .helpers import (
    create_auto_member_link,
    enrich_link,
    make_short_code,
    next_team_code_and_rank,
    normalize_and_validate_nic,
    normalize_club_name,
    normalize_email,
    normalize_nic_sl,
    normalize_phone_sl,
    now_utc,
    parse_iso_datetime,
    recalculate_team_verification,
    strip_id,
    to_iso_z,
    validate_email_and_phone,
)
from .locations import resolve_vavuniya_coords

ROOT_DIR = Path(__file__).resolve().parent.parent.parent
FRONTEND_DIST = ROOT_DIR / "frontend" / "dist"


logger = logging.getLogger(__name__)


async def _verification_loop(every_minutes: int) -> None:
    while True:
        try:
            await asyncio.to_thread(verification.run_scheduled_check, get_db(), every_minutes)
        except Exception as exc:  # The next round retries
            logger.warning("Scheduled verification check failed: %s", exc)
        await asyncio.sleep(60)


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    every_minutes = int(os.getenv("VERIFICATION_CHECK_MINUTES", "15"))
    task = asyncio.create_task(_verification_loop(every_minutes)) if every_minutes > 0 else None
    yield
    if task:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task


app = FastAPI(title="Sportynix Vavuniya Cricket Board API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(HTTPException)
async def http_exception_handler(_: Request, exc: HTTPException) -> JSONResponse:
    msg = str(exc.detail)
    return JSONResponse(status_code=exc.status_code, content={"error": msg, "detail": msg})


# ---------------------------------------------------------------------------
# Health & Settings
# ---------------------------------------------------------------------------
@app.get("/api/health")
def health_check() -> dict[str, Any]:
    db = get_db()
    db.client.admin.command("ping")
    return {
        "status": "ok",
        "database": {"mode": "mongodb", "name": MONGODB_DB_NAME, "connected": True},
        "counts": {
            "teams": db.teams.count_documents({}),
            "players": db.players.count_documents({}),
            "tournaments": db.tournaments.count_documents({}),
            "links": db.registration_links.count_documents({"type": {"$in": ["team", "member"]}}),
        },
    }


@app.get("/api/settings/config")
def get_settings_config(x_board_token: str | None = Header(default=None)) -> dict[str, Any]:
    db = get_db()
    require_user(db, x_board_token)
    sys_cfg = db.system_settings.find_one({"id": 1}, {"_id": 0}) or {}
    return {
        "database": {"mode": "mongodb", "name": MONGODB_DB_NAME, "connected": True},
        "googleMapsApiKey": sys_cfg.get("googleMapsApiKey", os.getenv("GOOGLE_MAPS_API_KEY", "")),
        "counts": {
            "teams": db.teams.count_documents({}),
            "players": db.players.count_documents({}),
            "tournaments": db.tournaments.count_documents({}),
            "links": db.registration_links.count_documents({"type": {"$in": ["team", "member"]}}),
            "users": db.users.count_documents({}),
        },
    }


@app.put("/api/settings/config")
def update_settings_config(
    payload: dict[str, Any] = Body(...),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    require_permission(db, x_board_token, "manageSettings")
    updates: dict[str, Any] = {}
    if "googleMapsApiKey" in payload:
        updates["googleMapsApiKey"] = str(payload.get("googleMapsApiKey") or "").strip()
    if updates:
        db.system_settings.update_one({"id": 1}, {"$set": updates}, upsert=True)
    return {"saved": True, **get_settings_config(x_board_token)}


# ---------------------------------------------------------------------------
# Auth & Board Users + Role-Based Permissions
# ---------------------------------------------------------------------------
@app.get("/api/auth/roles")
def list_role_presets() -> dict[str, dict[str, bool]]:
    return ROLE_PRESETS


@app.post("/api/auth/login")
def login_board_user(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    db = get_db()
    email = normalize_email(str(payload.get("email") or ""))
    password = str(payload.get("password") or "")
    if not email or not password:
        raise HTTPException(status_code=400, detail="Email and password are required.")

    user = db.users.find_one({"email": email}, {"_id": 0})
    if not user or not verify_password(password, str(user.get("passwordHash") or "")):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    if user.get("status") != "Active":
        raise HTTPException(status_code=403, detail="This user account is suspended. Contact the Board President.")

    token = secrets.token_urlsafe(32)
    db.user_sessions.insert_one({
        "token": token,
        "userId": user["id"],
        "createdAt": to_iso_z(now_utc()),
    })
    return {"token": token, "user": sanitize_user(user)}


@app.get("/api/auth/me")
def get_current_board_user(x_board_token: str | None = Header(default=None)) -> dict[str, Any]:
    db = get_db()
    user = get_session_user(db, x_board_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not signed in.")
    return {"user": user}


@app.post("/api/auth/logout")
def logout_board_user(x_board_token: str | None = Header(default=None)) -> dict[str, Any]:
    db = get_db()
    if x_board_token:
        db.user_sessions.delete_many({"token": x_board_token})
    return {"ok": True}


@app.get("/api/users")
def list_board_users(x_board_token: str | None = Header(default=None)) -> list[dict[str, Any]]:
    db = get_db()
    if not get_session_user(db, x_board_token):
        raise HTTPException(status_code=401, detail="Please sign in to view board users.")
    return [sanitize_user(u) or {} for u in db.users.find({}, {"_id": 0}).sort("createdAt", 1)]


@app.post("/api/users", status_code=201)
def create_board_user(
    payload: dict[str, Any] = Body(...),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    require_permission(db, x_board_token, "manageUsers")
    full_name = str(payload.get("fullName") or "").strip()
    email = normalize_email(str(payload.get("email") or ""))
    password = str(payload.get("password") or "Sportynix@2026")
    role = str(payload.get("role") or "Tester").strip()
    if not full_name or not email:
        raise HTTPException(status_code=400, detail="Full name and email are required.")
    if db.users.find_one({"email": email}):
        raise HTTPException(status_code=409, detail=f"User with email {email} already exists.")

    perms = resolve_permissions(role, payload.get("permissions"))
    user_doc = {
        "id": f"usr-{secrets.token_hex(4)}",
        "fullName": full_name,
        "email": email,
        "phone": str(payload.get("phone") or ""),
        "role": role,
        "teamId": payload.get("teamId") or None,
        "area": str(payload.get("area") or "Vavuniya Town"),
        "status": "Active",
        "permissions": perms,
        "passwordHash": hash_password(password),
        "source": "board",
        "createdAt": to_iso_z(now_utc()),
    }
    db.users.insert_one(user_doc)
    return sanitize_user(user_doc) or {}


@app.patch("/api/users/{user_id}")
def update_board_user(
    user_id: str,
    payload: dict[str, Any] = Body(...),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    actor = require_permission(db, x_board_token, "manageUsers")
    existing = db.users.find_one({"id": user_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="User not found.")

    updates: dict[str, Any] = {}
    for f in ("fullName", "phone", "area", "teamId", "status", "role"):
        if f in payload and payload[f] is not None:
            updates[f] = payload[f]

    next_role = str(updates.get("role", existing.get("role", "Tester")))
    if "permissions" in payload and isinstance(payload["permissions"], dict):
        updates["permissions"] = resolve_permissions(next_role, payload["permissions"])
    elif "role" in updates and "permissions" not in payload:
        updates["permissions"] = resolve_permissions(next_role)

    if payload.get("password"):
        updates["passwordHash"] = hash_password(str(payload["password"]))

    if user_id == actor["id"] and updates.get("status") == "Suspended":
        raise HTTPException(status_code=400, detail="You cannot suspend your own active President account.")

    if updates:
        db.users.update_one({"id": user_id}, {"$set": updates})
        if updates.get("status") == "Suspended":
            db.user_sessions.delete_many({"userId": user_id})

    return sanitize_user(db.users.find_one({"id": user_id}, {"_id": 0})) or {}


@app.delete("/api/users/{user_id}")
def delete_board_user(
    user_id: str,
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    actor = require_permission(db, x_board_token, "manageUsers")
    if user_id == actor["id"]:
        raise HTTPException(status_code=400, detail="You cannot delete your own active account.")
    res = db.users.delete_one({"id": user_id})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="User not found.")
    db.user_sessions.delete_many({"userId": user_id})
    return {"deleted": True}


# ---------------------------------------------------------------------------
# Teams
# ---------------------------------------------------------------------------
@app.get("/api/teams")
def list_teams(x_board_token: str | None = Header(default=None)) -> list[dict[str, Any]]:
    db = get_db()
    require_user(db, x_board_token)
    verification.sync_team_media_if_due(db)
    return list(db.teams.find({}, {"_id": 0}).sort("rank", 1))


@app.get("/api/teams/{team_id}")
def get_team(team_id: str, x_board_token: str | None = Header(default=None)) -> dict[str, Any]:
    db = get_db()
    require_user(db, x_board_token)
    team = db.teams.find_one({"id": team_id}, {"_id": 0})
    if not team:
        raise HTTPException(status_code=404, detail="Team not found.")
    return team


@app.post("/api/teams", status_code=201)
def create_team(
    payload: dict[str, Any] = Body(...),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    require_permission(db, x_board_token, "editTeams")
    name = str(payload.get("name") or "").strip()
    area = str(payload.get("area") or "Vavuniya Town").strip()
    ground = str(payload.get("ground") or f"{area} Ground").strip()
    captain = str(payload.get("captain") or "").strip()
    phone = str(payload.get("phone") or "").strip()
    if not name or not captain or not phone:
        raise HTTPException(status_code=400, detail="Club name, captain, and phone are required.")

    code, rank, default_accent = next_team_code_and_rank(db)
    coords = resolve_vavuniya_coords(
        area,
        ground,
        payload.get("lat"),
        payload.get("lng"),
        payload.get("mapX"),
        payload.get("mapY"),
    )
    team_id = f"team-{secrets.token_hex(4)}"
    canon_name, norm_name = normalize_club_name(name)
    team_doc: dict[str, Any] = {
        "id": team_id,
        "name": canon_name,
        "normalizedName": norm_name,
        "aliases": [],
        "code": str(payload.get("code") or code),
        "shortCode": str(payload.get("shortCode") or make_short_code(canon_name)),
        "accent": str(payload.get("accent") or default_accent),
        "district": "Vavuniya",
        "area": area,
        "ground": ground,
        "lat": coords["lat"],
        "lng": coords["lng"],
        "mapX": coords["mapX"],
        "mapY": coords["mapY"],
        "winRate": int(payload.get("winRate") or 75),
        "tournamentsCount": int(payload.get("tournamentsCount") or 1),
        "captain": captain,
        "captainRole": str(payload.get("captainRole") or "Captain • All-Rounder"),
        "manager": str(payload.get("manager") or ""),
        "phone": phone,
        "status": str(payload.get("status") or "Active"),
        "rank": int(payload.get("rank") or rank),
        "regDate": str(payload.get("regDate") or datetime.now().strftime("%Y-%m-%d")),
        "logoUrl": str(payload.get("logoUrl") or ""),
        "coverUrl": str(payload.get("coverUrl") or f"/grounds/ground-{(rank % 3) + 1}.svg"),
        "appVerified": False,
        "verificationStatus": "Unverified",
        "verifiedPlayersCount": 0,
        "mobileTeamId": None,
        "teamSportRating": 0.0,
        "source": str(payload.get("source") or "board"),
        "externalId": payload.get("externalId"),
        "createdAt": to_iso_z(now_utc()),
    }
    db.teams.insert_one(team_doc)
    member_link = create_auto_member_link(db, team_id, name)
    res = strip_id(team_doc) or {}
    res["memberInviteLink"] = member_link
    return res


@app.patch("/api/teams/{team_id}")
def update_team(
    team_id: str,
    payload: dict[str, Any] = Body(...),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    require_permission(db, x_board_token, "editTeams")
    existing = db.teams.find_one({"id": team_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Team not found.")

    allowed = {
        "name", "area", "ground", "captain", "captainRole", "manager",
        "phone", "status", "rank", "accent", "winRate", "tournamentsCount",
        "lat", "lng", "mapX", "mapY", "logoUrl", "coverUrl",
    }
    updates = {k: v for k, v in payload.items() if k in allowed and v is not None}
    # A picture the board chooses stays, whatever the club sets in the app
    if updates.get("logoUrl"):
        updates["logoFromApp"] = False
    if updates.get("coverUrl"):
        updates["coverFromApp"] = False
    if ("area" in updates or "ground" in updates) and "lat" not in updates and "lng" not in updates:
        coords = resolve_vavuniya_coords(
            str(updates.get("area", existing.get("area", ""))),
            str(updates.get("ground", existing.get("ground", ""))),
        )
        updates["lat"] = coords["lat"]
        updates["lng"] = coords["lng"]

    if updates:
        db.teams.update_one({"id": team_id}, {"$set": updates})

    if payload.get("cascadePlayers") and "status" in updates:
        next_status = str(updates["status"])
        if next_status == "Suspended":
            db.players.update_many({"teamId": team_id}, {"$set": {"status": "Suspended"}})
        elif next_status == "On Hold":
            db.players.update_many(
                {"teamId": team_id, "status": "Active - Playing"},
                {"$set": {"status": "On Hold"}},
            )
        elif next_status == "Active":
            db.players.update_many(
                {"teamId": team_id, "status": {"$in": ["Suspended", "On Hold"]}},
                {"$set": {"status": "Active - Playing"}},
            )

    return db.teams.find_one({"id": team_id}, {"_id": 0}) or existing


@app.post("/api/teams/{team_id}/bulk-players", status_code=201)
def bulk_import_team_players(
    team_id: str,
    background_tasks: BackgroundTasks,
    payload: dict[str, Any] = Body(...),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    """Bulk import Excel/CSV roster rows (No, Name, NIC, optional Role/Phone/Email) into a club."""
    db = get_db()
    require_permission(db, x_board_token, "editPlayers")
    team = db.teams.find_one({"id": team_id}, {"_id": 0})
    if not team:
        raise HTTPException(status_code=404, detail="Team not found.")

    rows = payload.get("players") or []
    if not isinstance(rows, list) or len(rows) == 0:
        raise HTTPException(status_code=400, detail="Provide at least one player row to import.")

    created: list[dict[str, Any]] = []
    skipped: list[dict[str, Any]] = []
    team_area = str(team.get("area") or "Vavuniya Town")

    for idx, row in enumerate(rows, 1):
        if not isinstance(row, dict):
            continue
        name = str(row.get("name") or "").strip()
        raw_nic = str(row.get("nic") or "").strip()
        if not name:
            skipped.append({"row": idx, "name": name, "reason": "Missing name"})
            continue
        try:
            nic, nic12, nic_status = _read_player_id(db, row, name)
        except HTTPException as exc:
            skipped.append({"row": idx, "name": name, "nic": raw_nic, "reason": str(exc.detail)})
            continue

        raw_email = str(row.get("email") or "").strip()
        raw_phone = str(row.get("phone") or "").strip()
        player_id = _next_vav_player_id(db)
        is_captain = bool(row.get("isCaptain", False))
        if is_captain and team_id:
            db.players.update_many({"teamId": team_id}, {"$set": {"isCaptain": False}})
            db.teams.update_one({"id": team_id}, {"$set": {"captain": name, "captainPlayerId": player_id}})
        jersey_val = row.get("jersey")
        jersey = int(jersey_val) if str(jersey_val or "").isdigit() else idx
        player_doc: dict[str, Any] = {
            "id": player_id,
            "teamId": team_id,
            "name": name,
            "role": str(row.get("role") or "All-Rounder"),
            "status": "Active - Playing",
            "jersey": jersey,
            "area": str(row.get("area") or team_area),
            "hasNic": bool(nic12),
            "nic": nic,
            "nicNormalized": nic12,
            "nicStatus": nic_status,
            "avatarUrl": str(row.get("avatarUrl") or _default_player_avatar(player_id)),
            "phone": raw_phone,
            "phoneNormalized": normalize_phone_sl(raw_phone),
            "email": raw_email,
            "emailNormalized": normalize_email(raw_email),
            "dob": str(row.get("dob") or ""),
            "address": str(row.get("address") or team_area),
            "emergencyContact": "",
            "batting": "Right-hand bat",
            "bowling": "Right-arm medium",
            "matches": 0,
            "runs": 0,
            "wickets": 0,
            "sr": 0.0,
            "sportRate": 0.0,
            "appVerified": False,
            "verificationStatus": "Unverified",
            "mobileUserId": None,
            "verifiedAt": None,
            "isCaptain": is_captain,
            "dataQualityFlags": [],
            "history": [{"period": f"{datetime.now().year}–Present", "club": team["name"], "status": "Active"}],
            "source": "bulk-import",
            "externalId": None,
            "createdAt": to_iso_z(now_utc()),
        }
        db.players.insert_one(player_doc)
        created.append(strip_id(player_doc) or {})

    recalculate_team_verification(db, team_id)
    if created:
        background_tasks.add_task(verification.check_quietly, db, [p["id"] for p in created])
    return {
        "inserted": len(created),
        "skippedCount": len(skipped),
        "skipped": skipped,
        "players": created,
    }


# ---------------------------------------------------------------------------
# Excel (.xlsx) Multi-Club Bulk Import & Review Queue
# ---------------------------------------------------------------------------
@app.post("/api/imports/excel/preview")
async def preview_excel_import(
    file: UploadFile = File(...),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    """Upload an .xlsx workbook and preview cleaned clubs, players, auto-fixes, and review flags."""
    db = get_db()
    require_permission(db, x_board_token, "editTeams")
    fname = file.filename or "upload.xlsx"
    if not fname.lower().endswith(".xlsx"):
        raise HTTPException(status_code=400, detail="Please upload a valid .xlsx Excel file.")
    content = await file.read()
    try:
        parsed = parse_and_clean_excel(content, file_name=fname)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not parse Excel file: {exc}") from exc

    return {
        "fileName": parsed["fileName"],
        "totalRows": parsed["totalRows"],
        "teamsCount": parsed["teamsCount"],
        "cleanPlayersCount": parsed["cleanPlayersCount"],
        "duplicatesArchivedCount": parsed["duplicatesArchivedCount"],
        "openIssuesCount": parsed["openIssuesCount"],
        "autoFixes": parsed["autoFixes"],
        "issueBreakdown": parsed["issueBreakdown"],
        "teamsPreview": parsed["teams"][:25],
        "issuesPreview": [i for i in parsed["issues"] if i["status"] == "open"][:40],
    }


@app.post("/api/imports/excel/commit", status_code=201)
async def commit_excel_import_endpoint(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    """Clean, deduplicate, and upsert all teams & players from an .xlsx file into MongoDB."""
    db = get_db()
    user = require_permission(db, x_board_token, "editTeams")
    fname = file.filename or "upload.xlsx"
    if not fname.lower().endswith(".xlsx"):
        raise HTTPException(status_code=400, detail="Please upload a valid .xlsx Excel file.")
    content = await file.read()
    try:
        parsed = parse_and_clean_excel(content, file_name=fname)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not parse Excel file: {exc}") from exc

    batch = commit_excel_import(db, parsed, uploaded_by=str(user.get("fullName") or user.get("email") or "Board Admin"))
    background_tasks.add_task(verification.check_quietly, db)
    return batch


@app.get("/api/imports/batches")
def list_import_batches(x_board_token: str | None = Header(default=None)) -> list[dict[str, Any]]:
    db = get_db()
    require_permission(db, x_board_token, "editPlayers")
    return list(db.import_batches.find({}, {"_id": 0}).sort("createdAt", -1).limit(20))


@app.get("/api/imports/issues")
def list_import_issues(
    status: str | None = Query(default="open"),
    issueType: str | None = Query(default=None),
    teamId: str | None = Query(default=None),
    limit: int = Query(default=200, le=1000),
    x_board_token: str | None = Header(default=None),
) -> list[dict[str, Any]]:
    db = get_db()
    require_user(db, x_board_token)
    query: dict[str, Any] = {}
    if status and status != "all":
        query["status"] = status
    if issueType and issueType != "all":
        query["issueType"] = issueType
    if teamId:
        query["teamId"] = teamId
    return list(db.import_review_queue.find(query, {"_id": 0}).sort("excelRow", 1).limit(limit))


@app.patch("/api/imports/issues/{issue_id}")
def update_import_issue(
    issue_id: str,
    payload: dict[str, Any] = Body(...),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    require_permission(db, x_board_token, "editPlayers")
    existing = db.import_review_queue.find_one({"id": issue_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Import review issue not found.")
    next_status = str(payload.get("status") or "resolved")
    if next_status not in ("open", "resolved", "ignored"):
        raise HTTPException(status_code=400, detail="Invalid issue status.")
    db.import_review_queue.update_one({"id": issue_id}, {"$set": {"status": next_status}})
    if next_status in ("resolved", "ignored") and existing.get("playerId") and existing.get("issueType"):
        db.players.update_one(
            {"id": existing["playerId"]},
            {"$pull": {"dataQualityFlags": existing["issueType"]}},
        )
        if existing.get("teamId"):
            recalculate_team_verification(db, existing["teamId"])
    return db.import_review_queue.find_one({"id": issue_id}, {"_id": 0}) or existing


# ---------------------------------------------------------------------------
# Players
# ---------------------------------------------------------------------------
@app.get("/api/players")
def list_players(
    teamId: str | None = Query(default=None),
    status: str | None = Query(default=None),
    search: str | None = Query(default=None),
    x_board_token: str | None = Header(default=None),
) -> list[dict[str, Any]]:
    db = get_db()
    require_user(db, x_board_token)
    query: dict[str, Any] = {}
    if teamId:
        query["teamId"] = teamId
    if status and status != "All":
        query["status"] = status
    if search and search.strip():
        rx = re.compile(re.escape(search.strip()), re.IGNORECASE)
        query["$or"] = [
            {"name": rx},
            {"id": rx},
            {"nic": rx},
            {"area": rx},
            {"role": rx},
        ]
    return list(db.players.find(query, {"_id": 0}).sort("id", 1))


def _next_vav_player_id(db: Any) -> str:
    while True:
        pid = f"VAV-{secrets.randbelow(9000) + 1000}"
        # A deleted player may still use their old Board ID in the app: never hand it out again
        if not db.players.find_one({"id": pid}) and not db.deleted_players.find_one({"id": pid}):
            return pid


def _default_player_avatar(player_id: str) -> str:
    digits = "".join(ch for ch in player_id if ch.isdigit())
    num = int(digits[-2:]) if digits else secrets.randbelow(8)
    return f"/avatars/player-{(num % 8) + 1}.svg"


def _read_player_id(
    db: Any, payload: dict[str, Any], name: str, public: bool = False,
) -> tuple[str, str | None, str]:
    """Return (nic, nicNormalized, nicStatus). A player without a NIC must say so with noNic."""
    raw_nic = str(payload.get("nic") or "").strip()
    if payload.get("noNic") and not raw_nic:
        phone = normalize_phone_sl(str(payload.get("phone") or ""))
        dup = db.players.find_one(
            {"phoneNormalized": phone, "name": re.compile(f"^{re.escape(name)}$", re.IGNORECASE)}, {"_id": 0},
        ) if phone else None
        nic, nic12, status = "", None, "missing"
    else:
        nic = normalize_and_validate_nic(raw_nic)
        _disp, nic12, status = normalize_nic_sl(nic)
        dup = db.players.find_one({"$or": [{"nic": nic}, {"nicNormalized": nic12}]}, {"_id": 0})
    if dup:
        # The public form must not reveal who a NIC belongs to
        owner = "" if public else f" ({dup['name']}, {dup['id']})"
        raise HTTPException(status_code=409, detail=f"This player is already registered with the board{owner}.")
    return nic, nic12, status


@app.post("/api/players", status_code=201)
def create_player(
    background_tasks: BackgroundTasks,
    payload: dict[str, Any] = Body(...),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    require_permission(db, x_board_token, "editPlayers")
    name = str(payload.get("name") or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Player full name is required.")

    nic, nic12, nic_status = _read_player_id(db, payload, name)

    raw_email = str(payload.get("email") or "").strip()
    raw_phone = str(payload.get("phone") or "").strip()
    email_norm, phone_norm = validate_email_and_phone(raw_email, raw_phone, require_both=True)

    team_id = payload.get("teamId") or None
    club_name = "Unassigned"
    if team_id:
        team = db.teams.find_one({"id": team_id}, {"_id": 0})
        if not team:
            raise HTTPException(status_code=404, detail="Selected team does not exist.")
        club_name = team["name"]

    player_id = _next_vav_player_id(db)
    is_captain = bool(payload.get("isCaptain", False))
    if is_captain and team_id:
        db.players.update_many({"teamId": team_id}, {"$set": {"isCaptain": False}})
        db.teams.update_one({"id": team_id}, {"$set": {"captain": name}})

    player_doc: dict[str, Any] = {
        "id": player_id,
        "teamId": team_id,
        "name": name,
        "role": str(payload.get("role") or "Batsman"),
        "status": str(payload.get("status") or "Active - Playing"),
        "jersey": int(payload.get("jersey") or 18),
        "area": str(payload.get("area") or "Vavuniya Town"),
        "hasNic": bool(nic12),
        "nic": nic,
        "nicNormalized": nic12,
        "nicStatus": nic_status,
        "avatarUrl": str(payload.get("avatarUrl") or _default_player_avatar(player_id)),
        "phone": raw_phone,
        "phoneNormalized": phone_norm,
        "email": raw_email,
        "emailNormalized": email_norm,
        "dob": str(payload.get("dob") or ""),
        "address": str(payload.get("address") or payload.get("area") or ""),
        "emergencyContact": str(payload.get("emergencyContact") or ""),
        "batting": str(payload.get("batting") or "Right-hand bat"),
        "bowling": str(payload.get("bowling") or "Right-arm medium"),
        "matches": int(payload.get("matches") or 0),
        "runs": int(payload.get("runs") or 0),
        "wickets": int(payload.get("wickets") or 0),
        "sr": float(payload.get("sr") or 0.0),
        "sportRate": 0.0,
        "appVerified": False,
        "verificationStatus": "Unverified",
        "mobileUserId": None,
        "verifiedAt": None,
        "isCaptain": is_captain,
        "history": payload.get("history")
        or [{"period": f"{datetime.now().year}–Present", "club": club_name, "status": "Active"}],
        "source": str(payload.get("source") or "board"),
        "externalId": payload.get("externalId"),
        "createdAt": to_iso_z(now_utc()),
    }
    db.players.insert_one(player_doc)
    recalculate_team_verification(db, team_id)
    res = strip_id(player_doc) or {}
    background_tasks.add_task(verification.check_quietly, db, [player_id])
    return res


@app.post("/api/players/{player_id}/verify-mobile")
def check_player_in_app(
    player_id: str,
    setAppId: bool = False,
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    """Look one player up in the Sportynix app. A match goes to the approval queue.

    setAppId first replaces the ID the player saved in the app with the board's.
    """
    db = get_db()
    require_permission(db, x_board_token, "editPlayers")
    found = db.players.find_one({"id": player_id}, {"_id": 0})
    if not found:
        raise HTTPException(status_code=404, detail="Player not found.")
    try:
        if setAppId:
            verification.set_app_identity(db, found)
        verification.check_players(db, [player_id], recheck_rejected=True)
    except verification.SyncError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    player = db.players.find_one({"id": player_id}, {"_id": 0}) or {}
    reason = player.get("verificationReason")
    return {
        "matched": reason == "matched",
        "player": player,
        "message": verification.REASON_MESSAGES.get(reason, "This player is already verified."),
    }


# ---------------------------------------------------------------------------
# Verification approval queue
# ---------------------------------------------------------------------------
@app.get("/api/verifications")
def list_verifications(
    status: str = Query(default="Pending", pattern="^(Pending|Approved|Rejected)$"),
    x_board_token: str | None = Header(default=None),
) -> list[dict[str, Any]]:
    db = get_db()
    require_permission(db, x_board_token, "verifyPlayers")
    return verification.list_requests(db, status)


@app.post("/api/verifications/check")
def check_all_verifications(x_board_token: str | None = Header(default=None)) -> dict[str, Any]:
    db = get_db()
    require_permission(db, x_board_token, "verifyPlayers")
    try:
        return verification.check_players(db)
    except verification.SyncError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/api/verifications/{request_id}/approve")
def approve_verification(
    request_id: str,
    background_tasks: BackgroundTasks,
    payload: dict[str, Any] = Body(...),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    actor = require_permission(db, x_board_token, "verifyPlayers")
    player = verification.approve_request(db, request_id, str(payload.get("fingerprint") or ""), actor)
    background_tasks.add_task(verification.sync_app_quietly, db, [player["id"]])
    background_tasks.add_task(_refresh_stats_quietly, db, [player["id"]])
    return player


@app.post("/api/verifications/{request_id}/reject")
def reject_verification(
    request_id: str,
    payload: dict[str, Any] = Body(...),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    actor = require_permission(db, x_board_token, "verifyPlayers")
    return verification.reject_request(db, request_id, str(payload.get("reason") or "").strip()[:500], actor)


def _refresh_stats_quietly(db: Any, player_ids: list[str]) -> None:
    try:
        verification.refresh_stats(db, player_ids)
    except verification.SyncError as exc:
        logger.warning("Stats refresh failed: %s", exc)


@app.patch("/api/players/{player_id}")
def update_player(
    player_id: str,
    background_tasks: BackgroundTasks,
    payload: dict[str, Any] = Body(...),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    require_permission(db, x_board_token, "editPlayers")
    existing = db.players.find_one({"id": player_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Player not found.")

    old_team_id = existing.get("teamId")
    updates: dict[str, Any] = {}
    for field in ("status", "role", "jersey", "area", "phone", "whatsapp", "email", "dob", "address", "emergencyContact", "batting", "bowling", "avatarUrl"):
        if field in payload and payload[field] is not None:
            updates[field] = payload[field]

    if "nic" in payload and payload["nic"] is not None:
        disp_nic, nic12, nic_status = normalize_nic_sl(str(payload["nic"]))
        if nic12:
            dup = db.players.find_one({"nicNormalized": nic12, "id": {"$ne": player_id}}, {"_id": 0})
            if dup:
                raise HTTPException(status_code=409, detail=f"NIC {disp_nic} is already assigned to {dup['name']}.")
        updates["nic"] = disp_nic
        updates["nicNormalized"] = nic12
        updates["nicStatus"] = nic_status
        updates["hasNic"] = bool(disp_nic)

    if "email" in updates:
        updates["emailNormalized"] = normalize_email(str(updates["email"]))
    if "phone" in updates:
        updates["phoneNormalized"] = normalize_phone_sl(str(updates["phone"]))
    if "name" in payload and str(payload["name"] or "").strip():
        updates["name"] = str(payload["name"]).strip()
    updates = verification.apply_identity_change(db, existing, updates)

    if "teamId" in payload and payload["teamId"] != old_team_id:
        new_team_id = payload["teamId"]
        new_club = "Unassigned"
        if new_team_id:
            target = db.teams.find_one({"id": new_team_id}, {"_id": 0})
            if not target:
                raise HTTPException(status_code=404, detail="Target transfer team not found.")
            new_club = target["name"]

        history = list(existing.get("history") or [])
        for entry in history:
            if entry.get("status") == "Active":
                entry["status"] = "Transferred"
        history.insert(0, {"period": f"{datetime.now().year}–Present", "club": new_club, "status": "Active"})
        updates["teamId"] = new_team_id
        updates["isCaptain"] = False
        updates["history"] = history

    if "isCaptain" in payload and payload["isCaptain"] is not None:
        is_capt = bool(payload["isCaptain"])
        updates["isCaptain"] = is_capt
        target_tid = updates.get("teamId", old_team_id)
        if is_capt and target_tid:
            db.players.update_many(
                {"teamId": target_tid, "id": {"$ne": player_id}},
                {"$set": {"isCaptain": False}},
            )
            db.teams.update_one({"id": target_tid}, {"$set": {"captain": existing["name"]}})

    if updates:
        db.players.update_one({"id": player_id}, {"$set": updates})
        recalculate_team_verification(db, old_team_id)
        recalculate_team_verification(db, updates.get("teamId", old_team_id))
        if existing.get("appVerified"):
            if {"teamId", "isCaptain"} & updates.keys():
                # A verified captain or a transferred player changes who is in the club's app team
                verification.queue_app_team(db, updates.get("teamId", old_team_id))
            background_tasks.add_task(verification.sync_app_quietly, db, [player_id])  # Their ID card changed too
        if {"phoneNormalized", "emailNormalized", "nicNormalized", "nicUpgrade"} & updates.keys():
            background_tasks.add_task(verification.check_quietly, db, [player_id])
    return db.players.find_one({"id": player_id}, {"_id": 0}) or existing


@app.delete("/api/players/{player_id}")
def delete_player(player_id: str, x_board_token: str | None = Header(default=None)) -> dict[str, Any]:
    """Delete a player who is not verified yet. The record is kept in deleted_players."""
    db = get_db()
    actor = require_permission(db, x_board_token, "editPlayers")
    not_verified = {"id": player_id, "appVerified": {"$ne": True}}
    player = db.players.find_one(not_verified, {"_id": 0})
    if not player:
        if db.players.find_one({"id": player_id}):
            raise HTTPException(status_code=409, detail="A verified player cannot be deleted. Set them to Inactive instead.")
        raise HTTPException(status_code=404, detail="Player not found.")
    db.deleted_players.insert_one(
        {**player, "deletedAt": to_iso_z(now_utc()), "deletedBy": actor.get("fullName"), "deletedById": actor.get("id")}
    )
    if not db.players.delete_one(not_verified).deleted_count:
        db.deleted_players.delete_one({"id": player_id})
        raise HTTPException(status_code=409, detail="This player was just changed. Reload and try again.")
    db.verification_requests.delete_many({"playerId": player_id})
    db.teams.update_many({"captainPlayerId": player_id}, {"$set": {"captainPlayerId": None}})
    recalculate_team_verification(db, player.get("teamId"))
    return {"ok": True}


# ---------------------------------------------------------------------------
# Tournaments
# ---------------------------------------------------------------------------
@app.get("/api/tournaments")
def list_tournaments(x_board_token: str | None = Header(default=None)) -> list[dict[str, Any]]:
    db = get_db()
    require_user(db, x_board_token)
    return list(db.tournaments.find({}, {"_id": 0}).sort("createdAt", -1))


@app.post("/api/tournaments", status_code=201)
def create_tournament(
    payload: dict[str, Any] = Body(...),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    require_permission(db, x_board_token, "editTournaments")
    name = str(payload.get("name") or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Tournament name is required.")

    organizer_id = payload.get("organizerTeamId") or None
    organizer_name = str(payload.get("organizerName") or "Vavuniya Cricket Board")
    if organizer_id:
        t = db.teams.find_one({"id": organizer_id}, {"_id": 0})
        if t:
            organizer_name = t["name"]

    count = db.tournaments.count_documents({}) + 1
    doc: dict[str, Any] = {
        "id": f"trn-{secrets.token_hex(3)}",
        "code": str(payload.get("code") or f"#SPX-T{26 + count}"),
        "name": name,
        "organizerTeamId": organizer_id,
        "organizerName": organizer_name,
        "venue": str(payload.get("venue") or "Urban Council Ground"),
        "status": str(payload.get("status") or "Ongoing"),
        "progress": int(payload.get("progress") or 0),
        "stage": str(payload.get("stage") or "Opening Round"),
        "format": str(payload.get("format") or "10 Overs • Softball"),
        "dates": str(payload.get("dates") or "TBD"),
        "teamsCount": int(payload.get("teamsCount") or 12),
        "participatingIds": list(payload.get("participatingIds") or []),
        "champion": payload.get("champion"),
        "prizePool": str(payload.get("prizePool") or "LKR 150,000"),
        "entryFee": str(payload.get("entryFee") or "LKR 5,000"),
        "source": str(payload.get("source") or "board"),
        "externalId": payload.get("externalId"),
        "createdAt": to_iso_z(now_utc()),
    }
    db.tournaments.insert_one(doc)
    return strip_id(doc) or {}


@app.post("/api/tournaments/sync")
def sync_tournaments(x_board_token: str | None = Header(default=None)) -> list[dict[str, Any]]:
    """Read the clubs' tournaments from the Sportynix app again, then list everything."""
    db = get_db()
    require_user(db, x_board_token)
    try:
        verification.sync_tournaments(db)
    except verification.SyncError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return list(db.tournaments.find({}, {"_id": 0}).sort("createdAt", -1))


def _decide_tournament(tournament_id: str, approve: bool, payload: dict[str, Any], token: str | None) -> dict[str, Any]:
    db = get_db()
    actor = require_permission(db, token, "editTournaments")
    try:
        return verification.decide_tournament(db, tournament_id, approve, str(payload.get("note") or ""), actor)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except verification.SyncError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/api/tournaments/{tournament_id}/approve")
def approve_tournament(
    tournament_id: str,
    payload: dict[str, Any] = Body(default={}),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    """Approve a club's tournament: it goes live in the app and the board's players are told."""
    return _decide_tournament(tournament_id, True, payload, x_board_token)


@app.post("/api/tournaments/{tournament_id}/reject")
def reject_tournament(
    tournament_id: str,
    payload: dict[str, Any] = Body(default={}),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    """Reject a club's tournament. The reason is sent to the captain."""
    return _decide_tournament(tournament_id, False, payload, x_board_token)


@app.get("/api/tournaments/{tournament_id}/details")
def tournament_details(tournament_id: str, x_board_token: str | None = Header(default=None)) -> dict[str, Any]:
    """Host, teams and squads, fixtures with scores, the draw and the player ranking."""
    db = get_db()
    require_user(db, x_board_token)
    try:
        return verification.tournament_details(db, tournament_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except verification.SyncError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.patch("/api/tournaments/{tournament_id}")
def update_tournament(
    tournament_id: str,
    payload: dict[str, Any] = Body(...),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    require_permission(db, x_board_token, "editTournaments")
    existing = db.tournaments.find_one({"id": tournament_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Tournament not found.")
    # The board records prizes itself; everything else of an app tournament follows the app
    prize_fields = {"prizePool", "entryFee", "prizeNotes"}
    if existing.get("source") == "app" and not set(payload) <= prize_fields:
        raise HTTPException(status_code=400, detail="This tournament is run in the Sportynix app and follows it.")

    allowed = {"status", "progress", "stage", "champion", "participatingIds", "venue", "dates"} | prize_fields
    updates = {k: (str(v or "").strip()[:2000] if k in prize_fields else v) for k, v in payload.items() if k in allowed}
    if updates:
        db.tournaments.update_one({"id": tournament_id}, {"$set": updates})
    return db.tournaments.find_one({"id": tournament_id}, {"_id": 0}) or existing


# ---------------------------------------------------------------------------
# Registration Requests
# ---------------------------------------------------------------------------
@app.get("/api/requests")
def list_requests(x_board_token: str | None = Header(default=None)) -> list[dict[str, Any]]:
    db = get_db()
    require_user(db, x_board_token)
    return list(db.team_requests.find({"status": "Pending"}, {"_id": 0}).sort("createdAt", -1))


@app.post("/api/requests/{req_id}/approve")
def approve_request(
    req_id: str,
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    require_permission(db, x_board_token, "editTeams")
    req = db.team_requests.find_one({"id": req_id}, {"_id": 0})
    if not req:
        raise HTTPException(status_code=404, detail="Team request not found.")

    team_name = req["teamName"]
    existing_team = db.teams.find_one({"name": team_name}, {"_id": 0})
    if existing_team:
        team_id = existing_team["id"]
        db.teams.update_one({"id": team_id}, {"$set": {"status": "Active"}})
    else:
        code, rank, accent = next_team_code_and_rank(db)
        coords = resolve_vavuniya_coords(
            req.get("area", ""),
            req.get("ground", ""),
            map_x=req.get("mapX"),
            map_y=req.get("mapY"),
        )
        team_id = f"team-{secrets.token_hex(4)}"
        db.teams.insert_one({
            "id": team_id,
            "name": team_name,
            "code": code,
            "shortCode": make_short_code(team_name),
            "accent": accent,
            "area": req.get("area") or "Vavuniya Town",
            "ground": req.get("ground") or "Vavuniya Public Ground",
            "lat": coords["lat"],
            "lng": coords["lng"],
            "mapX": coords["mapX"],
            "mapY": coords["mapY"],
            "winRate": 75,
            "tournamentsCount": 1,
            "captain": req.get("captain") or "Club Captain",
            "captainRole": "Captain • All-Rounder",
            "manager": req.get("captain") or "",
            "phone": req.get("phone") or "",
            "status": "Active",
            "rank": rank,
            "regDate": datetime.now().strftime("%Y-%m-%d"),
            "source": "board",
            "externalId": None,
            "createdAt": to_iso_z(now_utc()),
        })

    existing_link = db.registration_links.find_one({"teamId": team_id, "type": "member", "isActive": True}, {"_id": 0})
    member_link = enrich_link(existing_link) if existing_link else create_auto_member_link(db, team_id, team_name)

    db.team_requests.update_one({"id": req_id}, {"$set": {"status": "Approved"}})
    return {
        "approved": True,
        "teamId": team_id,
        "teamName": team_name,
        "memberInviteLink": member_link,
    }


@app.post("/api/requests/{req_id}/reject")
def reject_request(
    req_id: str,
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    require_permission(db, x_board_token, "editTeams")
    res = db.team_requests.update_one({"id": req_id}, {"$set": {"status": "Rejected"}})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Team request not found.")
    return {"rejected": True, "id": req_id}


# ---------------------------------------------------------------------------
# Team changes from the app: leave, remove and join requests of a club's team
# ---------------------------------------------------------------------------
@app.get("/api/team-changes")
def list_team_changes(x_board_token: str | None = Header(default=None)) -> dict[str, Any]:
    db = get_db()
    require_user(db, x_board_token)
    try:
        return verification.list_team_changes(db)
    except verification.SyncError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


def _decide_team_change(
    request_id: str, approve: bool, payload: dict[str, Any], token: str | None, background_tasks: BackgroundTasks,
) -> dict[str, Any]:
    db = get_db()
    actor = require_permission(db, token, "editPlayers")
    try:
        result = verification.decide_team_change(db, request_id, approve, str(payload.get("note") or ""), actor)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except verification.SyncError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    if result.get("movedPlayerId"):
        # Their ID card names the club, so send it again
        background_tasks.add_task(verification.sync_app_quietly, db, [result["movedPlayerId"]])
    return result


@app.post("/api/team-changes/{request_id}/approve")
def approve_team_change(
    request_id: str,
    background_tasks: BackgroundTasks,
    payload: dict[str, Any] = Body(default={}),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    """Final approval: the player leaves, is removed from, or joins the club's team in the app."""
    return _decide_team_change(request_id, True, payload, x_board_token, background_tasks)


@app.post("/api/team-changes/{request_id}/reject")
def reject_team_change(
    request_id: str,
    background_tasks: BackgroundTasks,
    payload: dict[str, Any] = Body(default={}),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    """Reject the request. Nothing changes in the team; the reason is sent to the player and captain."""
    return _decide_team_change(request_id, False, payload, x_board_token, background_tasks)


# ---------------------------------------------------------------------------
# Timed Registration Links & Public Forms
# ---------------------------------------------------------------------------
@app.get("/api/links")
def list_links(x_board_token: str | None = Header(default=None)) -> list[dict[str, Any]]:
    db = get_db()
    require_user(db, x_board_token)
    docs = db.registration_links.find({"type": {"$in": ["team", "member"]}}, {"_id": 0}).sort("createdAt", -1)
    return [enrich_link(doc) for doc in docs]


@app.post("/api/links", status_code=201)
def create_link(
    payload: dict[str, Any] = Body(...),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    require_permission(db, x_board_token, "manageLinks")
    link_type = str(payload.get("type") or "").strip()
    if link_type not in ("team", "member"):
        raise HTTPException(status_code=400, detail="Link type must be 'team' or 'member'.")

    title = str(payload.get("title") or "").strip()
    if not title:
        raise HTTPException(status_code=400, detail="Link title is required.")

    exp_dt = parse_iso_datetime(str(payload.get("expiresAt") or ""))
    if exp_dt <= now_utc():
        raise HTTPException(status_code=400, detail="Expiry date & time must be in the future.")

    team_id = payload.get("teamId") or None
    if team_id:
        if not db.teams.find_one({"id": team_id}):
            raise HTTPException(status_code=404, detail="Selected club does not exist.")

    slug_base = "club" if link_type == "team" else "squad"
    token = f"vav-{slug_base}-{secrets.token_hex(3)}"
    max_uses = payload.get("maxUses")
    link_doc: dict[str, Any] = {
        "id": f"lnk-{secrets.token_hex(4)}",
        "token": token,
        "type": link_type,
        "title": title,
        "teamId": team_id,
        "targetRole": None,
        "createdBy": str(payload.get("createdBy") or "Sportynix Admin"),
        "createdAt": to_iso_z(now_utc()),
        "expiresAt": to_iso_z(exp_dt),
        "maxUses": int(max_uses) if max_uses not in (None, "", 0) else None,
        "usedCount": 0,
        "isActive": True,
        "notes": str(payload.get("notes") or ""),
    }
    db.registration_links.insert_one(link_doc)
    return enrich_link(link_doc)


@app.patch("/api/links/{link_id}")
def update_link(
    link_id: str,
    payload: dict[str, Any] = Body(...),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    require_permission(db, x_board_token, "manageLinks")
    existing = db.registration_links.find_one({"id": link_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Registration link not found.")

    updates: dict[str, Any] = {}
    if "isActive" in payload:
        updates["isActive"] = bool(payload["isActive"])
    if "expiresAt" in payload and payload["expiresAt"]:
        updates["expiresAt"] = to_iso_z(parse_iso_datetime(str(payload["expiresAt"])))
    if "maxUses" in payload:
        updates["maxUses"] = int(payload["maxUses"]) if payload["maxUses"] not in (None, "", 0) else None
    if "title" in payload and payload["title"]:
        updates["title"] = str(payload["title"]).strip()
    if "notes" in payload:
        updates["notes"] = str(payload["notes"] or "")

    if updates:
        db.registration_links.update_one({"id": link_id}, {"$set": updates})
    return enrich_link(db.registration_links.find_one({"id": link_id}, {"_id": 0}) or existing)


@app.delete("/api/links/{link_id}")
def delete_link(
    link_id: str,
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    require_permission(db, x_board_token, "manageLinks")
    res = db.registration_links.delete_one({"id": link_id})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Registration link not found.")
    return {"deleted": True}


@app.get("/api/public/links/{token}")
def get_public_link(token: str) -> dict[str, Any]:
    db = get_db()
    link_raw = db.registration_links.find_one({"token": token, "type": {"$in": ["team", "member"]}}, {"_id": 0})
    if not link_raw:
        raise HTTPException(status_code=404, detail="Registration link not found or unsupported.")

    link = enrich_link(link_raw)
    public_fields = {"_id": 0, "id": 1, "name": 1, "code": 1, "shortCode": 1, "accent": 1, "area": 1, "ground": 1}
    team = db.teams.find_one({"id": link["teamId"]}, public_fields) if link.get("teamId") else None
    teams = [] if team else list(db.teams.find({}, public_fields).sort("name", 1))
    return {"link": link, "team": team, "teams": teams}


@app.post("/api/public/links/{token}/submit", status_code=201)
def submit_public_link(
    token: str,
    background_tasks: BackgroundTasks,
    payload: dict[str, Any] = Body(...),
) -> dict[str, Any]:
    db = get_db()
    link_raw = db.registration_links.find_one({"token": token, "type": {"$in": ["team", "member"]}}, {"_id": 0})
    if not link_raw:
        raise HTTPException(status_code=404, detail="Registration link not found.")

    link = enrich_link(link_raw)
    if link["effectiveStatus"] != "Active":
        raise HTTPException(
            status_code=410,
            detail=f"This registration link is {link['effectiveStatus']} and cannot accept submissions.",
        )

    link_type = link["type"]

    if link_type == "team":
        team_name = str(payload.get("teamName") or payload.get("name") or "").strip()
        area = str(payload.get("area") or "Vavuniya Town").strip()
        ground = str(payload.get("ground") or f"{area} Ground").strip()
        captain = str(payload.get("captain") or "").strip()
        phone = str(payload.get("phone") or "").strip()
        email = str(payload.get("email") or "").strip()
        if not team_name or not captain or not phone:
            raise HTTPException(status_code=400, detail="Club name, captain name, and contact phone are required.")

        code, rank, accent = next_team_code_and_rank(db)
        coords = resolve_vavuniya_coords(area, ground)
        team_id = f"team-{secrets.token_hex(4)}"
        team_doc = {
            "id": team_id,
            "name": team_name,
            "code": code,
            "shortCode": make_short_code(team_name),
            "accent": accent,
            "area": area,
            "ground": ground,
            "lat": coords["lat"],
            "lng": coords["lng"],
            "mapX": coords["mapX"],
            "mapY": coords["mapY"],
            "winRate": 70,
            "tournamentsCount": 0,
            "captain": captain,
            "captainRole": "Captain • All-Rounder",
            "manager": captain,
            "phone": phone,
            "status": "Pending Verification",
            "rank": rank,
            "regDate": datetime.now().strftime("%Y-%m-%d"),
            "appVerified": False,
            "verificationStatus": "Unverified",
            "verifiedPlayersCount": 0,
            "mobileTeamId": None,
            "teamSportRating": 0.0,
            "source": "public-link",
            "externalId": None,
            "createdAt": to_iso_z(now_utc()),
        }
        db.teams.insert_one(team_doc)
        db.team_requests.insert_one({
            "id": f"req-{secrets.token_hex(3)}",
            "teamName": team_name,
            "area": area,
            "ground": ground,
            "captain": captain,
            "phone": phone,
            "email": email,
            "playersCount": int(payload.get("playersCount") or 15),
            "date": datetime.now().strftime("%b %d, %Y"),
            "mapX": coords["mapX"],
            "mapY": coords["mapY"],
            "notes": str(payload.get("notes") or "Registered via public club onboarding link."),
            "squad": [],
            "linkId": link["id"],
            "status": "Pending",
            "createdAt": to_iso_z(now_utc()),
        })
        db.registration_links.update_one({"id": link["id"]}, {"$inc": {"usedCount": 1}})
        member_link = create_auto_member_link(db, team_id, team_name)
        return {
            "type": "team",
            "message": f"{team_name} is now registered under the Vavuniya Cricket Board! Share the Member Invite Link below so your players can join.",
            "team": strip_id(team_doc),
            "memberInviteLink": member_link,
        }

    # link_type == "member"
    player_name = str(payload.get("name") or "").strip()
    if not player_name:
        raise HTTPException(status_code=400, detail="Player full name is required.")

    nic, nic12, nic_status = _read_player_id(db, payload, player_name, public=True)

    raw_email = str(payload.get("email") or "").strip()
    raw_phone = str(payload.get("phone") or "").strip()
    email_norm, phone_norm = validate_email_and_phone(raw_email, raw_phone, require_both=True)

    is_creating_team = (not link.get("teamId")) and (
        bool(payload.get("createNewTeam")) or payload.get("teamId") == "__create_new__"
    )

    created_team: dict[str, Any] | None = None
    generated_member_link: dict[str, Any] | None = None

    if is_creating_team:
        new_team_name = str(payload.get("newTeamName") or "").strip()
        new_area = str(payload.get("newTeamArea") or payload.get("area") or "Vavuniya Town").strip()
        new_ground = str(payload.get("newTeamGround") or f"{new_area} Ground").strip()
        new_captain = str(payload.get("newTeamCaptain") or player_name).strip()
        new_phone = str(payload.get("newTeamPhone") or payload.get("phone") or "").strip()
        if not new_team_name:
            raise HTTPException(status_code=400, detail="New club name is required when creating a club.")

        code, rank, accent = next_team_code_and_rank(db)
        coords = resolve_vavuniya_coords(new_area, new_ground)
        target_team_id = f"team-{secrets.token_hex(4)}"
        created_team = {
            "id": target_team_id,
            "name": new_team_name,
            "code": code,
            "shortCode": make_short_code(new_team_name),
            "accent": accent,
            "area": new_area,
            "ground": new_ground,
            "lat": coords["lat"],
            "lng": coords["lng"],
            "mapX": coords["mapX"],
            "mapY": coords["mapY"],
            "winRate": 70,
            "tournamentsCount": 0,
            "captain": new_captain,
            "captainRole": "Captain • All-Rounder",
            "manager": new_captain,
            "phone": new_phone or str(payload.get("phone") or ""),
            "status": "Pending Verification",
            "rank": rank,
            "regDate": datetime.now().strftime("%Y-%m-%d"),
            "appVerified": False,
            "verificationStatus": "Unverified",
            "verifiedPlayersCount": 0,
            "mobileTeamId": None,
            "teamSportRating": 0.0,
            "source": "public-link",
            "externalId": None,
            "createdAt": to_iso_z(now_utc()),
        }
        db.teams.insert_one(created_team)
        db.team_requests.insert_one({
            "id": f"req-{secrets.token_hex(3)}",
            "teamName": new_team_name,
            "area": new_area,
            "ground": new_ground,
            "captain": new_captain,
            "phone": new_phone or str(payload.get("phone") or ""),
            "email": str(payload.get("email") or ""),
            "playersCount": 1,
            "date": datetime.now().strftime("%b %d, %Y"),
            "mapX": coords["mapX"],
            "mapY": coords["mapY"],
            "notes": f"New club created inline during player registration by {player_name} ({nic or 'no NIC'}).",
            "squad": [{"name": player_name, "role": str(payload.get("role") or "All-Rounder"), "jersey": int(payload.get("jersey") or 7)}],
            "linkId": link["id"],
            "status": "Pending",
            "createdAt": to_iso_z(now_utc()),
        })
        generated_member_link = create_auto_member_link(db, target_team_id, new_team_name)
        target_team_name = new_team_name
    else:
        target_team_id = link.get("teamId") or payload.get("teamId")
        if not target_team_id:
            raise HTTPException(status_code=400, detail="Please select your cricket club.")
        target_team = db.teams.find_one({"id": target_team_id}, {"_id": 0})
        if not target_team:
            raise HTTPException(status_code=404, detail="Selected club not found.")
        target_team_name = target_team["name"]

    player_id = _next_vav_player_id(db)
    player_doc = {
        "id": player_id,
        "teamId": target_team_id,
        "name": player_name,
        "role": str(payload.get("role") or "Batsman"),
        "status": "Active - Playing",
        "jersey": int(payload.get("jersey") or 18),
        "area": str(payload.get("area") or "Vavuniya Town"),
        "hasNic": bool(nic12),
        "nic": nic,
        "nicNormalized": nic12,
        "nicStatus": nic_status,
        "avatarUrl": str(payload.get("avatarUrl") or _default_player_avatar(player_id)),
        "phone": raw_phone,
        "phoneNormalized": phone_norm,
        "email": raw_email,
        "emailNormalized": email_norm,
        "dob": str(payload.get("dob") or ""),
        "address": str(payload.get("address") or payload.get("area") or ""),
        "emergencyContact": str(payload.get("emergencyContact") or ""),
        "batting": str(payload.get("batting") or "Right-hand bat"),
        "bowling": str(payload.get("bowling") or "Right-arm medium"),
        "matches": 0,
        "runs": 0,
        "wickets": 0,
        "sr": 0.0,
        "sportRate": 0.0,
        "appVerified": False,
        "verificationStatus": "Unverified",
        "mobileUserId": None,
        "verifiedAt": None,
        "isCaptain": bool(is_creating_team),
        "history": [{"period": f"{datetime.now().year}–Present", "club": target_team_name, "status": "Active"}],
        "source": "public-link",
        "externalId": None,
        "createdAt": to_iso_z(now_utc()),
    }
    db.players.insert_one(player_doc)
    recalculate_team_verification(db, target_team_id)
    db.registration_links.update_one({"id": link["id"]}, {"$inc": {"usedCount": 1}})
    background_tasks.add_task(verification.check_quietly, db, [player_id])

    app_id = "your NIC" if nic else f"your Board ID {player_id}"
    msg = (
        f"Welcome {player_name}! You are registered under {target_team_name}. Your Board ID is {player_id}. "
        f"In the Sportynix app, verify the same phone number and enter {app_id}."
    )
    return {
        "type": "member",
        "message": msg,
        "player": strip_id(player_doc),
        "team": strip_id(created_team) if created_team else None,
        "memberInviteLink": generated_member_link,
    }


# ---------------------------------------------------------------------------
# Enquiries
# ---------------------------------------------------------------------------
@app.get("/api/enquiries")
def list_enquiries(x_board_token: str | None = Header(default=None)) -> list[dict[str, Any]]:
    db = get_db()
    require_user(db, x_board_token)
    return list(db.enquiries.find({}, {"_id": 0}).sort("createdAt", -1))


@app.post("/api/enquiries", status_code=201)
def create_enquiry(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    db = get_db()
    subject = str(payload.get("subject") or "").strip()
    sender = str(payload.get("from") or payload.get("sender") or "").strip()
    message = str(payload.get("message") or "").strip()
    if not subject or not sender or not message:
        raise HTTPException(status_code=400, detail="Subject, sender, and message are required.")

    doc = {
        "id": f"enq-{secrets.token_hex(3)}",
        "subject": subject,
        "from": sender,
        "category": str(payload.get("category") or "General"),
        "date": datetime.now().strftime("%b %d, %Y"),
        "status": "New",
        "message": message,
        "reply": "",
        "createdAt": to_iso_z(now_utc()),
    }
    db.enquiries.insert_one(doc)
    return strip_id(doc) or {}


@app.patch("/api/enquiries/{enq_id}")
def update_enquiry(
    enq_id: str,
    payload: dict[str, Any] = Body(...),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    require_permission(db, x_board_token, "manageEnquiries")
    existing = db.enquiries.find_one({"id": enq_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Enquiry not found.")

    updates: dict[str, Any] = {}
    if "status" in payload and payload["status"]:
        updates["status"] = str(payload["status"])
    if "reply" in payload:
        updates["reply"] = str(payload["reply"] or "")
    if updates:
        db.enquiries.update_one({"id": enq_id}, {"$set": updates})
    return db.enquiries.find_one({"id": enq_id}, {"_id": 0}) or existing


# ---------------------------------------------------------------------------
# Mobile App Sync
# ---------------------------------------------------------------------------
def _public_sync_config(db: Any) -> dict[str, Any]:
    """The connection settings without the secrets themselves."""
    cfg = db.mobile_sync_config.find_one({"id": 1}, {"_id": 0, "id": 0}) or {}
    secrets_set = {f"has{k[0].upper()}{k[1:]}": bool(cfg.pop(k, "")) for k in ("apiKey", "webhookSecret")}
    return {**cfg, **secrets_set, "configured": verification.is_configured(db)}


@app.get("/api/mobile-sync/config")
def get_mobile_sync_config(x_board_token: str | None = Header(default=None)) -> dict[str, Any]:
    db = get_db()
    require_permission(db, x_board_token, "manageSettings")
    logs = list(db.mobile_sync_logs.find({}, {"_id": 0}).sort("createdAt", -1).limit(20))
    return {"config": _public_sync_config(db), "logs": logs}


@app.put("/api/mobile-sync/config")
def save_mobile_sync_config(
    payload: dict[str, Any] = Body(...),
    x_board_token: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    require_permission(db, x_board_token, "manageSettings")
    allowed = {"appName", "baseUrl", "apiKey", "webhookSecret"}
    updates = {k: str(v).strip() for k, v in payload.items() if k in allowed and v}
    if updates:
        db.mobile_sync_config.update_one({"id": 1}, {"$set": updates}, upsert=True)
    return {"saved": True, "config": _public_sync_config(db)}


@app.post("/api/mobile-sync/pull")
def pull_mobile_sync(x_board_token: str | None = Header(default=None)) -> dict[str, Any]:
    """Check every unverified player now and refresh the stats of linked ones."""
    db = get_db()
    require_permission(db, x_board_token, "manageSettings")
    try:
        summary = verification.check_players(db)
        stats_updated = verification.refresh_stats(db)
    except verification.SyncError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    now_iso = to_iso_z(now_utc())
    message = f"Checked {summary['checked']} player(s). {summary['pending']} waiting for approval."
    db.mobile_sync_config.update_one({"id": 1}, {"$set": {"lastSyncedAt": now_iso}}, upsert=True)
    db.mobile_sync_logs.insert_one({
        "id": f"sync-{secrets.token_hex(4)}",
        "direction": "pull",
        "entityType": "all",
        "recordsSynced": summary["checked"],
        "status": "Synced",
        "message": message,
        "createdAt": now_iso,
    })
    return {"success": True, **summary, "statsUpdated": stats_updated, "message": message}


def _find_linked_player(db: Any, rec: dict[str, Any]) -> dict[str, Any] | None:
    mobile_id = str(rec.get("mobileUserId") or "")
    return db.players.find_one({"mobileUserId": mobile_id, "appVerified": True}, {"_id": 0}) if mobile_id else None


@app.post("/api/mobile-sync/webhook")
def webhook_mobile_sync(
    background_tasks: BackgroundTasks,
    payload: dict[str, Any] = Body(...),
    x_sportynix_secret: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    cfg = db.mobile_sync_config.find_one({"id": 1}, {"_id": 0}) or {}
    expected = cfg.get("webhookSecret")
    if not expected or not hmac.compare_digest((x_sportynix_secret or "").encode(), str(expected).encode()):
        raise HTTPException(status_code=401, detail="Invalid x-sportynix-secret header.")

    entity_type = str(payload.get("entityType") or "").lower()
    records = payload.get("records") or []
    if not isinstance(records, list):
        raise HTTPException(status_code=400, detail="records must be an array.")

    synced = 0
    for rec in records:
        if not isinstance(rec, dict):
            continue
        ext_id = str(rec.get("id") or secrets.token_hex(4))
        if entity_type in ("verify_player", "player_verified"):
            # Only a hint to look now: the match and admin approval still decide
            phone = normalize_phone_sl(str(rec.get("phone") or ""))
            ids = [p["id"] for p in db.players.find({"phoneNormalized": phone}, {"id": 1})] if phone else []
            if ids:
                background_tasks.add_task(verification.check_quietly, db, ids)
                synced += 1
        elif entity_type == "player_stats":
            target = _find_linked_player(db, rec)
            if target:
                stat_updates: dict[str, Any] = {}
                if rec.get("sportRate") is not None:
                    stat_updates["sportRate"] = float(rec["sportRate"])
                for k in ("matches", "runs", "wickets"):
                    if rec.get(k) is not None:
                        stat_updates[k] = int(rec[k])
                if rec.get("sr") is not None:
                    stat_updates["sr"] = float(rec["sr"])
                if stat_updates:
                    db.players.update_one({"id": target["id"]}, {"$set": stat_updates})
                    recalculate_team_verification(db, target.get("teamId"))
                    synced += 1
        elif entity_type == "team_matches":
            team_query: dict[str, Any] | None = None
            if rec.get("teamId"):
                team_query = {"id": str(rec["teamId"])}
            elif rec.get("mobileTeamId"):
                team_query = {"mobileTeamId": str(rec["mobileTeamId"])}
            if team_query:
                team_updates: dict[str, Any] = {}
                for k, cast in (("mobileTeamId", str), ("teamSportRating", float), ("winRate", int), ("tournamentsCount", int)):
                    if rec.get(k) is not None:
                        team_updates[k] = cast(rec[k])
                if team_updates and db.teams.update_one(team_query, {"$set": team_updates}).matched_count:
                    synced += 1
        elif entity_type == "teams":
            name = str(rec.get("name") or "Mobile Club").strip()
            coords = resolve_vavuniya_coords(str(rec.get("area") or ""), str(rec.get("ground") or ""))
            db.teams.update_one(
                {"externalId": ext_id},
                {
                    "$set": {
                        "name": name,
                        "area": rec.get("area") or "Vavuniya Town",
                        "ground": rec.get("ground") or "Urban Council Ground",
                        "lat": rec.get("lat") or coords["lat"],
                        "lng": rec.get("lng") or coords["lng"],
                        "captain": rec.get("captain") or "Captain",
                        "phone": rec.get("phone") or "",
                        "source": "mobile-app",
                    },
                    "$setOnInsert": {
                        "id": f"team-mob-{ext_id}",
                        "code": f"SPX-MOB-{ext_id[:4].upper()}",
                        "shortCode": make_short_code(name),
                        "accent": "#0A8442",
                        "mapX": coords["mapX"],
                        "mapY": coords["mapY"],
                        "winRate": 75,
                        "tournamentsCount": 1,
                        "captainRole": "Captain",
                        "manager": "",
                        "status": "Active",
                        "rank": db.teams.count_documents({}) + 1,
                        "regDate": datetime.now().strftime("%Y-%m-%d"),
                        "externalId": ext_id,
                        "createdAt": to_iso_z(now_utc()),
                    },
                },
                upsert=True,
            )
            synced += 1
        elif entity_type == "players" and rec.get("nic"):
            nic = normalize_and_validate_nic(str(rec["nic"]))
            db.players.update_one(
                {"nic": nic},
                {
                    "$set": {
                        "name": rec.get("name") or "Mobile Player",
                        "role": rec.get("role") or "All-Rounder",
                        "area": rec.get("area") or "Vavuniya Town",
                        "phone": rec.get("phone") or "",
                        "source": "mobile-app",
                    },
                    "$setOnInsert": {
                        "id": f"SPX-MOB-{ext_id[:4].upper()}",
                        "teamId": rec.get("teamId"),
                        "status": "Active - Playing",
                        "jersey": int(rec.get("jersey") or 18),
                        "nic": nic,
                        "email": rec.get("email") or "",
                        "dob": rec.get("dob") or "",
                        "address": rec.get("address") or "",
                        "emergencyContact": rec.get("emergencyContact") or "",
                        "batting": "Right-hand bat",
                        "bowling": "Right-arm medium",
                        "matches": 0,
                        "runs": 0,
                        "wickets": 0,
                        "sr": 0.0,
                        "isCaptain": False,
                        "history": [],
                        "externalId": ext_id,
                        "createdAt": to_iso_z(now_utc()),
                    },
                },
                upsert=True,
            )
            synced += 1

    log_doc = {
        "id": f"sync-{secrets.token_hex(4)}",
        "direction": "webhook",
        "entityType": entity_type or "unknown",
        "recordsSynced": synced,
        "status": "Synced",
        "message": f"Ingested {synced} {entity_type} record(s) from Sportynix Mobile App into MongoDB.",
        "createdAt": to_iso_z(now_utc()),
    }
    db.mobile_sync_logs.insert_one(log_doc)
    return {"ok": True, "recordsSynced": synced}


# ---------------------------------------------------------------------------
# Static Frontend SPA Serving
# ---------------------------------------------------------------------------
if (FRONTEND_DIST / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="assets")


@app.get("/{full_path:path}")
def serve_spa(full_path: str) -> Any:
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint not found.")
    candidate = (FRONTEND_DIST / full_path).resolve()
    if full_path and candidate.is_relative_to(FRONTEND_DIST.resolve()) and candidate.is_file():
        return FileResponse(str(candidate))
    index_file = FRONTEND_DIST / "index.html"
    if index_file.exists():
        return FileResponse(str(index_file))
    raise HTTPException(status_code=404, detail="Frontend build not found. Run npm run build:frontend.")
