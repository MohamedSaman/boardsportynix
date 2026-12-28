"""Tournaments that clubs create in the Sportynix app wait for the board's decision."""
from app import verification


def pending(api):
    return {t["id"]: t for t in api.post("/api/tournaments/sync").json()}


def test_a_clubs_tournament_arrives_waiting_for_the_board(api, app_backend):
    app_backend.tournament()
    row = pending(api)["app-t-1"]
    assert (row["status"], row["organizerName"], row["source"]) == ("Pending Approval", "Al Arafa SC", "app")
    assert (row["format"], row["dates"]) == ("10 Overs • Softball", "Jan 10, 2027 – Jan 17, 2027")
    assert api.get("/api/tournaments").json()[0]["id"] == "app-t-1"


def test_approval_goes_to_the_app_once(api, app_backend):
    app_backend.tournament()
    pending(api)
    for _ in range(2):  # A double click
        row = api.post("/api/tournaments/app-t-1/approve").json()
    assert (row["status"], row["stage"], row["decidedBy"]) == ("Ongoing", "Applications Open", "President User")
    assert app_backend.announcements == ["t-1"]
    refused = api.post("/api/tournaments/app-t-1/reject", json={"note": "Changed our mind"})
    assert refused.status_code == 400 and "already approved" in refused.json()["detail"]


def test_rejection_needs_a_reason(api, app_backend):
    app_backend.tournament()
    pending(api)
    assert api.post("/api/tournaments/app-t-1/reject", json={"note": " "}).status_code == 400
    row = api.post("/api/tournaments/app-t-1/reject", json={"note": "Ground is booked"}).json()
    assert (row["status"], row["approvalNote"]) == ("Rejected", "Ground is booked")
    assert app_backend.announcements == []


def test_only_roles_that_manage_tournaments_decide(api, anon, login, app_backend):
    app_backend.tournament()
    pending(api)
    anon.headers.update(login("Viewer"))
    assert anon.post("/api/tournaments/app-t-1/approve").status_code == 403
    assert app_backend.tournaments["t-1"]["approvalStatus"] == "pending"


def test_progress_and_teams_follow_the_app(api, app_backend, db):
    db.teams.insert_one({"id": "team-rafa", "name": "Rafa CC"})
    app_backend.tournament(approvalStatus="approved", status="ongoing", matchesTotal=4, matchesCompleted=2, applications=[
        {"boardTeamId": "team-rafa", "teamName": "Rafa CC", "status": "finalized"},
        {"boardTeamId": None, "teamName": "Waiting XI", "status": "pending"},
    ])
    row = pending(api)["app-t-1"]
    assert (row["stage"], row["progress"], row["teamsCount"], row["applicationsWaiting"]) == ("Matches Running", 68, 1, 1)
    assert row["participatingIds"] == ["team-rafa"]
    # The app owns it: the board cannot type over it, but it records the prizes
    assert api.patch("/api/tournaments/app-t-1", json={"status": "Completed"}).status_code == 400
    assert api.patch("/api/tournaments/app-t-1", json={"prizePool": "LKR 100,000", "status": "Completed"}).status_code == 400
    saved = api.patch("/api/tournaments/app-t-1", json={"prizePool": "LKR 100,000", "prizeNotes": "Runner-up LKR 40,000"}).json()
    assert (saved["prizePool"], saved["status"]) == ("LKR 100,000", "Ongoing")
    assert pending(api)["app-t-1"]["prizeNotes"] == "Runner-up LKR 40,000"  # Kept when the app is read again

    app_backend.tournaments["t-1"].update({"status": "completed", "champion": "Rafa CC"})
    row = pending(api)["app-t-1"]
    assert (row["status"], row["champion"], row["progress"]) == ("Completed", "Rafa CC", 100)


def test_a_tournament_deleted_in_the_app_disappears(api, app_backend):
    app_backend.tournament()
    own = api.post("/api/tournaments", json={"name": "Board Cup"}).json()
    assert len(pending(api)) == 2
    app_backend.tournaments.clear()
    assert list(pending(api)) == [own["id"]]


def test_app_down_keeps_what_the_board_has(api, app_backend):
    app_backend.tournament()
    pending(api)
    app_backend.down = True
    assert api.post("/api/tournaments/sync").status_code == 503
    assert api.post("/api/tournaments/app-t-1/approve").status_code == 503
    assert api.get("/api/tournaments").json()[0]["status"] == "Pending Approval"


def test_full_details_are_read_live_from_the_app(api, app_backend):
    app_backend.tournament()
    pending(api)
    app_backend.tournaments["t-1"].update({"approvalStatus": "approved", "status": "ongoing"})
    app_backend.details = {
        "teams": [{"teamName": "Rafa CC", "status": "finalized", "players": [{"name": "Kamal", "boardPlayerId": "VAV-1002"}]}],
        "matches": [{"id": "m1", "stage": "Final", "team1": {"name": "Al Arafa SC", "score": "82/4 (10.0)"}, "team2": None}],
        "awards": {"ranking": [{"name": "Salman", "points": 105}]},
    }
    body = api.get("/api/tournaments/app-t-1/details").json()
    assert body["teams"][0]["players"][0]["boardPlayerId"] == "VAV-1002"
    assert (body["matches"][0]["stage"], body["openSlots"]) == ("Final", 3)
    assert body["awards"]["ranking"][0]["points"] == 105
    assert body["tournament"]["stage"] == "Matches Running"  # The card catches up too

    own = api.post("/api/tournaments", json={"name": "Board Cup"}).json()
    plain = api.get(f"/api/tournaments/{own['id']}/details").json()
    assert (plain["teams"], plain["matches"], plain["awards"]) == ([], [], None)
    assert api.get("/api/tournaments/nope/details").status_code == 404


def test_scorecard_players_get_fresh_profile_figures(api, app_backend, db, monkeypatch):
    app_backend.tournament()
    pending(api)
    app_backend.details = {
        "teams": [], "awards": None,
        "matches": [{"id": "m1", "innings": [{"batters": [{"boardPlayerId": "VAV-1"}, {"boardPlayerId": None}], "bowlers": [{"boardPlayerId": "VAV-2"}]}]}],
    }
    asked = []
    monkeypatch.setattr(verification, "refresh_stats", lambda _db, ids: asked.append(ids))
    body = api.get("/api/tournaments/app-t-1/details").json()
    assert asked == [["VAV-1", "VAV-2"]] and body["matches"][0]["innings"][0]["bowlers"]

    def down(_db, _ids):
        raise verification.SyncError("down")
    monkeypatch.setattr(verification, "refresh_stats", down)
    assert api.get("/api/tournaments/app-t-1/details").status_code == 200  # The page still opens
