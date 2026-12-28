"""Leave, remove and join requests of a club's app team wait for the board's final decision."""


def club(db, team_id="team-arafa", name="Al Arafa SC"):
    db.teams.insert_one({"id": team_id, "name": name})


def verified(db, team_id="team-arafa", player_id="VAV-1", mobile_id="501"):
    db.players.insert_one({"id": player_id, "name": "Saman Perera", "teamId": team_id, "appVerified": True,
                           "mobileUserId": mobile_id, "role": "Batter",
                           "history": [{"period": "2026–Present", "club": "Al Arafa SC", "status": "Active"}]})


def test_the_board_sees_who_asks_and_why(api, app_backend, db):
    club(db)
    verified(db)
    app_backend.change()
    row = api.get("/api/team-changes").json()["pending"][0]
    assert (row["kind"], row["reason"], row["teamName"], row["playerId"], row["registered"]) == (
        "leave", "Moving to Colombo", "Al Arafa SC", "VAV-1", True)


def test_approving_a_leave_takes_the_player_out_of_the_club(api, app_backend, db):
    club(db)
    verified(db)
    app_backend.change()
    for _ in range(2):  # A double click
        result = api.post("/api/team-changes/7/approve").json()
    assert (result["request"]["status"], result["request"]["decidedBy"]) == ("approved", "President User")
    player = db.players.find_one({"id": "VAV-1"})
    assert player["teamId"] is None
    assert [h["status"] for h in player["history"]] == ["Active", "Left"]
    assert api.get("/api/team-changes").json()["pending"] == []


def test_rejecting_needs_a_reason_and_changes_nothing(api, app_backend, db):
    club(db)
    verified(db)
    app_backend.change(kind="remove", reason="Missed practice")
    assert api.post("/api/team-changes/7/reject", json={"note": " "}).status_code == 400
    result = api.post("/api/team-changes/7/reject", json={"note": "Not a good reason"}).json()
    assert (result["request"]["status"], result["request"]["note"]) == ("rejected", "Not a good reason")
    assert db.players.find_one({"id": "VAV-1"})["teamId"] == "team-arafa"


def test_approving_a_join_from_another_club_is_a_transfer(api, app_backend, db):
    club(db)
    club(db, "team-solid", "Solid SC")
    verified(db, team_id="team-solid")
    app_backend.change(kind="join", reason="", currentBoardTeamIds=["team-solid"])
    row = api.get("/api/team-changes").json()["pending"][0]
    assert (row["fromTeams"], row["boardClub"]) == (["Solid SC"], "Solid SC")
    api.post("/api/team-changes/7/approve")
    player = db.players.find_one({"id": "VAV-1"})
    assert player["teamId"] == "team-arafa"
    assert [(h["club"], h["status"]) for h in player["history"]][:2] == [("Al Arafa SC", "Active"), ("Al Arafa SC", "Transferred")]


def test_a_join_by_an_account_the_board_has_not_verified_is_marked(api, app_backend, db):
    club(db)
    app_backend.change(kind="join", reason="", mobileUserId="999")
    row = api.get("/api/team-changes").json()["pending"][0]
    assert (row["registered"], row["playerId"], row["playerName"]) == (False, None, "Saman Perera")
    assert api.post("/api/team-changes/7/approve").json()["movedPlayerId"] is None


def test_only_roles_that_manage_players_decide(anon, login, app_backend, db):
    club(db)
    app_backend.change()
    anon.headers.update(login("Viewer"))
    assert anon.post("/api/team-changes/7/approve").status_code == 403
    assert app_backend.changes["7"]["status"] == "pending_board"


def test_a_request_the_app_no_longer_has(api, app_backend):
    assert api.post("/api/team-changes/404/approve").status_code == 400
