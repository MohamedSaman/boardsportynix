import pytest

from app.helpers import normalize_nic_sl
from app.identity import normalize_board_id, normalize_nic, normalize_phone, parse_identity

# Same vectors as indoor_booking/users/tests_board_sync.py
PHONES = {
    "0774521189": "94774521189",
    "774521189": "94774521189",
    "+94 77 452 1189": "94774521189",
    "077-452-1189": "94774521189",
    "0094774521189": "94774521189",
    "+94 (0)77 452 1189": "94774521189",
    "774521189.0": "94774521189",
    "+44 7479 357904": "447479357904",
    "": "",
}
NICS = {
    "961451101V": "199614501101",
    "961451101v": "199614501101",
    "96145 1101 V": "199614501101",
    "961451101": "199614501101",
    "199614501101": "199614501101",
    "1996-1450-1101": "199614501101",
    "199614501101V": "199614501101",
    "12345": "",
    "": "",
}
BOARD_IDS = {"VAV-1001": "VAV1001", "vav 1001": "VAV1001", "VAV1001": "VAV1001", "VAVUNIYA": "", "1001": ""}


@pytest.mark.parametrize("func,vectors", [(normalize_phone, PHONES), (normalize_nic, NICS), (normalize_board_id, BOARD_IDS)])
def test_vectors(func, vectors):
    assert {raw: func(raw) for raw in vectors} == vectors


def test_board_cleaning_agrees_with_shared_rules():
    assert {raw: normalize_nic_sl(raw)[1] or "" for raw in NICS} == NICS


def test_type_detection():
    assert parse_identity("961451101V") == ("nic", "199614501101")
    assert parse_identity("vav-1001") == ("board_id", "VAV1001")
    assert parse_identity("hello") == ("", "")
