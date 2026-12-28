"""MongoDB connection, index creation, and initial Vavuniya District seed data."""

from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from pymongo import ASCENDING, MongoClient
from pymongo.database import Database

from . import verification
from .auth import seed_default_users
from .helpers import (
    normalize_club_name,
    normalize_email,
    normalize_nic_sl,
    normalize_phone_sl,
    recalculate_team_verification,
)
from .locations import resolve_vavuniya_coords

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env", override=True)

MONGODB_URI = os.getenv("MONGODB_URI", "mongodb://127.0.0.1:27017/sportynix")
MONGODB_DB_NAME = os.getenv("MONGODB_DB_NAME", "sportynix")

_client: MongoClient[dict[str, Any]] | None = None


def get_client() -> MongoClient[dict[str, Any]]:
    global _client
    if _client is None:
        _client = MongoClient(MONGODB_URI, serverSelectionTimeoutMS=5000)
    return _client


def get_db() -> Database[dict[str, Any]]:
    return get_client()[MONGODB_DB_NAME]


def utc_now_iso(offset_seconds: int = 0) -> str:
    dt = datetime.now(timezone.utc) + timedelta(seconds=offset_seconds)
    return dt.isoformat().replace("+00:00", "Z")


def init_db() -> Database[dict[str, Any]]:
    """Verify MongoDB connection, ensure indexes, and seed data on first run."""
    db = get_db()
    db.client.admin.command("ping")

    db.teams.create_index([("id", ASCENDING)], unique=True)
    db.teams.create_index(
        [("normalizedName", ASCENDING)],
        unique=True,
        partialFilterExpression={"normalizedName": {"$type": "string", "$gt": ""}},
    )
    db.teams.create_index(
        [("mobileTeamId", ASCENDING)],
        unique=True,
        partialFilterExpression={"mobileTeamId": {"$type": "string"}},
    )
    db.players.create_index([("id", ASCENDING)], unique=True)
    db.players.create_index([("teamId", ASCENDING), ("status", ASCENDING)])
    db.players.create_index([("nic", ASCENDING)])
    db.players.create_index(
        [("nicNormalized", ASCENDING)],
        unique=True,
        partialFilterExpression={"nicNormalized": {"$type": "string", "$gt": ""}},
    )
    db.players.create_index([("emailNormalized", ASCENDING), ("phoneNormalized", ASCENDING)])
    db.players.create_index([("phoneNormalized", ASCENDING)])
    db.players.create_index([("dataQualityFlags", ASCENDING)])
    # Replace legacy non-unique mobileUserId index with partial unique index if needed
    existing_player_indexes = db.players.index_information()
    if "mobileUserId_1" in existing_player_indexes and not existing_player_indexes["mobileUserId_1"].get("unique"):
        db.players.drop_index("mobileUserId_1")
    db.players.create_index(
        [("mobileUserId", ASCENDING)],
        unique=True,
        partialFilterExpression={"mobileUserId": {"$type": "string"}},
    )
    db.tournaments.create_index([("id", ASCENDING)], unique=True)
    db.registration_links.create_index([("id", ASCENDING)], unique=True)
    db.registration_links.create_index([("token", ASCENDING)], unique=True)
    db.team_requests.create_index([("id", ASCENDING)], unique=True)
    db.enquiries.create_index([("id", ASCENDING)], unique=True)
    db.mobile_sync_logs.create_index([("id", ASCENDING)], unique=True)
    verification.ensure_indexes(db)
    db.import_batches.create_index([("id", ASCENDING)], unique=True)
    db.import_batches.create_index([("createdAt", ASCENDING)])
    db.import_review_queue.create_index([("id", ASCENDING)], unique=True)
    db.import_review_queue.create_index([("batchId", ASCENDING), ("issueType", ASCENDING)])
    db.import_review_queue.create_index([("status", ASCENDING), ("teamId", ASCENDING)])
    db.users.create_index([("id", ASCENDING)], unique=True)
    db.users.create_index([("email", ASCENDING)], unique=True)
    db.user_sessions.create_index([("token", ASCENDING)], unique=True)

    if os.getenv("AUTO_SEED_DEMO_DATA", "false").lower() == "true":
        _seed_initial_data(db)
    _ensure_mobile_sync_defaults(db)
    seed_default_users(db, utc_now_iso())
    if db.system_settings.count_documents({"id": 1}) == 0:
        db.system_settings.insert_one({"id": 1, "googleMapsApiKey": os.getenv("GOOGLE_MAPS_API_KEY", "")})
    _backfill_vavuniya_coords(db)
    verification.require_review_of_old_verifications(db)
    _backfill_verification_fields(db)
    return db


def _backfill_verification_fields(db: Database[dict[str, Any]]) -> None:
    """Ensure all teams and players carry VAV IDs, dummy avatars, mobile verification & Sport Rate fields."""
    for idx, player in enumerate(db.players.find({})):
        pid = str(player["id"])
        if pid.startswith("SPX-PL-"):
            new_pid = "VAV-" + pid.replace("SPX-PL-", "", 1)
            if not db.players.find_one({"id": new_pid}):
                db.players.update_one({"_id": player["_id"]}, {"$set": {"id": new_pid}})
                pid = new_pid

        updates: dict[str, Any] = {}
        email = str(player.get("email") or "").strip()
        email_norm = normalize_email(email)
        phone_norm = normalize_phone_sl(str(player.get("phone") or ""))
        if player.get("emailNormalized") != email_norm:
            updates["emailNormalized"] = email_norm
        if player.get("phoneNormalized") != phone_norm:
            updates["phoneNormalized"] = phone_norm
        if "nicNormalized" not in player:
            _disp, nic12, nic_status = normalize_nic_sl(str(player.get("nic") or ""))
            updates["nicNormalized"] = nic12
            if "nicStatus" not in player:
                updates["nicStatus"] = nic_status
        if not player.get("avatarUrl"):
            updates["avatarUrl"] = f"/avatars/player-{(idx % 8) + 1}.svg"
        if "appVerified" not in player:
            updates["appVerified"] = False
        if "verificationStatus" not in player:
            updates["verificationStatus"] = "App Verified" if player.get("appVerified") else "Unverified"
        if "mobileUserId" not in player:
            updates["mobileUserId"] = None
        if "verifiedAt" not in player:
            updates["verifiedAt"] = None
        if "sportRate" not in player:
            updates["sportRate"] = 0.0
        if "dataQualityFlags" not in player:
            updates["dataQualityFlags"] = []
        if updates:
            db.players.update_one({"id": pid}, {"$set": updates})

    for idx, team in enumerate(db.teams.find({})):
        team_updates: dict[str, Any] = {}
        if not team.get("coverUrl"):
            team_updates["coverUrl"] = f"/grounds/ground-{(idx % 3) + 1}.svg"
        if not team.get("normalizedName") and team.get("name"):
            _canon, norm_name = normalize_club_name(str(team["name"]))
            team_updates["normalizedName"] = norm_name
        if not team.get("district"):
            team_updates["district"] = "Vavuniya"
        if team_updates:
            db.teams.update_one({"id": team["id"]}, {"$set": team_updates})
        recalculate_team_verification(db, team["id"])


def _backfill_vavuniya_coords(db: Database[dict[str, Any]]) -> None:
    fixed_coords: dict[str, tuple[float, float]] = {
        "team-rafa": (8.7535, 80.4875),
        "team-strikers": (8.7542, 80.4926),
        "team-kurumankadu": (8.7618, 80.4835),
        "team-nelukkulam": (8.7582, 80.4510),
        "team-thandikulam": (8.7745, 80.5020),
        "team-cheddikulam": (8.6615, 80.3090),
        "team-omanthai": (8.8610, 80.5060),
        "team-poovarasankulam": (8.6980, 80.5480),
        "team-arafanagar": (8.7546, 80.4852),
        "team-sooduvanthapilavu": (8.7101, 80.4245),
    }
    for tid, (lat, lng) in fixed_coords.items():
        db.teams.update_one(
            {"id": tid, "$or": [{"lat": {"$exists": False}}, {"lat": 0}]},
            {"$set": {"lat": lat, "lng": lng}},
        )

    for team in db.teams.find({"$or": [{"lat": {"$exists": False}}, {"lat": 0}]}):
        coords = resolve_vavuniya_coords(team.get("area", ""), team.get("ground", ""))
        db.teams.update_one(
            {"id": team["id"]},
            {"$set": {"lat": coords["lat"], "lng": coords["lng"]}},
        )


def _seed_initial_data(db: Database[dict[str, Any]]) -> None:
    if db.teams.count_documents({}) > 0:
        return

    teams_raw = [
        ("team-rafa", "Rafa CC", "SPX-VAV-001", "RF", "#0A8442", "Arafa Nagar / Vavuniya Town", "Arafa Nagar Ground", 8.7535, 80.4875, 1120, 600, 88, 9, "M. Rifkhan", "Captain • All-Rounder", "A. Fowzan", "+94 77 452 1189", "Active", 1, "2021-03-14"),
        ("team-strikers", "Vavuniya Strikers", "SPX-VAV-002", "VS", "#0EA5E9", "Kudiyiruppu / Town", "Urban Council Ground", 8.7542, 80.4926, 1030, 665, 84, 11, "K. Piratheep", "Captain • Batsman", "S. Jeyakumar", "+94 77 812 3401", "Active", 2, "2020-01-22"),
        ("team-kurumankadu", "Kurumankadu Kings", "SPX-VAV-003", "KK", "#6366F1", "Kurumankadu", "Kurumankadu Ground", 8.7618, 80.4835, 930, 530, 79, 7, "R. Mathushan", "Captain • Fast Bowler", "T. Baskaran", "+94 76 309 8821", "Active", 3, "2021-08-05"),
        ("team-nelukkulam", "Nelukkulam Royals", "SPX-VAV-004", "NR", "#F59E0B", "Nelukkulam", "Nelukkulam Central Ground", 8.7582, 80.4510, 790, 645, 74, 6, "S. Kajenthiran", "Captain • Wicket-Keeper", "N. Selvarajah", "+94 77 901 4452", "Active", 4, "2022-02-11"),
        ("team-thandikulam", "Thandikulam Tigers", "SPX-VAV-005", "TT", "#10B981", "Thandikulam", "Thandikulam Ground", 8.7745, 80.5020, 1185, 465, 81, 8, "V. Dilakshan", "Captain • All-Rounder", "P. Mahendran", "+94 77 234 9910", "Active", 5, "2021-11-10"),
        ("team-cheddikulam", "Cheddikulam Warriors", "SPX-VAV-006", "CW", "#EC4899", "Cheddikulam", "Cheddikulam Stadium", 8.6615, 80.3090, 595, 755, 72, 5, "M. Niyas", "Captain • Batsman", "R. Hameed", "+94 75 621 7743", "Active", 6, "2022-06-19"),
        ("team-omanthai", "Omanthai United", "SPX-VAV-007", "OU", "#14B8A6", "Omanthai", "Omanthai College Ground", 8.8610, 80.5060, 1350, 340, 76, 6, "T. Vinojan", "Captain • Spin Bowler", "K. Elango", "+94 77 554 1190", "Active", 7, "2023-01-10"),
        ("team-poovarasankulam", "Poovarasankulam XI", "SPX-VAV-008", "PX", "#8B5CF6", "Poovarasankulam", "Poovarasankulam Ground", 8.6980, 80.5480, 1380, 720, 69, 4, "N. Pavithran", "Captain • Batsman", "S. Nimalan", "+94 76 802 3341", "Active", 8, "2023-05-14"),
        ("team-arafanagar", "Arafa Nagar Stars CC", "SPX-VAV-009", "AN", "#059669", "Arafa Nagar", "Arafa Nagar Public Ground", 8.7546, 80.4852, 1080, 610, 77, 5, "M. Razeek", "Captain • All-Rounder", "A. Nasar", "+94 77 618 4420", "Active", 9, "2023-09-02"),
        ("team-sooduvanthapilavu", "Sooduvanthapilavu XI", "SPX-VAV-010", "SP", "#D97706", "Sooduvanthapilavu", "Sooduvanthapilavu Ground", 8.7101, 80.4245, 720, 700, 75, 4, "K. Thamilmaran", "Captain • Batsman", "S. Roshan", "+94 77 741 9033", "Active", 10, "2024-02-18"),
    ]

    team_docs = [
        {
            "id": t[0],
            "name": t[1],
            "code": t[2],
            "shortCode": t[3],
            "accent": t[4],
            "area": t[5],
            "ground": t[6],
            "lat": t[7],
            "lng": t[8],
            "mapX": t[9],
            "mapY": t[10],
            "winRate": t[11],
            "tournamentsCount": t[12],
            "captain": t[13],
            "captainRole": t[14],
            "manager": t[15],
            "phone": t[16],
            "status": t[17],
            "rank": t[18],
            "regDate": t[19],
            "appVerified": False,
            "verificationStatus": "Unverified",
            "verifiedPlayersCount": 0,
            "mobileTeamId": None,
            "teamSportRating": 0.0,
            "source": "board",
            "externalId": None,
            "createdAt": utc_now_iso(),
        }
        for t in teams_raw
    ]
    db.teams.insert_many(team_docs)

    rafa_raw = [
        ("VAV-1001", "team-rafa", "M. Rifkhan", "All-Rounder", "Active - Playing", 7, "Vavuniya Town", "199614501101", "+94 77 452 1189", "Right-hand bat", "Right-arm medium", 48, 1420, 52, 141.2, True, [{"period": "2021–Present", "club": "Rafa CC", "status": "Active"}, {"period": "2019–2020", "club": "Vavuniya Strikers", "status": "Transferred"}]),
        ("VAV-1002", "team-rafa", "A. Sajith", "Batsman", "Active - Playing", 10, "Vavuniya Town", "199823101102", "+94 77 452 1190", "Right-hand bat", "Offbreak", 42, 1315, 6, 136.8, False, [{"period": "2022–Present", "club": "Rafa CC", "status": "Active"}]),
        ("VAV-1003", "team-rafa", "M. Nafees", "Wicket-Keeper", "Active - Playing", 1, "Pattaniyoor", "199911201103", "+94 77 452 1191", "Left-hand bat", "N/A", 39, 910, 0, 129.4, False, [{"period": "2022–Present", "club": "Rafa CC", "status": "Active"}]),
        ("VAV-1004", "team-rafa", "S. Thushanthan", "Bowler", "Active - Playing", 99, "Rambaikulam", "199708901104", "+94 77 452 1192", "Right-hand bat", "Right-arm fast", 44, 220, 71, 112.0, False, [{"period": "2023–Present", "club": "Rafa CC", "status": "Active"}, {"period": "2021–2022", "club": "Kurumankadu Kings", "status": "Transferred"}]),
        ("VAV-1005", "team-rafa", "M. Fazil", "All-Rounder", "Active - Playing", 18, "Vavuniya Town", "200015401105", "+94 77 452 1193", "Left-hand bat", "Left-arm orthodox", 35, 760, 41, 131.5, False, [{"period": "2021–Present", "club": "Rafa CC", "status": "Active"}]),
        ("VAV-1006", "team-rafa", "R. Kajan", "Batsman", "Active - Playing", 45, "Kovilkulam", "200109201106", "+94 77 452 1194", "Right-hand bat", "Medium", 29, 840, 4, 127.0, False, [{"period": "2023–Present", "club": "Rafa CC", "status": "Active"}]),
        ("VAV-1007", "team-rafa", "A. Roshan", "Bowler", "Active - Playing", 23, "Rambaikulam", "199528101107", "+94 77 452 1195", "Right-hand bat", "Legbreak", 51, 310, 79, 108.4, False, [{"period": "2021–Present", "club": "Rafa CC", "status": "Active"}]),
        ("VAV-1008", "team-rafa", "M. Irfan", "Batsman", "Active - Playing", 12, "Pattaniyoor", "200214101108", "+94 77 452 1196", "Right-hand bat", "N/A", 21, 540, 0, 124.2, False, [{"period": "2024–Present", "club": "Rafa CC", "status": "Active"}]),
        ("VAV-1009", "team-rafa", "K. Vithushan", "All-Rounder", "Injured", 33, "Vairavapuliyankulam", "199804501109", "+94 77 452 1197", "Right-hand bat", "Medium", 33, 620, 28, 118.9, False, [{"period": "2022–Present", "club": "Rafa CC", "status": "Injured"}]),
        ("VAV-1010", "team-rafa", "M. Aslam", "Bowler", "Active - Playing", 8, "Rambaikulam", "199927601110", "+94 77 452 1198", "Left-hand bat", "Left-arm fast", 37, 145, 58, 102.5, False, [{"period": "2021–Present", "club": "Rafa CC", "status": "Active"}]),
        ("VAV-1011", "team-rafa", "T. Nirojan", "Batsman", "Active - Playing", 14, "Vavuniya Town", "200003101111", "+94 77 452 1199", "Right-hand bat", "Offbreak", 26, 690, 8, 126.1, False, [{"period": "2023–Present", "club": "Rafa CC", "status": "Active"}]),
        ("VAV-1012", "team-rafa", "A. Hilmy", "Wicket-Keeper", "Inactive", 27, "Pattaniyoor", "199419201112", "+94 77 452 1200", "Right-hand bat", "N/A", 40, 820, 0, 119.0, False, [{"period": "2021–2025", "club": "Rafa CC", "status": "Inactive"}]),
    ]

    player_docs: list[dict[str, Any]] = [
        {
            "id": p[0],
            "teamId": p[1],
            "name": p[2],
            "role": p[3],
            "status": p[4],
            "jersey": p[5],
            "area": p[6],
            "nic": p[7],
            "phone": p[8],
            "email": "",
            "dob": "",
            "address": p[6],
            "emergencyContact": "",
            "batting": p[9],
            "bowling": p[10],
            "matches": p[11],
            "runs": p[12],
            "wickets": p[13],
            "sr": p[14],
            "isCaptain": p[15],
            "history": p[16],
            "source": "board",
            "externalId": None,
            "createdAt": utc_now_iso(),
        }
        for p in rafa_raw
    ]

    other_squads = [
        ("team-strikers", "Vavuniya Strikers", "Kudiyiruppu", 2001, ["K. Piratheep", "S. Sujeevan", "R. Dinesh", "M. Akram", "V. Ragulan", "T. Mathan", "P. Sanjeev", "N. Kavishan", "S. Logesh", "K. Mayuran", "R. Thileepan", "A. Harish"]),
        ("team-kurumankadu", "Kurumankadu Kings", "Kurumankadu", 3001, ["R. Mathushan", "S. Kirishan", "T. Vinojan", "K. Sutharsan", "P. Nishanthan", "N. Gajendran", "V. Pirashanth", "R. Kokulan", "S. Mayooran", "K. Elango", "T. Thavaseelan", "M. Sajeepan"]),
        ("team-nelukkulam", "Nelukkulam Royals", "Nelukkulam", 4001, ["S. Kajenthiran", "N. Pavithran", "K. Mathivanan", "R. Jegatheesan", "T. Uthayakumar", "V. Saravanan", "P. Karthikeyan", "S. Nimalan", "M. Senthuran", "K. Vasanthan"]),
        ("team-thandikulam", "Thandikulam Tigers", "Thandikulam", 5001, ["V. Dilakshan", "P. Sugirthan", "S. Rajeevan", "K. Thamilmaran", "T. Nanthakumar", "R. Jeyaseelan", "N. Piradeep", "S. Kirubakaran", "V. Mathialagan", "P. Senthil"]),
        ("team-cheddikulam", "Cheddikulam Warriors", "Cheddikulam", 6001, ["M. Niyas", "A. Rizwan", "M. Farhan", "S. Ramesh", "R. Ashraff", "M. Naufal", "K. Suresh", "A. Safraz", "M. Ilham", "T. Vignesh"]),
        ("team-omanthai", "Omanthai United", "Omanthai", 7001, ["T. Vinojan", "S. Anushan", "V. Tharsan", "P. Kajanthan", "N. Sivaruban", "R. Janahan", "K. Piradeep", "S. Mayuran", "T. Gobinath", "V. Roshan"]),
        ("team-poovarasankulam", "Poovarasankulam XI", "Poovarasankulam", 8001, ["N. Pavithran", "S. Kugathas", "R. Vino", "K. Pradeep", "T. Saran", "V. Nitharsan", "P. Ajith", "S. Luxman", "M. Razeek", "K. Tharsan"]),
        ("team-arafanagar", "Arafa Nagar Stars CC", "Arafa Nagar", 8501, ["M. Razeek", "M. Ashik", "A. Nasar", "M. Safwan", "R. Imthiyas", "M. Naufal", "A. Rizwan", "M. Farhan", "S. Anas", "M. Aashiq"]),
        ("team-sooduvanthapilavu", "Sooduvanthapilavu XI", "Sooduvanthapilavu", 8701, ["K. Thamilmaran", "S. Roshan", "V. Ragulan", "P. Sugirthan", "R. Jeyaseelan", "T. Nanthakumar", "N. Piradeep", "S. Kirubakaran", "K. Gopinath", "S. Abilash"]),
    ]

    roles = ["Batsman", "Bowler", "All-Rounder", "Wicket-Keeper"]
    for team_id, club_name, area, start_num, names in other_squads:
        total = len(names)
        for i, name in enumerate(names):
            role = "Wicket-Keeper" if i == 2 else roles[i % 3]
            status = "Inactive" if i == total - 1 else ("Injured" if i == total - 2 else "Active - Playing")
            pl_num = start_num + i
            nic = f"{1995 + (i % 9)}1{20 + i:02d}0{pl_num}"
            player_docs.append({
                "id": f"VAV-{pl_num}",
                "teamId": team_id,
                "name": name,
                "role": role,
                "status": status,
                "jersey": i + 1,
                "area": area,
                "nic": nic,
                "phone": f"+94 77 {300 + i} 441{i}",
                "email": "",
                "dob": "",
                "address": area,
                "emergencyContact": "",
                "batting": "Right-hand bat" if i % 2 == 0 else "Left-hand bat",
                "bowling": "N/A" if role == "Wicket-Keeper" else ("Right-arm medium" if i % 2 == 0 else "Right-arm offbreak"),
                "matches": 15 + ((i * 4) % 36),
                "runs": (1240 - ((start_num % 4) * 70)) if i == 0 else (140 + i * 18 if role == "Bowler" else 380 + i * 48),
                "wickets": (i % 4) if role in ("Batsman", "Wicket-Keeper") else (19 + i * 3),
                "sr": round(112 + ((i * 3.7) % 32), 1),
                "isCaptain": i == 0,
                "history": [{"period": "2022–Present", "club": club_name, "status": "Active" if status == "Active - Playing" else status}],
                "source": "board",
                "externalId": None,
                "createdAt": utc_now_iso(),
            })

    db.players.insert_many(player_docs)

    tournaments_docs = [
        {"id": "trn-101", "code": "#SPX-T26", "name": "Vavuniya District Premier Cup", "organizerTeamId": "team-rafa", "organizerName": "Rafa CC", "venue": "Vavuniya Town Ground", "status": "Ongoing", "progress": 68, "stage": "Quarter-Finals", "format": "10 Overs • Softball", "dates": "Nov 28 – Dec 14, 2026", "teamsCount": 16, "participatingIds": ["team-rafa", "team-strikers", "team-kurumankadu", "team-thandikulam", "team-cheddikulam"], "champion": None, "prizePool": "LKR 250,000", "entryFee": "LKR 7,500", "source": "board", "externalId": None, "createdAt": utc_now_iso()},
        {"id": "trn-102", "code": "#SPX-T25", "name": "Vavuniya Super League T20", "organizerTeamId": None, "organizerName": "Vavuniya Cricket Board", "venue": "Urban Council Ground", "status": "Ongoing", "progress": 45, "stage": "Group Stage", "format": "20 Overs • Leather Ball", "dates": "Nov 15 – Dec 22, 2026", "teamsCount": 12, "participatingIds": ["team-strikers", "team-rafa", "team-nelukkulam", "team-omanthai"], "champion": None, "prizePool": "LKR 350,000", "entryFee": "LKR 10,000", "source": "board", "externalId": None, "createdAt": utc_now_iso()},
        {"id": "trn-103", "code": "#SPX-T24", "name": "Thandikulam Floodlight 8s", "organizerTeamId": "team-thandikulam", "organizerName": "Thandikulam Tigers", "venue": "Thandikulam Ground", "status": "Ongoing", "progress": 82, "stage": "Semi-Finals", "format": "8 Overs • Floodlight", "dates": "Dec 01 – Dec 08, 2026", "teamsCount": 12, "participatingIds": ["team-thandikulam", "team-omanthai", "team-kurumankadu", "team-rafa"], "champion": None, "prizePool": "LKR 180,000", "entryFee": "LKR 5,000", "source": "board", "externalId": None, "createdAt": utc_now_iso()},
        {"id": "trn-104", "code": "#SPX-T19", "name": "Rafa Challenge Trophy 2025", "organizerTeamId": "team-rafa", "organizerName": "Rafa CC", "venue": "Vavuniya Town Ground", "status": "Completed", "progress": 100, "stage": "Completed", "format": "10 Overs • Softball", "dates": "Aug 10 – Aug 24, 2025", "teamsCount": 16, "participatingIds": ["team-rafa", "team-strikers", "team-cheddikulam"], "champion": "Rafa CC", "prizePool": "LKR 200,000", "entryFee": "LKR 6,000", "source": "board", "externalId": None, "createdAt": utc_now_iso()},
        {"id": "trn-105", "code": "#SPX-T17", "name": "Kurumankadu Champions Cup 2025", "organizerTeamId": "team-kurumankadu", "organizerName": "Kurumankadu Kings", "venue": "Kurumankadu Ground", "status": "Completed", "progress": 100, "stage": "Completed", "format": "8 Overs • Softball", "dates": "May 12 – May 20, 2025", "teamsCount": 14, "participatingIds": ["team-kurumankadu", "team-rafa", "team-omanthai"], "champion": "Vavuniya Strikers", "prizePool": "LKR 120,000", "entryFee": "LKR 4,500", "source": "board", "externalId": None, "createdAt": utc_now_iso()},
    ]
    db.tournaments.insert_many(tournaments_docs)

    requests_docs = [
        {"id": "req-01", "teamName": "Pampaimadu United CC", "area": "Pampaimadu", "ground": "Pampaimadu Public Ground", "captain": "S. Gobinath", "phone": "+94 77 623 9104", "email": "gobinath@pampaimadu.lk", "playersCount": 16, "date": "Dec 03, 2026", "mapX": 840, "mapY": 730, "notes": "Youth cricket club from Pampaimadu with 16 verified local players.", "squad": [], "linkId": None, "status": "Pending", "createdAt": utc_now_iso()},
        {"id": "req-02", "teamName": "Settikulam Youth XI", "area": "Settikulam", "ground": "Settikulam Town Ground", "captain": "M. Riswan", "phone": "+94 75 884 1130", "email": "riswan@settikulam.lk", "playersCount": 14, "date": "Dec 04, 2026", "mapX": 660, "mapY": 680, "notes": "All 14 players are residents of Settikulam and not registered elsewhere.", "squad": [], "linkId": None, "status": "Pending", "createdAt": utc_now_iso()},
        {"id": "req-03", "teamName": "Nedunkerny Titans", "area": "Nedunkerny", "ground": "Nedunkerny Central Ground", "captain": "K. Thushyanthan", "phone": "+94 76 418 2209", "email": "titans@nedunkerny.lk", "playersCount": 15, "date": "Dec 05, 2026", "mapX": 1540, "mapY": 420, "notes": "Requesting Vavuniya Board affiliation ahead of 2027 Pongal Cup.", "squad": [], "linkId": None, "status": "Pending", "createdAt": utc_now_iso()},
    ]
    db.team_requests.insert_many(requests_docs)

    enquiries_docs = [
        {"id": "enq-01", "subject": "Player Dual-Team Registration Verification", "from": "R. Mathushan (Kurumankadu Kings)", "category": "Player Dispute", "date": "Dec 05, 2026", "status": "New", "message": "Requesting Sportynix Vavuniya Board confirmation on whether S. Thushanthan (SPX-PL-1004) is officially cleared to play for Rafa CC this season.", "reply": "", "createdAt": utc_now_iso()},
        {"id": "enq-02", "subject": "Floodlight Tournament Sanction Request", "from": "A. Fowzan (Rafa CC Manager)", "category": "Tournament Approval", "date": "Dec 04, 2026", "status": "In Review", "message": "Rafa CC plans to host a 2-day Floodlight Softball Tournament at Vavuniya Town Ground on Dec 26–27.", "reply": "Checking ground schedule with Urban Council.", "createdAt": utc_now_iso()},
        {"id": "enq-03", "subject": "Injured Player Replacement Approval", "from": "M. Rifkhan (Rafa CC Captain)", "category": "Squad Update", "date": "Dec 03, 2026", "status": "New", "message": "K. Vithushan (SPX-PL-1009) is injured. Requesting permission to add a replacement before Quarter-Finals.", "reply": "", "createdAt": utc_now_iso()},
        {"id": "enq-04", "subject": "Urban Council Ground Weekend Slot", "from": "S. Jeyakumar (Vavuniya Strikers)", "category": "Ground Booking", "date": "Nov 30, 2026", "status": "Resolved", "message": "Requesting Saturday morning practice slots for the Super League squad.", "reply": "Approved for Saturdays 6:30 AM – 9:30 AM.", "createdAt": utc_now_iso()},
    ]
    db.enquiries.insert_many(enquiries_docs)

    links_docs = [
        {"id": "lnk-team-01", "token": "vav-club-2027", "type": "team", "title": "Vavuniya Cricket Board — Official Club Registration", "teamId": None, "targetRole": None, "createdBy": "Sportynix Admin", "createdAt": utc_now_iso(-3600 * 5), "expiresAt": utc_now_iso(3600 * 24 * 7), "maxUses": 25, "usedCount": 3, "isActive": True, "notes": "Share with any unregistered Vavuniya cricket club so they can register under the board and invite their players."},
        {"id": "lnk-open-01", "token": "vav-join-2027", "type": "member", "title": "Vavuniya Board — Universal Player & Club Registration", "teamId": None, "targetRole": None, "createdBy": "Sportynix Admin", "createdAt": utc_now_iso(-3600 * 3), "expiresAt": utc_now_iso(3600 * 24 * 14), "maxUses": 100, "usedCount": 0, "isActive": True, "notes": "Players can select their club from the dropdown or create a new club if not listed."},
        {"id": "lnk-member-01", "token": "rafa-squad-join", "type": "member", "title": "Rafa CC — Squad Member Registration", "teamId": "team-rafa", "targetRole": None, "createdBy": "Sportynix Admin", "createdAt": utc_now_iso(-3600 * 12), "expiresAt": utc_now_iso(3600 * 48), "maxUses": 20, "usedCount": 4, "isActive": True, "notes": "Direct player onboarding link for Rafa CC 2026/27 roster."},
    ]
    db.registration_links.insert_many(links_docs)


def _ensure_mobile_sync_defaults(db: Database[dict[str, Any]]) -> None:
    if db.mobile_sync_config.count_documents({"id": 1}) == 0:
        db.mobile_sync_config.insert_one({
            "id": 1,
            "appName": "Sportynix Main Mobile App",
            "baseUrl": "",
            "apiKey": "",
            "webhookSecret": "",
            "lastSyncedAt": None,
        })

    # This secret was published in the source code, so it protects nothing
    db.mobile_sync_config.update_one({"webhookSecret": "spx_wh_vavuniya_2026"}, {"$set": {"webhookSecret": ""}})

    if db.mobile_sync_logs.count_documents({}) == 0:
        db.mobile_sync_logs.insert_one({
            "id": "sync-init-1",
            "direction": "pull",
            "entityType": "all",
            "recordsSynced": 0,
            "status": "Ready",
            "message": "Sportynix Main Mobile App connector initialized in MongoDB (sportynix). Set MOBILE_API_URL and MOBILE_API_KEY to start checking players.",
            "createdAt": utc_now_iso(),
        })
