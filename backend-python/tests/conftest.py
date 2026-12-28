"""Tests need a MongoDB they may create and drop databases on:

    TEST_MONGODB_URI=mongodb://127.0.0.1:27017 python -m pytest
"""

import os
import secrets
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi.testclient import TestClient  # noqa: E402
from pymongo import MongoClient  # noqa: E402

from app import db as db_module, main, verification  # noqa: E402
from app.auth import resolve_permissions  # noqa: E402


class FakeApp:
    """Stands in for the Sportynix app backend."""

    def __init__(self):
        self.users = {}  # boardPlayerId -> match result
        self.stats = {}
        self.down = False
        self.lookups = []
        self.teams = {}  # boardTeamId -> what the app team holds
        self.cards = {}  # boardPlayerId -> ID card shown in the app, None once withdrawn
        self.corrected = []
        self.tournaments = {}  # app tournament id -> what the app sends the board
        self.announcements = []
        self.media = []  # club pictures set in the app
        self.details = {"teams": [], "matches": [], "awards": None}
        self.changes = {}  # request id -> a leave, remove or join request as the app sends it

    def match(self, player_id, mobile_id="501", email_status="match", **user):
        self.users[player_id] = {
            "boardPlayerId": player_id, "matched": True, "reason": "matched", "emailStatus": email_status,
            "user": {"mobileUserId": mobile_id, "fullName": "Saman Perera", "dateOfBirth": "1996-05-24",
                     "email": "saman@gmail.com", "phone": "0774521189", "idValue": "961451101V", **user},
        }

    def post(self, _db, endpoint, players):
        if self.down:
            raise verification.SyncError("Could not reach the Sportynix app backend.")
        if endpoint == "players":
            self.cards.update({p["boardPlayerId"]: p["card"] if p["verified"] else None for p in players})
            return {p["boardPlayerId"]: {"saved": p["verified"]} for p in players}
        if endpoint == "identity":
            self.corrected = players
            return {p["boardPlayerId"]: {"updated": True, "reason": "updated"} for p in players}
        if endpoint == "stats":
            return {p["boardPlayerId"]: self.stats.get(p["boardPlayerId"], {"accountExists": True, "stats": None}) for p in players}
        self.lookups = players
        return {
            p["boardPlayerId"]: self.users.get(
                p["boardPlayerId"], {"boardPlayerId": p["boardPlayerId"], "matched": False, "reason": "no_account"})
            for p in players
        }


    def tournament(self, tournament_id="t-1", **fields):
        self.tournaments[tournament_id] = {
            "id": tournament_id, "name": "Arafa Cup", "hostBoardTeamId": None, "hostTeamName": "Al Arafa SC",
            "hostName": "Salman", "hostPhone": "0768412129", "variant": "softball", "overs": 10,
            "format": "Knockout", "teamCapacity": 8, "startDate": "2027-01-10", "endDate": "2027-01-17",
            "venue": "Town Ground", "approvalStatus": "pending", "approvalNote": "", "status": "draft",
            "applications": [], "matchesTotal": 0, "matchesCompleted": 0, "champion": None,
            "createdAt": "2026-12-28T08:00:00+00:00", **fields,
        }

    def decide(self, body):
        """Like the app: once approved it stays approved, and the announcement goes out once."""
        row = self.tournaments.get(body["tournamentId"])
        if not row:
            return {"ok": False, "reason": "not_found"}
        wanted = "approved" if body["decision"] == "approve" else "rejected"
        if row["approvalStatus"] == wanted:
            return {"ok": True, "reason": "already_decided"}
        if row["approvalStatus"] == "approved":
            return {"ok": False, "reason": "already_approved"}
        row.update({"approvalStatus": wanted, "approvalNote": body["note"]})
        if wanted == "approved":
            row["status"] = "applications_open"
            self.announcements.append(row["id"])
        return {"ok": True, "reason": wanted}

    def change(self, request_id="7", **fields):
        self.changes[request_id] = {
            "id": request_id, "kind": "leave", "status": "pending_board", "reason": "Moving to Colombo", "note": "",
            "boardTeamId": "team-arafa", "teamName": "Al Arafa SC", "mobileUserId": "501", "boardPlayerId": "",
            "playerName": "Saman Perera", "requestedBy": "Saman Perera", "captain": "Salman",
            "currentBoardTeamIds": [], "createdAt": "2026-12-28T08:00:00+00:00", "decidedAt": None, **fields,
        }

    def decide_change(self, body):
        row = self.changes.get(body["requestId"])
        if not row:
            return {"ok": False, "reason": "not_found"}
        if row["status"] in ("approved", "rejected"):
            return {"ok": True, "reason": "already_decided", "request": row}
        row.update({"status": "approved" if body["decision"] == "approve" else "rejected", "note": body["note"]})
        return {"ok": True, "reason": row["status"], "request": row}

    def call(self, _db, endpoint, body):
        """The team endpoint: no team until a captain is sent, then members are added."""
        if self.down:
            raise verification.SyncError("Could not reach the Sportynix app backend.")
        if endpoint == "team-media":
            return {"teams": list(self.media)}
        if endpoint == "team-changes":
            rows = list(self.changes.values())
            return {"pending": [r for r in rows if r["status"] == "pending_board"],
                    "decided": [r for r in rows if r["status"] in ("approved", "rejected")], "waitingForCaptain": 0}
        if endpoint == "team-change-decision":
            return self.decide_change(body)
        if endpoint == "tournaments":
            return {"tournaments": list(self.tournaments.values())}
        if endpoint == "tournament-decision":
            return self.decide(body)
        if endpoint == "tournament":
            row = self.tournaments.get(body["tournamentId"])
            if not row:
                return {"ok": False, "reason": "not_found"}
            return {"ok": True, "tournament": row, "openSlots": 3, **self.details}
        assert endpoint == "team"
        club, players = body["team"], body["players"]
        captain = next((p["mobileUserId"] for p in players if p["isCaptain"]), None)
        team = self.teams.get(club["boardTeamId"])
        if not team and not captain:
            return {"created": False, "appTeamId": None, "reason": "captain_not_verified"}
        created = team is None
        team = self.teams.setdefault(club["boardTeamId"], {"name": club["name"], "admin": captain, "members": set()})
        team["members"].update(p["mobileUserId"] for p in players)
        return {"created": created, "appTeamId": f"app-{club['boardTeamId']}", "reason": "synced"}


@pytest.fixture
def app_backend(monkeypatch):
    fake = FakeApp()
    monkeypatch.setattr(verification, "_post", fake.post)
    monkeypatch.setattr(verification, "_call", fake.call)
    monkeypatch.setattr(verification, "is_configured", lambda _db: True)
    return fake


@pytest.fixture
def db(monkeypatch):
    uri = os.environ.get("TEST_MONGODB_URI")
    if not uri:
        pytest.skip("TEST_MONGODB_URI is not set")
    name = f"boardtest_{secrets.token_hex(6)}"
    client = MongoClient(uri, serverSelectionTimeoutMS=3000)
    monkeypatch.setattr(db_module, "_client", client)
    monkeypatch.setattr(db_module, "MONGODB_DB_NAME", name)
    monkeypatch.setenv("VERIFICATION_CHECK_MINUTES", "0")
    monkeypatch.setenv("AUTO_SEED_DEMO_DATA", "false")
    yield client[name]
    client.drop_database(name)


@pytest.fixture
def anon(db, app_backend):
    with TestClient(main.app) as client:
        yield client


@pytest.fixture
def login(db, anon):
    def _login(role):
        token = secrets.token_hex(8)
        db.users.insert_one({"id": token, "fullName": f"{role} User", "email": f"{token}@x.lk", "role": role,
                             "status": "Active", "permissions": resolve_permissions(role)})
        db.user_sessions.insert_one({"token": token, "userId": token})
        return {"x-board-token": token}
    return _login


@pytest.fixture
def api(anon, login):
    """Client signed in as President."""
    anon.headers.update(login("President"))
    return anon


@pytest.fixture
def add_player(api):
    def _add(**overrides):
        body = {"name": "Saman Perera", "nic": "961451101V", "phone": "077 452 1189", "email": "Saman@gmail.com",
                "dob": "1996-05-24", **overrides}
        response = api.post("/api/players", json=body)
        assert response.status_code == 201, response.text
        return response.json()
    return _add
