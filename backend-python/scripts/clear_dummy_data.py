"""
Cleanly remove seeded dummy/sample records from the Sportynix MongoDB database.

Default mode removes only known sample demo documents (seeded by _seed_initial_data)
while preserving all real clubs, players, tournaments, board users, and settings.
Pass --all-clubs to wipe ALL clubs, players, tournaments, requests, enquiries, and links
while still keeping Board users, sessions, and system settings intact.
"""
from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from pymongo import MongoClient

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")

DUMMY_TEAM_IDS = [
    "team-rafa",
    "team-strikers",
    "team-kurumankadu",
    "team-nelukkulam",
    "team-thandikulam",
    "team-cheddikulam",
    "team-omanthai",
    "team-poovarasankulam",
    "team-arafanagar",
    "team-sooduvanthapilavu",
]
DUMMY_TOURNAMENT_IDS = ["trn-101", "trn-102", "trn-103", "trn-104", "trn-105"]
DUMMY_REQUEST_IDS = ["req-01", "req-02", "req-03"]
DUMMY_ENQUIRY_IDS = ["enq-01", "enq-02", "enq-03", "enq-04"]
DUMMY_LINK_IDS = ["lnk-team-01", "lnk-open-01", "lnk-member-01"]


def main() -> int:
    parser = argparse.ArgumentParser(description="Clear dummy sample data from Sportynix MongoDB.")
    parser.add_argument(
        "--all-clubs",
        action="store_true",
        help="Wipe ALL clubs, players, tournaments, requests, enquiries, and links (keeps Board users & settings).",
    )
    args = parser.parse_args()

    uri = os.getenv("MONGODB_URI", "mongodb://127.0.0.1:27017/sportynix")
    db_name = os.getenv("MONGODB_DB_NAME", "sportynix")
    client = MongoClient(uri, serverSelectionTimeoutMS=5000)
    db = client[db_name]

    if args.all_clubs:
        deleted = {
            "teams": db.teams.delete_many({}).deleted_count,
            "players": db.players.delete_many({}).deleted_count,
            "tournaments": db.tournaments.delete_many({}).deleted_count,
            "requests": db.team_requests.delete_many({}).deleted_count,
            "enquiries": db.enquiries.delete_many({}).deleted_count,
            "links": db.registration_links.delete_many({}).deleted_count,
        }
    else:
        deleted = {
            "teams": db.teams.delete_many({"id": {"$in": DUMMY_TEAM_IDS}}).deleted_count,
            "players": db.players.delete_many({"teamId": {"$in": DUMMY_TEAM_IDS}}).deleted_count,
            "tournaments": db.tournaments.delete_many({"id": {"$in": DUMMY_TOURNAMENT_IDS}}).deleted_count,
            "requests": db.team_requests.delete_many({"id": {"$in": DUMMY_REQUEST_IDS}}).deleted_count,
            "enquiries": db.enquiries.delete_many({"id": {"$in": DUMMY_ENQUIRY_IDS}}).deleted_count,
            "links": db.registration_links.delete_many({"id": {"$in": DUMMY_LINK_IDS}}).deleted_count,
        }

    remaining = {
        "teams": db.teams.count_documents({}),
        "players": db.players.count_documents({}),
        "tournaments": db.tournaments.count_documents({}),
        "requests": db.team_requests.count_documents({}),
        "enquiries": db.enquiries.count_documents({}),
        "links": db.registration_links.count_documents({}),
        "users": db.users.count_documents({}),
    }

    print(f"DELETED: {deleted}")
    print(f"REMAINING ({db_name}): {remaining}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
