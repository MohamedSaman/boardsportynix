"""Import and clean sportynix.xlsx (all Vavuniya clubs & players) into MongoDB sportynix.

Usage:
  backend-python/.venv/bin/python backend-python/scripts/import_sportynix_excel.py
  backend-python/.venv/bin/python backend-python/scripts/import_sportynix_excel.py --excel /path/to/sportynix.xlsx --export-cleaned /path/to/sportynix_cleaned.xlsx
  backend-python/.venv/bin/python backend-python/scripts/import_sportynix_excel.py --dry-run
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BASE_DIR.parent
sys.path.insert(0, str(BASE_DIR))

from app.db import init_db
from app.excel_importer import commit_excel_import, export_cleaned_workbook, parse_and_clean_excel


def main() -> None:
    parser = argparse.ArgumentParser(description="Clean and import Sportynix Excel roster into MongoDB.")
    parser.add_argument(
        "--excel",
        type=Path,
        default=ROOT_DIR / "sportynix.xlsx",
        help="Path to input .xlsx file (default: boardsportynix/sportynix.xlsx)",
    )
    parser.add_argument(
        "--export-cleaned",
        type=Path,
        default=ROOT_DIR / "sportynix_cleaned.xlsx",
        help="Path to write cleaned multi-sheet Excel workbook",
    )
    parser.add_argument("--dry-run", action="store_true", help="Parse and clean only without writing to MongoDB")
    parser.add_argument("--clear-existing", action="store_true", help="Clear existing teams/players/import queues before import")
    args = parser.parse_args()

    if not args.excel.is_file():
        print(f"ERROR: Excel file not found: {args.excel}", file=sys.stderr)
        sys.exit(1)

    raw_bytes = args.excel.read_bytes()
    parsed = parse_and_clean_excel(raw_bytes, file_name=args.excel.name)

    print("=== EXCEL CLEAN & AUDIT SUMMARY ===")
    print(json.dumps({
        "fileName": parsed["fileName"],
        "totalRows": parsed["totalRows"],
        "teamsCount": parsed["teamsCount"],
        "cleanPlayersCount": parsed["cleanPlayersCount"],
        "duplicatesArchivedCount": parsed["duplicatesArchivedCount"],
        "openIssuesCount": parsed["openIssuesCount"],
        "autoFixes": parsed["autoFixes"],
        "issueBreakdown": parsed["issueBreakdown"],
    }, indent=2))

    if not args.dry_run:
        db = init_db()
        if args.clear_existing:
            for col in ("teams", "players", "import_batches", "import_review_queue"):
                db[col].delete_many({})
            print("Cleared existing teams, players, import_batches, and import_review_queue.")
        result = commit_excel_import(db, parsed, uploaded_by="CLI Import Script")
        print("\n=== MONGODB IMPORT COMMITTED ===")
        print(json.dumps(result, indent=2))

    if args.export_cleaned:
        out = export_cleaned_workbook(parsed, args.export_cleaned)
        print(f"\nExported cleaned Excel workbook to: {out}")


if __name__ == "__main__":
    main()
