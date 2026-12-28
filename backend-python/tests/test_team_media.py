"""A club's logo and banner set in the Sportynix app show on the board, unless the board chose its own."""
from app import verification

LOGO = "https://app.example/media/team_logos/arafa.jpg"
COVER = "https://app.example/media/team_covers/arafa.jpg"


def club(api):
    return api.post("/api/teams", json={"name": "Al Arafa SC", "captain": "Salman", "phone": "0768412129"}).json()


def shown(api, team_id):
    team = next(t for t in api.get("/api/teams").json() if t["id"] == team_id)
    return team["logoUrl"], team["coverUrl"]


def test_app_pictures_show_and_follow_the_app(api, app_backend, db):
    team = club(api)
    stock = team["coverUrl"]
    app_backend.media = [{"boardTeamId": team["id"], "logoUrl": LOGO, "coverUrl": COVER}, {"boardTeamId": "gone", "logoUrl": LOGO}]
    assert shown(api, team["id"]) == (LOGO, COVER)

    app_backend.media = [{"boardTeamId": team["id"], "logoUrl": LOGO + "?v=2", "coverUrl": ""}]
    verification.sync_team_media(db)
    assert shown(api, team["id"]) == (LOGO + "?v=2", stock)  # New logo; banner removed in the app


def test_the_boards_own_picture_wins(api, app_backend, db):
    team = club(api)
    api.patch(f"/api/teams/{team['id']}", json={"logoUrl": "/uploads/board-logo.png"})
    app_backend.media = [{"boardTeamId": team["id"], "logoUrl": LOGO, "coverUrl": "javascript:alert(1)"}]
    verification.sync_team_media(db)
    assert shown(api, team["id"]) == ("/uploads/board-logo.png", team["coverUrl"])

    verification.sync_team_media(db)  # An app picture the board then replaces also stays replaced
    app_backend.media = [{"boardTeamId": team["id"], "logoUrl": LOGO, "coverUrl": COVER}]
    verification.sync_team_media(db)
    api.patch(f"/api/teams/{team['id']}", json={"coverUrl": "/uploads/board-cover.png"})
    verification.sync_team_media(db)
    assert shown(api, team["id"]) == ("/uploads/board-logo.png", "/uploads/board-cover.png")


def test_the_clubs_page_still_opens_when_the_app_is_down(api, app_backend):
    team = club(api)
    app_backend.down = True
    assert api.get("/api/teams").status_code == 200 and shown(api, team["id"])[0] == ""
