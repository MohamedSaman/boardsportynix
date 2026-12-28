import pytest

from app import verification
from app.verification import PENDING, REJECTED, UNVERIFIED, VERIFIED


def player(db, player_id):
    return db.players.find_one({"id": player_id})


def pending(api):
    response = api.get("/api/verifications")
    assert response.status_code == 200, response.text
    return response.json()


def approve(api, request):
    return api.post(f"/api/verifications/{request['id']}/approve", json={"fingerprint": request["fingerprint"]})


def verify(db, api, app_backend, created, **user):
    app_backend.match(created["id"], **user)
    verification.check_players(db)
    response = approve(api, pending(api)[0])
    assert response.status_code == 200, response.text
    return response.json()


def test_new_player_is_unverified_with_a_reason(db, add_player):
    created = add_player()
    assert created["verificationStatus"] == UNVERIFIED
    assert player(db, created["id"])["verificationReason"] == "no_account"


def test_match_waits_for_admin(db, api, app_backend, add_player):
    created = add_player()
    app_backend.match(created["id"])
    verification.check_players(db)
    saved = player(db, created["id"])
    assert (saved["verificationStatus"], saved["appVerified"], saved["mobileUserId"]) == (PENDING, False, None)

    request = pending(api)[0]
    assert request["warnings"] == []
    assert approve(api, request).json()["verificationStatus"] == VERIFIED
    saved = player(db, created["id"])
    assert (saved["appVerified"], saved["mobileUserId"], saved["verifiedBy"]) == (True, "501", "President User")
    assert pending(api) == []
    assert approve(api, request).status_code == 409


def test_player_already_in_app_matches_when_added(db, api, app_backend, monkeypatch, add_player):
    monkeypatch.setattr("app.main._next_vav_player_id", lambda _db: "VAV-7777")
    app_backend.match("VAV-7777")
    add_player()
    assert player(db, "VAV-7777")["verificationStatus"] == PENDING


def test_repeated_checks_keep_one_request(db, api, app_backend, add_player):
    app_backend.match(add_player()["id"])
    for _ in range(3):
        verification.check_players(db)
    assert db.verification_requests.count_documents({}) == 1


def test_two_checks_at_the_same_moment_keep_the_match(db, api, app_backend, add_player, monkeypatch):
    created = add_player()
    app_backend.match(created["id"])
    real = db.verification_requests.find_one_and_update
    calls = []

    def other_check_wins_first(*args, **kwargs):
        calls.append(1)
        if len(calls) == 1:  # The other check opens the request just before this one
            real(*args, **kwargs)
            raise verification.DuplicateKeyError("one_pending_per_playerId")
        return real(*args, **kwargs)

    monkeypatch.setattr(type(db.verification_requests), "find_one_and_update", lambda _self, *a, **k: other_check_wins_first(*a, **k))
    verification.check_players(db)
    saved = player(db, created["id"])
    assert (saved["verificationStatus"], saved["verificationReason"]) == (PENDING, "matched")
    assert db.verification_requests.count_documents({"status": "Pending"}) == 1


def test_no_nic_uses_board_id(db, api, app_backend, add_player):
    assert api.post("/api/players", json={"name": "X", "phone": "0771234567", "email": "a@b.lk"}).status_code == 400
    created = add_player(nic="", noNic=True)
    assert created["hasNic"] is False
    assert app_backend.lookups[0]["idType"] == "board_id"
    assert app_backend.lookups[0]["idValue"] == created["id"].replace("-", "")
    assert api.post("/api/players", json={"name": "saman perera", "noNic": True, "phone": "+94774521189",
                                          "email": "a@b.lk"}).status_code == 409


def test_invalid_nic_does_not_fall_back_to_board_id(add_player, db):
    created = add_player()
    db.players.update_one({"id": created["id"]}, {"$set": {"nic": "12345", "nicNormalized": None}})
    details = verification.lookup_details(player(db, created["id"]))
    assert (details["idType"], details["idValue"]) == ("nic", "")


def test_one_app_account_cannot_verify_two_players(db, api, app_backend, add_player):
    first, second = add_player(), add_player(nic="199912345678", phone="0711111111", name="Other Name")
    app_backend.match(first["id"])
    app_backend.match(second["id"])
    verification.check_players(db)
    assert len(pending(api)) == 1  # Blocked while the first is still waiting
    approve(api, pending(api)[0])
    verification.check_players(db)
    assert pending(api) == []
    reasons = {player(db, p["id"]).get("verificationReason") for p in (first, second)}
    assert "account_already_linked" in reasons


def test_warnings(db, api, app_backend, add_player):
    created = add_player()
    app_backend.match(created["id"], email_status="hidden_by_apple", fullName="Kamal Silva", dateOfBirth="1990-01-01")
    verification.check_players(db)
    assert pending(api)[0]["warnings"] == ["email_hidden_by_apple", "name_differs", "dob_differs"]


def test_reject_needs_reason_and_stays_rejected(db, api, app_backend, add_player):
    created = add_player()
    app_backend.match(created["id"])
    verification.check_players(db)
    url = f"/api/verifications/{pending(api)[0]['id']}/reject"
    assert api.post(url, json={"reason": " "}).status_code == 400
    assert api.post(url, json={"reason": "Wrong person"}).json()["verificationStatus"] == REJECTED

    verification.check_players(db)
    assert pending(api) == [] and player(db, created["id"])["verificationStatus"] == REJECTED

    app_backend.match(created["id"], fullName="Corrected Name")
    verification.check_players(db)
    assert len(pending(api)) == 1


def test_admin_can_reopen_a_rejection(db, api, app_backend, add_player):
    created = add_player()
    app_backend.match(created["id"])
    verification.check_players(db)
    api.post(f"/api/verifications/{pending(api)[0]['id']}/reject", json={"reason": "Unsure"})
    assert api.post(f"/api/players/{created['id']}/verify-mobile").json()["matched"] is True
    verification.check_players(db)  # The next scheduled run must not undo it
    assert player(db, created["id"])["verificationStatus"] == PENDING
    assert approve(api, pending(api)[0]).status_code == 200


def test_approve_rechecks_the_app(db, api, app_backend, add_player):
    created = add_player()
    app_backend.match(created["id"])
    verification.check_players(db)
    request = pending(api)[0]

    app_backend.down = True
    assert approve(api, request).status_code == 503
    app_backend.down = False
    app_backend.match(created["id"], fullName="Someone Else")
    assert approve(api, request).status_code == 409
    app_backend.users.clear()
    assert approve(api, pending(api)[0]).status_code == 409
    assert player(db, created["id"])["verificationStatus"] == UNVERIFIED


@pytest.mark.parametrize("change", [{"phone": "0719999999"}, {"nic": "199912345678"}, {"email": "new@gmail.com"}])
def test_correcting_details_needs_new_approval(db, api, app_backend, add_player, change):
    created = add_player()
    verify(db, api, app_backend, created)
    app_backend.users.clear()
    assert api.patch(f"/api/players/{created['id']}", json=change).json()["verificationStatus"] == UNVERIFIED
    saved = player(db, created["id"])
    assert (saved["appVerified"], saved["mobileUserId"]) == (False, None)


def test_reformatting_or_other_edits_keep_verification(db, api, app_backend, add_player):
    created = add_player()
    verify(db, api, app_backend, created)
    api.patch(f"/api/players/{created['id']}",
              json={"phone": "+94 77 452 1189", "nic": "199614501101", "email": "SAMAN@gmail.com", "jersey": 9})
    assert player(db, created["id"])["appVerified"] is True


def test_correction_cancels_open_request(db, api, app_backend, add_player):
    created = add_player()
    app_backend.match(created["id"])
    verification.check_players(db)
    app_backend.users.clear()
    api.patch(f"/api/players/{created['id']}", json={"phone": "0719999999"})
    assert pending(api) == []


def test_board_id_player_gets_a_nic(db, api, app_backend, add_player):
    created = add_player(nic="", noNic=True)
    verify(db, api, app_backend, created)
    assert player(db, created["id"])["verifiedIdType"] == "board_id"

    app_backend.users.clear()
    api.patch(f"/api/players/{created['id']}", json={"nic": "961451101V"})
    saved = player(db, created["id"])
    assert saved["appVerified"] is True and not saved["nicNormalized"]  # Still verified, NIC waiting
    assert app_backend.lookups[0]["idValue"] == "199614501101"

    app_backend.match(created["id"], mobile_id="999")
    verification.check_players(db)
    assert player(db, created["id"])["verificationReason"] == "different_account"

    app_backend.match(created["id"])
    verification.check_players(db)
    request = pending(api)[0]
    assert request["kind"] == "nic_change" and request["boardPlayer"]["idValue"] == "961451101V"
    approve(api, request)
    saved = player(db, created["id"])
    assert (saved["id"], saved["nicNormalized"], saved["verifiedIdType"], saved["nicUpgrade"]) == (
        created["id"], "199614501101", "nic", None)


def test_rejected_nic_change_keeps_player_verified(db, api, app_backend, add_player):
    created = add_player(nic="", noNic=True)
    verify(db, api, app_backend, created)
    api.patch(f"/api/players/{created['id']}", json={"nic": "961451101V"})
    api.post(f"/api/verifications/{pending(api)[0]['id']}/reject", json={"reason": "Bad NIC"})
    saved = player(db, created["id"])
    assert (saved["appVerified"], saved["nicUpgrade"], saved["nicNormalized"]) == (True, None, None)


def test_under_13(db, add_player):
    assert player(db, add_player(dob="2020-01-01")["id"])["verificationReason"] == "under_13"


def test_stats_and_deleted_account(db, api, app_backend, add_player):
    created = add_player()
    verify(db, api, app_backend, created)
    app_backend.stats[created["id"]] = {"accountExists": True, "stats": {"matches": 4, "runs": 120, "sportRate": 71.5}}
    verification.refresh_stats(db)
    assert player(db, created["id"])["runs"] == 120
    app_backend.stats[created["id"]] = {"accountExists": False, "stats": None}
    verification.refresh_stats(db)
    saved = player(db, created["id"])
    assert (saved["appAccountMissing"], saved["appVerified"], saved["runs"]) == (True, True, 120)


def test_old_verifications_go_back_to_review(db, add_player):
    created = add_player()
    db.players.update_one({"id": created["id"]}, {"$set": {"appVerified": True, "mobileUserId": "mob-1"}})
    verification.require_review_of_old_verifications(db)
    assert player(db, created["id"])["appVerified"] is False


def test_schedule_runs_once_per_interval(db, anon, app_backend):
    assert verification.run_scheduled_check(db, 15) is True
    assert verification.run_scheduled_check(db, 15) is False



# ---------------------------------------------------------------------------
# Club teams in the app
# ---------------------------------------------------------------------------
def add_club(api, db, add_player, app_backend):
    """A club with a captain and one player, both matched in the app but not approved yet."""
    team = api.post("/api/teams", json={"name": "Al Arafa SC", "captain": "Salman", "phone": "0768412129"}).json()
    captain = add_player(name="Salman", nic="980272907V", phone="0768412129", teamId=team["id"], isCaptain=True)
    member = add_player(name="Kamal", nic="951451101V", phone="0771112223", teamId=team["id"])
    app_backend.match(captain["id"], mobile_id="700")
    app_backend.match(member["id"], mobile_id="701")
    verification.check_players(db)
    return team["id"], captain, member


def approve_player(api, created):
    request = next(r for r in pending(api) if r["boardPlayer"]["id"] == created["id"])
    assert approve(api, request).status_code == 200


def test_app_team_waits_for_the_captain_then_takes_every_verified_player(db, api, app_backend, add_player):
    team_id, captain, member = add_club(api, db, add_player, app_backend)
    approve_player(api, member)
    assert app_backend.teams == {}
    assert not db.teams.find_one({"id": team_id}).get("mobileTeamId")

    approve_player(api, captain)
    assert app_backend.teams[team_id] == {"name": "Al Arafa SC", "admin": "700", "members": {"700", "701"}}
    assert db.teams.find_one({"id": team_id})["mobileTeamId"] == f"app-{team_id}"

    late = add_player(name="Nimal", nic="931451101V", phone="0773334445", teamId=team_id)
    app_backend.match(late["id"], mobile_id="702")
    verification.check_players(db)
    approve_player(api, late)
    assert app_backend.teams[team_id]["members"] == {"700", "701", "702"}


def test_app_team_is_retried_after_the_app_was_down(db, api, app_backend, add_player, monkeypatch):
    team_id, captain, _member = add_club(api, db, add_player, app_backend)
    monkeypatch.setattr(verification, "sync_app_quietly", lambda _db, _ids=None: None)  # As if the app went down
    approve_player(api, captain)
    assert app_backend.teams == {}
    assert db.teams.find_one({"id": team_id})["appTeamSyncPending"] is True

    assert verification.sync_app_teams(db) == 1
    assert app_backend.teams[team_id]["admin"] == "700"
    assert verification.sync_app_teams(db) == 0  # Nothing queued any more


def test_making_a_verified_player_captain_creates_the_app_team(db, api, app_backend, add_player):
    team_id, _captain, member = add_club(api, db, add_player, app_backend)
    approve_player(api, member)
    assert api.patch(f"/api/players/{member['id']}", json={"isCaptain": True}).status_code == 200
    assert app_backend.teams[team_id]["admin"] == "701"


# ---------------------------------------------------------------------------
# ID cards in the app and correcting a saved ID
# ---------------------------------------------------------------------------
def test_verified_player_gets_an_id_card_that_follows_edits(db, api, app_backend, add_player):
    team_id, captain, _member = add_club(api, db, add_player, app_backend)
    assert app_backend.cards == {}
    approve_player(api, captain)
    card = app_backend.cards[captain["id"]]
    assert (card["name"], card["club"], card["isCaptain"]) == ("Salman", "Al Arafa SC", True)
    assert (card["phone"], card["photo"]) == (captain["phone"], "")  # The default drawing is not sent as a photo

    photo = "data:image/jpeg;base64,AAAA"
    assert api.patch(f"/api/players/{captain['id']}", json={"avatarUrl": photo}).status_code == 200
    assert app_backend.cards[captain["id"]]["photo"] == photo

    assert api.patch(f"/api/players/{captain['id']}", json={"status": "Suspended"}).status_code == 200
    assert app_backend.cards[captain["id"]]["status"] == "Suspended"


def test_id_card_is_withdrawn_when_the_player_is_no_longer_verified(db, api, app_backend, add_player):
    created = verify(db, api, app_backend, add_player())
    verification.sync_player_cards(db)
    assert app_backend.cards[created["id"]]["name"] == "Saman Perera"

    assert api.patch(f"/api/players/{created['id']}", json={"phone": "0779998887"}).status_code == 200
    verification.sync_player_cards(db)
    assert app_backend.cards[created["id"]] is None
    assert player(db, created["id"])["appCardUserId"] is None


def test_board_corrects_the_id_saved_in_the_app(db, api, app_backend, add_player):
    created = add_player()
    response = api.post(f"/api/players/{created['id']}/verify-mobile?setAppId=true")
    assert response.status_code == 200, response.text
    sent = app_backend.corrected[0]
    assert (sent["idType"], sent["idValue"], sent["phone"]) == ("nic", "199614501101", "94774521189")


def test_a_club_queued_again_during_its_sync_is_sent_again(db, api, app_backend, add_player):
    """Two players of one club accepted at the same moment: the later one must still reach the app team."""
    team = api.post("/api/teams", json={"name": "Solid SC", "captain": "C", "phone": "0771111111"}).json()
    verification.queue_app_team(db, team["id"])
    real_call = app_backend.call

    def call_while_another_player_is_accepted(_db, endpoint, body):
        verification.queue_app_team(db, team["id"])
        return real_call(_db, endpoint, body)

    db.players.insert_one({"id": "VAV-9001", "teamId": team["id"], "appVerified": True, "mobileUserId": "1", "isCaptain": True})
    verification._call = call_while_another_player_is_accepted
    try:
        verification.sync_app_teams(db)
    finally:
        verification._call = real_call
    assert db.teams.find_one({"id": team["id"]})["appTeamSyncPending"] is True
    verification.sync_app_teams(db)
    assert db.teams.find_one({"id": team["id"]})["appTeamSyncPending"] is False
