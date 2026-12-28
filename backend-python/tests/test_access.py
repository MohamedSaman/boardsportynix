import pytest

from app import verification

READS = ["teams", "teams/x", "players", "tournaments", "requests", "links", "enquiries", "settings/config",
         "imports/issues", "imports/batches", "mobile-sync/config", "verifications", "users"]


@pytest.mark.parametrize("path", READS)
def test_reads_need_login(anon, path):
    assert anon.get(f"/api/{path}").status_code == 401


def test_only_approvers_can_review(anon, login):
    assert anon.get("/api/verifications", headers=login("Secretary")).status_code == 200
    for role in ("Treasurer", "Club Coordinator", "Tester"):
        headers = login(role)
        assert anon.get("/api/verifications", headers=headers).status_code == 403
        assert anon.post("/api/verifications/x/approve", json={}, headers=headers).status_code == 403


def test_secrets_are_never_returned(api):
    response = api.put("/api/mobile-sync/config", json={"apiKey": "SECRET1", "webhookSecret": "SECRET2"})
    assert response.json()["config"]["hasApiKey"] is True
    assert "SECRET" not in response.text + api.get("/api/mobile-sync/config").text


def test_webhook_is_closed_without_a_secret_and_cannot_verify(db, api, add_player):
    created = add_player()
    event = {"entityType": "verify_player", "records": [{"phone": "0774521189", "email": "saman@gmail.com", "mobileUserId": "1"}]}
    assert api.post("/api/mobile-sync/webhook", json=event).status_code == 401
    api.put("/api/mobile-sync/config", json={"webhookSecret": "s3cret"})
    assert api.post("/api/mobile-sync/webhook", json=event, headers={"x-sportynix-secret": "s3cret"}).status_code == 200
    assert db.players.find_one({"id": created["id"]})["appVerified"] is False


@pytest.mark.parametrize("path", ["/%2e%2e/%2e%2e/backend-python/requirements.txt", "//etc/hosts"])
def test_static_files_cannot_escape(anon, path):
    response = anon.get(path)
    assert "fastapi" not in response.text and "localhost" not in response.text


@pytest.fixture
def member_link(api, db):
    team = api.post("/api/teams", json={"name": "Rafa CC", "captain": "C", "phone": "0771111111"}).json()
    return team["memberInviteLink"]["token"], team


def test_public_registration(anon, db, member_link):
    token, team = member_link
    anon.headers.pop("x-board-token")
    page = anon.get(f"/api/public/links/{token}").json()
    assert "phone" not in page["team"]
    body = {"name": "Nimal", "phone": "0772222222", "email": "n@gmail.com", "nic": "199912345678"}
    response = anon.post(f"/api/public/links/{token}/submit", json=body)
    assert response.status_code == 201, response.text
    repeat = anon.post(f"/api/public/links/{token}/submit", json=body)
    assert repeat.status_code == 409 and "Nimal" not in repeat.text

    young = anon.post(f"/api/public/links/{token}/submit",
                      json={"name": "Kid", "phone": "0773333333", "email": "k@gmail.com", "noNic": True})
    assert young.status_code == 201 and young.json()["player"]["id"] in young.json()["message"]


def test_bulk_import_without_nic(api, member_link):
    _token, team = member_link
    rows = [{"name": "A One", "nic": "199912345678"}, {"name": "B Two", "noNic": True}, {"name": "C Three"}]
    result = api.post(f"/api/teams/{team['id']}/bulk-players", json={"players": rows}).json()
    assert (result["inserted"], result["skippedCount"]) == (2, 1)


@pytest.mark.parametrize("url,allowed", [("http://api.example.com", False), ("https://api.example.com/api", True)])
def test_api_key_only_travels_over_https(db, monkeypatch, url, allowed):
    seen = []

    def fake_open(request, timeout):
        seen.append(request.full_url)
        raise OSError

    monkeypatch.setenv("MOBILE_API_URL", url)
    monkeypatch.setenv("MOBILE_API_KEY", "k")
    monkeypatch.setattr(verification.urllib.request, "urlopen", fake_open)
    with pytest.raises(verification.SyncError):
        verification._post(db, "match", [{}])
    assert seen == (["https://api.example.com/api/board-sync/match/"] if allowed else [])


def test_unverified_player_can_be_deleted(db, api, add_player, app_backend):
    team = api.post("/api/teams", json={"name": "Rafa CC", "captain": "C", "phone": "0771111111"}).json()
    player = add_player(teamId=team["id"])
    app_backend.match(player["id"])
    api.post("/api/verifications/check")
    assert db.verification_requests.count_documents({"playerId": player["id"], "status": "Pending"}) == 1
    assert api.delete(f"/api/players/{player['id']}").status_code == 200
    assert not db.players.find_one({"id": player["id"]})
    assert db.verification_requests.count_documents({"playerId": player["id"]}) == 0
    assert db.teams.find_one({"id": team["id"]})["registeredPlayersCount"] == 0
    assert db.deleted_players.find_one({"id": player["id"]})["deletedBy"] == "President User"
    assert api.delete(f"/api/players/{player['id']}").status_code == 404
    add_player()  # the same NIC can be registered again


def test_verified_player_cannot_be_deleted(db, api, add_player):
    player = add_player()
    db.players.update_one({"id": player["id"]}, {"$set": {"appVerified": True}})
    assert api.delete(f"/api/players/{player['id']}").status_code == 409
    assert db.players.find_one({"id": player["id"]})
    assert db.deleted_players.count_documents({}) == 0


def test_delete_needs_player_permission(anon, login, add_player):
    player = add_player()
    anon.headers.pop("x-board-token")
    assert anon.delete(f"/api/players/{player['id']}").status_code == 401
    assert anon.delete(f"/api/players/{player['id']}", headers=login("Tester")).status_code == 403
