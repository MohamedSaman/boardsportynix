"""FastAPI application for Sportynix Vavuniya District Cricket Board (MongoDB)."""

from __future__ import annotations

import os
import re
import secrets
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from typing import Any

from fastapi import Body, FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .db import MONGODB_DB_NAME, get_db, init_db
from .helpers import (
    create_auto_member_link,
    enrich_link,
    make_short_code,
    next_team_code_and_rank,
    normalize_and_validate_nic,
    now_utc,
    parse_iso_datetime,
    strip_id,
    to_iso_z,
)
from .locations import resolve_vavuniya_coords

ROOT_DIR = Path(__file__).resolve().parent.parent.parent
FRONTEND_DIST = ROOT_DIR / "frontend" / "dist"


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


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
def get_settings_config() -> dict[str, Any]:
    return {
        "database": {"mode": "mongodb", "name": MONGODB_DB_NAME, "connected": True},
        "googleMapsApiKey": os.getenv("GOOGLE_MAPS_API_KEY", ""),
    }


# ---------------------------------------------------------------------------
# Teams
# ---------------------------------------------------------------------------
@app.get("/api/teams")
def list_teams() -> list[dict[str, Any]]:
    db = get_db()
    return list(db.teams.find({}, {"_id": 0}).sort("rank", 1))


@app.get("/api/teams/{team_id}")
def get_team(team_id: str) -> dict[str, Any]:
    db = get_db()
    team = db.teams.find_one({"id": team_id}, {"_id": 0})
    if not team:
        raise HTTPException(status_code=404, detail="Team not found.")
    return team


@app.post("/api/teams", status_code=201)
def create_team(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    db = get_db()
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
    team_doc: dict[str, Any] = {
        "id": team_id,
        "name": name,
        "code": str(payload.get("code") or code),
        "shortCode": str(payload.get("shortCode") or make_short_code(name)),
        "accent": str(payload.get("accent") or default_accent),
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
def update_team(team_id: str, payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    db = get_db()
    existing = db.teams.find_one({"id": team_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Team not found.")

    allowed = {
        "name", "area", "ground", "captain", "captainRole", "manager",
        "phone", "status", "rank", "accent", "winRate", "tournamentsCount",
        "lat", "lng", "mapX", "mapY",
    }
    updates = {k: v for k, v in payload.items() if k in allowed and v is not None}
    if ("area" in updates or "ground" in updates) and "lat" not in updates and "lng" not in updates:
        coords = resolve_vavuniya_coords(
            str(updates.get("area", existing.get("area", ""))),
            str(updates.get("ground", existing.get("ground", ""))),
        )
        updates["lat"] = coords["lat"]
        updates["lng"] = coords["lng"]

    if updates:
        db.teams.update_one({"id": team_id}, {"$set": updates})
    return db.teams.find_one({"id": team_id}, {"_id": 0}) or existing


# ---------------------------------------------------------------------------
# Players
# ---------------------------------------------------------------------------
@app.get("/api/players")
def list_players(
    teamId: str | None = Query(default=None),
    status: str | None = Query(default=None),
    search: str | None = Query(default=None),
) -> list[dict[str, Any]]:
    db = get_db()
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


@app.post("/api/players", status_code=201)
def create_player(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    db = get_db()
    name = str(payload.get("name") or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Player full name is required.")

    nic = normalize_and_validate_nic(str(payload.get("nic") or ""))
    dup = db.players.find_one({"nic": nic}, {"_id": 0})
    if dup:
        raise HTTPException(
            status_code=409,
            detail=f"NIC {nic} is already registered under another Sportynix player ({dup['name']}).",
        )

    team_id = payload.get("teamId") or None
    club_name = "Unassigned"
    if team_id:
        team = db.teams.find_one({"id": team_id}, {"_id": 0})
        if not team:
            raise HTTPException(status_code=404, detail="Selected team does not exist.")
        club_name = team["name"]

    player_id = f"SPX-PL-{secrets.randbelow(9000) + 1000}"
    while db.players.find_one({"id": player_id}):
        player_id = f"SPX-PL-{secrets.randbelow(9000) + 1000}"

    player_doc: dict[str, Any] = {
        "id": player_id,
        "teamId": team_id,
        "name": name,
        "role": str(payload.get("role") or "Batsman"),
        "status": str(payload.get("status") or "Active - Playing"),
        "jersey": int(payload.get("jersey") or 18),
        "area": str(payload.get("area") or "Vavuniya Town"),
        "nic": nic,
        "phone": str(payload.get("phone") or ""),
        "email": str(payload.get("email") or ""),
        "dob": str(payload.get("dob") or ""),
        "address": str(payload.get("address") or payload.get("area") or ""),
        "emergencyContact": str(payload.get("emergencyContact") or ""),
        "batting": str(payload.get("batting") or "Right-hand bat"),
        "bowling": str(payload.get("bowling") or "Right-arm medium"),
        "matches": int(payload.get("matches") or 0),
        "runs": int(payload.get("runs") or 0),
        "wickets": int(payload.get("wickets") or 0),
        "sr": float(payload.get("sr") or 0.0),
        "isCaptain": bool(payload.get("isCaptain", False)),
        "history": payload.get("history")
        or [{"period": f"{datetime.now().year}–Present", "club": club_name, "status": "Active"}],
        "source": str(payload.get("source") or "board"),
        "externalId": payload.get("externalId"),
        "createdAt": to_iso_z(now_utc()),
    }
    db.players.insert_one(player_doc)
    return strip_id(player_doc) or {}


@app.patch("/api/players/{player_id}")
def update_player(player_id: str, payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    db = get_db()
    existing = db.players.find_one({"id": player_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Player not found.")

    updates: dict[str, Any] = {}
    for field in ("status", "role", "jersey", "area", "phone", "email", "dob", "address", "emergencyContact", "batting", "bowling"):
        if field in payload and payload[field] is not None:
            updates[field] = payload[field]

    if "teamId" in payload and payload["teamId"] != existing.get("teamId"):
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

    if updates:
        db.players.update_one({"id": player_id}, {"$set": updates})
    return db.players.find_one({"id": player_id}, {"_id": 0}) or existing


# ---------------------------------------------------------------------------
# Tournaments
# ---------------------------------------------------------------------------
@app.get("/api/tournaments")
def list_tournaments() -> list[dict[str, Any]]:
    db = get_db()
    return list(db.tournaments.find({}, {"_id": 0}).sort("id", -1))


@app.post("/api/tournaments", status_code=201)
def create_tournament(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    db = get_db()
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


@app.patch("/api/tournaments/{tournament_id}")
def update_tournament(tournament_id: str, payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    db = get_db()
    existing = db.tournaments.find_one({"id": tournament_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Tournament not found.")

    allowed = {"status", "progress", "stage", "champion", "participatingIds", "venue", "dates"}
    updates = {k: v for k, v in payload.items() if k in allowed}
    if updates:
        db.tournaments.update_one({"id": tournament_id}, {"$set": updates})
    return db.tournaments.find_one({"id": tournament_id}, {"_id": 0}) or existing


# ---------------------------------------------------------------------------
# Registration Requests
# ---------------------------------------------------------------------------
@app.get("/api/requests")
def list_requests() -> list[dict[str, Any]]:
    db = get_db()
    return list(db.team_requests.find({"status": "Pending"}, {"_id": 0}).sort("createdAt", -1))


@app.post("/api/requests/{req_id}/approve")
def approve_request(req_id: str) -> dict[str, Any]:
    db = get_db()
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
def reject_request(req_id: str) -> dict[str, Any]:
    db = get_db()
    res = db.team_requests.update_one({"id": req_id}, {"$set": {"status": "Rejected"}})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Team request not found.")
    return {"rejected": True, "id": req_id}


# ---------------------------------------------------------------------------
# Timed Registration Links & Public Forms
# ---------------------------------------------------------------------------
@app.get("/api/links")
def list_links() -> list[dict[str, Any]]:
    db = get_db()
    docs = db.registration_links.find({"type": {"$in": ["team", "member"]}}, {"_id": 0}).sort("createdAt", -1)
    return [enrich_link(doc) for doc in docs]


@app.post("/api/links", status_code=201)
def create_link(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    db = get_db()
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
def update_link(link_id: str, payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    db = get_db()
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
def delete_link(link_id: str) -> dict[str, Any]:
    db = get_db()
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
    team = db.teams.find_one({"id": link["teamId"]}, {"_id": 0}) if link.get("teamId") else None
    teams = list(db.teams.find({}, {"_id": 0}).sort("name", 1))
    return {"link": link, "team": team, "teams": teams}


@app.post("/api/public/links/{token}/submit", status_code=201)
def submit_public_link(token: str, payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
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

    nic = normalize_and_validate_nic(str(payload.get("nic") or ""))
    dup = db.players.find_one({"nic": nic}, {"_id": 0})
    if dup:
        raise HTTPException(
            status_code=409,
            detail=f"NIC {nic} is already registered to {dup['name']} ({dup['id']}).",
        )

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
            "notes": f"New club created inline during player registration by {player_name} (NIC: {nic}).",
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

    player_id = f"SPX-PL-{secrets.randbelow(9000) + 1000}"
    while db.players.find_one({"id": player_id}):
        player_id = f"SPX-PL-{secrets.randbelow(9000) + 1000}"

    player_doc = {
        "id": player_id,
        "teamId": target_team_id,
        "name": player_name,
        "role": str(payload.get("role") or "Batsman"),
        "status": "Active - Playing",
        "jersey": int(payload.get("jersey") or 18),
        "area": str(payload.get("area") or "Vavuniya Town"),
        "nic": nic,
        "phone": str(payload.get("phone") or ""),
        "email": str(payload.get("email") or ""),
        "dob": str(payload.get("dob") or ""),
        "address": str(payload.get("address") or payload.get("area") or ""),
        "emergencyContact": str(payload.get("emergencyContact") or ""),
        "batting": str(payload.get("batting") or "Right-hand bat"),
        "bowling": str(payload.get("bowling") or "Right-arm medium"),
        "matches": 0,
        "runs": 0,
        "wickets": 0,
        "sr": 0.0,
        "isCaptain": bool(is_creating_team),
        "history": [{"period": f"{datetime.now().year}–Present", "club": target_team_name, "status": "Active"}],
        "source": "public-link",
        "externalId": None,
        "createdAt": to_iso_z(now_utc()),
    }
    db.players.insert_one(player_doc)
    db.registration_links.update_one({"id": link["id"]}, {"$inc": {"usedCount": 1}})

    msg = (
        f"Welcome {player_name} ({player_id})! Your club {target_team_name} and your NIC profile are now registered with Sportynix Vavuniya Board."
        if is_creating_team
        else f"Welcome {player_name} ({player_id})! You are now registered under {target_team_name} with NIC {nic}."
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
def list_enquiries() -> list[dict[str, Any]]:
    db = get_db()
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
def update_enquiry(enq_id: str, payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    db = get_db()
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
@app.get("/api/mobile-sync/config")
def get_mobile_sync_config() -> dict[str, Any]:
    db = get_db()
    cfg = db.mobile_sync_config.find_one({"id": 1}, {"_id": 0, "id": 0}) or {}
    logs = list(db.mobile_sync_logs.find({}, {"_id": 0}).sort("createdAt", -1).limit(20))
    return {"config": cfg, "logs": logs}


@app.put("/api/mobile-sync/config")
def save_mobile_sync_config(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    db = get_db()
    allowed = {
        "appName", "baseUrl", "apiKey", "webhookSecret",
        "teamsEndpoint", "playersEndpoint", "tournamentsEndpoint",
        "usersEndpoint", "autoSyncEnabled",
    }
    updates = {k: v for k, v in payload.items() if k in allowed}
    if updates:
        db.mobile_sync_config.update_one({"id": 1}, {"$set": updates}, upsert=True)
    return {"saved": True, "config": db.mobile_sync_config.find_one({"id": 1}, {"_id": 0, "id": 0})}


@app.post("/api/mobile-sync/pull")
def pull_mobile_sync(payload: dict[str, Any] = Body(default={})) -> dict[str, Any]:
    db = get_db()
    now_iso = to_iso_z(now_utc())
    entity_type = str(payload.get("entityType") or "all")
    db.mobile_sync_config.update_one({"id": 1}, {"$set": {"lastSyncedAt": now_iso}}, upsert=True)
    log_doc = {
        "id": f"sync-{secrets.token_hex(4)}",
        "direction": "pull",
        "entityType": entity_type,
        "recordsSynced": 0,
        "status": "Synced",
        "message": "MongoDB sportynix connector checked Mobile App endpoint.",
        "createdAt": now_iso,
    }
    db.mobile_sync_logs.insert_one(log_doc)
    return {"ok": True, "log": strip_id(log_doc)}


@app.post("/api/mobile-sync/webhook")
def webhook_mobile_sync(
    payload: dict[str, Any] = Body(...),
    x_sportynix_secret: str | None = Header(default=None),
) -> dict[str, Any]:
    db = get_db()
    cfg = db.mobile_sync_config.find_one({"id": 1}, {"_id": 0}) or {}
    expected = cfg.get("webhookSecret")
    if expected and x_sportynix_secret != expected:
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
        if entity_type == "teams":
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
    candidate = FRONTEND_DIST / full_path
    if full_path and candidate.is_file():
        return FileResponse(str(candidate))
    index_file = FRONTEND_DIST / "index.html"
    if index_file.exists():
        return FileResponse(str(index_file))
    raise HTTPException(status_code=404, detail="Frontend build not found. Run npm run build:frontend.")
