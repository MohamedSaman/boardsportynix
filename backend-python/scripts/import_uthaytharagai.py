"""Import real Vavuniya Cricket Board Team #42 (Uthaytharagai) and 40 players into MongoDB sportynix.

Usage:
  python scripts/import_uthaytharagai.py                # Adds Uthaytharagai + 40 players alongside existing clubs
  python scripts/import_uthaytharagai.py --clear-dummy  # Clears dummy clubs/players first, keeps only real data + users
"""

from __future__ import annotations

import argparse
import secrets
import sys
from datetime import datetime
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from app.db import init_db, utc_now_iso
from app.helpers import normalize_and_validate_nic, recalculate_team_verification
from app.locations import resolve_vavuniya_coords

PLAYERS_DATA: list[tuple[int, str, str]] = [
    (1, "Balaiya Deepan", "198512803684"),
    (2, "Kamalendran Venusan", "931981781V"),
    (3, "Selvendran Thivyan", "991963448V"),
    (4, "Veluppillai Mathujan", "960070810V"),
    (5, "Pragalathan Sangeerthan", "993601195V"),
    (6, "Maheswararasa Jathusan", "990633606V"),
    (7, "Kanthasamy Sasikaran", "931662228V"),
    (8, "Karunarathinam Kandeepathan", "940160707V"),
    (9, "Ramasamy Vimalan", "199014602917"),
    (10, "Sellaiah Thavaseelan", "951663492V"),
    (11, "Loganathan Navajeevan", "891982690V"),
    (12, "Balasubramaniam Satheeskumar", "199836110210"),
    (13, "Balakrishnanraj Hevanraj", "931473565V"),
    (14, "K. Joyal", "932104300V"),
    (15, "Karunaratnam Suventhiran", "872672540V"),
    (16, "Balabavan Shansigan", "200228001339"),
    (17, "Karunaratnam Kayooran", "961050065V"),
    (18, "Ladsumanan Ilangeswaran", "198718303532"),
    (19, "Abdul Rasak Mohamed Irsan", "962922945V"),
    (20, "Rarajendran Kugan", "931623494V"),
    (21, "Navaneethan Surendar", "951203610V"),
    (22, "Rasalingam Kirupan", "992933666V"),
    (23, "B. Heranraj", "198924002612"),
    (24, "B. Nishanthakumar", "821314089V"),
    (25, "M. Yasotharan", "991793054V"),
    (26, "Nagaraja Vijayakumar", "198526005081"),
    (27, "Nadarasa Vasanthakumar", "199412904049"),
    (28, "Sellaiah Kirubaraj", "990573050V"),
    (29, "Murugaiah Sathusiyan", "199935110729"),
    (30, "Arunagirinathan Arunraj", "199127902579"),
    (31, "Nadesan Ravindran", "733090251V"),
    (32, "Jegadeeswaran Asath", "931182560V"),
    (33, "J. Daniel Mackenzy", "200419001344"),
    (34, "G. Nathujan", "992053569V"),
    (35, "G. Jenothan", "942323140V"),
    (36, "R. Sivalingam", "851283790V"),
    (37, "S. Sathyakumar", "860652997V"),
    (38, "K. Gopinath", "200531401346"),
    (39, "Ganesan Kumaran", "200534000979"),
    (40, "Perinbarasa Sugirthas", "200420101741"),
]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--clear-dummy", action="store_true", help="Clear sample teams/players before importing real team")
    args = parser.parse_args()

    db = init_db()
    if args.clear_dummy:
        for col in ("teams", "players", "tournaments", "team_requests", "enquiries", "registration_links", "mobile_sync_logs"):
            db[col].delete_many({})
        print("Cleared sample dummy data collections (kept users & settings).")

    team_id = "team-uthaytharagai-42"
    existing_team = db.teams.find_one({"$or": [{"id": team_id}, {"name": "Uthaytharagai"}]})
    if not existing_team:
        coords = resolve_vavuniya_coords("Vavuniya Town", "Vavuniya Public Ground")
        db.teams.insert_one({
            "id": team_id,
            "name": "Uthaytharagai",
            "code": "SPX-VAV-042",
            "shortCode": "UT",
            "accent": "#0A8442",
            "area": "Vavuniya Town",
            "ground": "Vavuniya Public Ground",
            "lat": coords["lat"],
            "lng": coords["lng"],
            "mapX": coords["mapX"],
            "mapY": coords["mapY"],
            "winRate": 0,
            "tournamentsCount": 0,
            "captain": "Balaiya Deepan",
            "captainRole": "Captain • All-Rounder",
            "manager": "Balaiya Deepan",
            "phone": "",
            "status": "Active",
            "rank": 42,
            "regDate": datetime.now().strftime("%Y-%m-%d"),
            "coverUrl": "/grounds/ground-1.svg",
            "appVerified": False,
            "verificationStatus": "Unverified",
            "verifiedPlayersCount": 0,
            "mobileTeamId": None,
            "teamSportRating": 0.0,
            "source": "board-import",
            "externalId": "42",
            "createdAt": utc_now_iso(),
        })
        print("Created Team #42: Uthaytharagai (SPX-VAV-042)")
    else:
        team_id = existing_team["id"]
        print(f"Using existing team: {existing_team['name']} ({team_id})")

    inserted = 0
    skipped = 0
    for jersey, name, raw_nic in PLAYERS_DATA:
        nic = normalize_and_validate_nic(raw_nic)
        if db.players.find_one({"nic": nic}):
            skipped += 1
            continue

        pid_num = 4200 + jersey
        pid = f"VAV-{pid_num}"
        while db.players.find_one({"id": pid}):
            pid = f"VAV-{secrets.randbelow(9000) + 1000}"

        db.players.insert_one({
            "id": pid,
            "teamId": team_id,
            "name": name,
            "role": "All-Rounder",
            "status": "Active - Playing",
            "jersey": jersey,
            "area": "Vavuniya Town",
            "nic": nic,
            "avatarUrl": f"/avatars/player-{((jersey - 1) % 8) + 1}.svg",
            "phone": "",
            "phoneNormalized": "",
            "email": "",
            "emailNormalized": "",
            "dob": "",
            "address": "Vavuniya Town",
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
            "isCaptain": jersey == 1,
            "history": [{"period": f"{datetime.now().year}–Present", "club": "Uthaytharagai", "status": "Active"}],
            "source": "board-import",
            "externalId": None,
            "createdAt": utc_now_iso(),
        })
        inserted += 1

    recalculate_team_verification(db, team_id)
    total_squad = db.players.count_documents({"teamId": team_id})
    print(f"Import complete: inserted={inserted}, skipped={skipped}, Uthaytharagai squad total={total_squad}")


if __name__ == "__main__":
    main()
