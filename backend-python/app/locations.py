"""Vavuniya District GPS coordinates & area resolver for cricket grounds."""

from __future__ import annotations

from collections import Counter

VAVUNIYA_AREA_COORDS: list[tuple[str, str, float, float, int, int]] = [
    ("arafa nagar", "Arafa Nagar", 8.7546, 80.4852, 1080, 610),
    ("arafanagar", "Arafa Nagar", 8.7546, 80.4852, 1080, 610),
    ("sooduvanthapilavu", "Sooduventhapulavu", 8.7101, 80.4245, 720, 700),
    ("sooduventhapulavu", "Sooduventhapulavu", 8.7101, 80.4245, 720, 700),
    ("sooduvethapulavu", "Sooduventhapulavu", 8.7101, 80.4245, 720, 700),
    ("sooduvantha", "Sooduventhapulavu", 8.7101, 80.4245, 720, 700),
    ("sooduventha", "Sooduventhapulavu", 8.7101, 80.4245, 720, 700),
    ("kudiyiruppu", "Kudiyiruppu", 8.7542, 80.4926, 1030, 665),
    ("urban council", "Vavuniya Town", 8.7542, 80.4926, 1030, 665),
    ("kurumankadu", "Kurumankadu", 8.7618, 80.4835, 930, 530),
    ("nelukkulam", "Nelukkulam", 8.7582, 80.4510, 790, 645),
    ("nelukulam", "Nelukkulam", 8.7582, 80.4510, 790, 645),
    ("thandikulam", "Thandikulam", 8.7745, 80.5020, 1185, 465),
    ("cheddikulam", "Cheddikulam", 8.6615, 80.3090, 595, 755),
    ("settikulam", "Cheddikulam", 8.6615, 80.3090, 660, 680),
    ("omanthai", "Omanthai", 8.8610, 80.5060, 1350, 340),
    ("poovarasankulam", "Poovarasankulam", 8.6980, 80.5480, 1380, 720),
    ("povarsasangulam", "Poovarasankulam", 8.6980, 80.5480, 1380, 720),
    ("pampaimadu", "Pampaimadu", 8.7550, 80.4150, 840, 730),
    ("nedunkerny", "Nedunkerny", 8.9180, 80.6580, 1540, 420),
    ("pattanichoor", "Pattanichoor", 8.7510, 80.4890, 1100, 620),
    ("pattaniyoor", "Pattanichoor", 8.7510, 80.4890, 1100, 620),
    ("pattakadu", "Pattakadu", 8.7495, 80.4865, 1070, 625),
    ("paddakadu", "Pattakadu", 8.7495, 80.4865, 1070, 625),
    ("paddakkaddu", "Pattakadu", 8.7495, 80.4865, 1070, 625),
    ("rambaikulam", "Rambaikulam", 8.7490, 80.4950, 1120, 640),
    ("kovilkulam", "Kovilkulam", 8.7450, 80.5050, 1160, 660),
    ("vairavapuliyankulam", "Vairavapuliyankulam", 8.7590, 80.4980, 1140, 580),
    ("kalmadu", "Kalmadu", 8.7920, 80.4320, 860, 470),
    ("mullaikulam", "Kalmadu / Mullaikulam", 8.7880, 80.4280, 850, 480),
    ("mullaikkulam", "Kalmadu / Mullaikulam", 8.7880, 80.4280, 850, 480),
    ("sithamparapuram", "Sithamparapuram", 8.7290, 80.4610, 910, 690),
    ("sithamparanagar", "Sithamparapuram", 8.7290, 80.4610, 910, 690),
    ("poonthoddam", "Poonthoddam", 8.7650, 80.5120, 1210, 560),
    ("poonthooddam", "Poonthoddam", 8.7650, 80.5120, 1210, 560),
    ("annanagar", "Annanagar / Poonthoddam", 8.7675, 80.5160, 1225, 550),
    ("veppankulam", "Veppankulam", 8.7415, 80.4820, 1020, 650),
    ("veppenkulam", "Veppankulam", 8.7415, 80.4820, 1020, 650),
    ("vepankulam", "Veppankulam", 8.7415, 80.4820, 1020, 650),
    ("veppamkulam", "Veppankulam", 8.7415, 80.4820, 1020, 650),
    ("ganeshapuram", "Ganeshapuram", 8.7465, 80.4780, 995, 635),
    ("ganesapuram", "Ganeshapuram", 8.7465, 80.4780, 995, 635),
    ("ganeshpuram", "Ganeshapuram", 8.7465, 80.4780, 995, 635),
    ("koomankulam", "Koomankulam", 8.7380, 80.4700, 960, 665),
    ("tharanikulam", "Tharanikulam", 8.7210, 80.4880, 1050, 715),
    ("tharanikkulam", "Tharanikulam", 8.7210, 80.4880, 1050, 715),
    ("sriramapuram", "Sriramapuram", 8.7340, 80.4940, 1085, 685),
    ("maruthankulam", "Ellappar Maruthankulam", 8.7790, 80.4640, 940, 495),
    ("ellappar", "Ellappar Maruthankulam", 8.7790, 80.4640, 940, 495),
    ("ellapar", "Ellappar Maruthankulam", 8.7790, 80.4640, 940, 495),
    ("suntharapuram", "Suntharapuram", 8.7480, 80.4640, 945, 625),
    ("sundarapuram", "Suntharapuram", 8.7480, 80.4640, 945, 625),
    ("sunththarapuram", "Suntharapuram", 8.7480, 80.4640, 945, 625),
    ("sasthirikoolankulam", "Sasthirikoolankulam", 8.7520, 80.4590, 920, 615),
    ("sasthirikulankulam", "Sasthirikoolankulam", 8.7520, 80.4590, 920, 615),
    ("asikulam", "Asikulam", 8.7360, 80.4550, 880, 675),
    ("asikkulam", "Asikulam", 8.7360, 80.4550, 880, 675),
    ("mathuranagar", "Mathuranagar / Asikulam", 8.7350, 80.4520, 875, 680),
    ("mathuraanakar", "Mathuranagar / Asikulam", 8.7350, 80.4520, 875, 680),
    ("mathavuvaithakulam", "Mathavuvaithakulam", 8.7810, 80.5210, 1260, 485),
    ("mathavuvaiththakulam", "Mathavuvaithakulam", 8.7810, 80.5210, 1260, 485),
    ("katkulam", "Katkulam", 8.7260, 80.4660, 925, 705),
    ("katkuly", "Katkuly", 8.7440, 80.5140, 1200, 645),
    ("barathipuram", "Barathipuram", 8.7630, 80.4690, 965, 575),
    ("thonikkal", "Thonikkal", 8.7390, 80.5010, 1145, 670),
    ("manipuram", "Manipuram", 8.7430, 80.4680, 955, 650),
    ("manippuram", "Manipuram", 8.7430, 80.4680, 955, 650),
    ("komarasankulam", "Komarasankulam", 8.7710, 80.4430, 870, 520),
    ("nochchikkulam", "Kothandar Nochchikkulam", 8.7565, 80.4410, 845, 605),
    ("nochchikulam", "Kothandar Nochchikkulam", 8.7565, 80.4410, 845, 605),
    ("katpagapuram", "Katpagapuram", 8.7570, 80.4250, 815, 620),
    ("kaatharsinnakulam", "Kaatharsinnakulam", 8.7475, 80.5105, 1180, 635),
    ("katharsinnakulam", "Kaatharsinnakulam", 8.7475, 80.5105, 1180, 635),
    ("salambikkulam", "Salambikkulam", 8.7320, 80.4360, 770, 685),
    ("kanthapuram", "Kanthapuram", 8.7525, 80.5030, 1150, 610),
    ("sivapuram", "Sivapuram", 8.7160, 80.5140, 1210, 715),
    ("thavasikulam", "Thavasikulam", 8.7685, 80.5190, 1240, 545),
    ("puliyankulam", "Puliyankulam", 8.9580, 80.5250, 1400, 260),
    ("mahamailankulama", "Mahamailankulama", 8.7120, 80.5280, 1270, 725),
    ("vavuniya town", "Vavuniya Town", 8.7514, 80.4971, 1100, 600),
]

DEFAULT_COORDS = (8.7514, 80.4971, 1100, 600)


def infer_vavuniya_area(addresses: list[str], club_name: str = "") -> str:
    """Pick the most common recognized Vavuniya village/area across a club's squad addresses."""
    counts: Counter[str] = Counter()
    for text in [club_name, *addresses]:
        low = (text or "").lower()
        for key, label, *_ in VAVUNIYA_AREA_COORDS:
            if key in low and label != "Vavuniya Town":
                counts[label] += 1
                break
    if counts:
        return counts.most_common(1)[0][0]
    return "Vavuniya Town"


def resolve_vavuniya_coords(
    area: str = "",
    ground: str = "",
    lat: float | None = None,
    lng: float | None = None,
    map_x: int | None = None,
    map_y: int | None = None,
) -> dict[str, float | int]:
    """Return real Vavuniya GPS coordinates and canvas fallback offsets."""
    if lat is not None and lng is not None and (lat != 0 and lng != 0):
        return {
            "lat": float(lat),
            "lng": float(lng),
            "mapX": int(map_x if map_x is not None else 1100),
            "mapY": int(map_y if map_y is not None else 600),
        }

    needle = f"{area} {ground}".lower()
    for key, _label, k_lat, k_lng, k_x, k_y in VAVUNIYA_AREA_COORDS:
        if key in needle:
            return {
                "lat": k_lat,
                "lng": k_lng,
                "mapX": int(map_x if map_x is not None else k_x),
                "mapY": int(map_y if map_y is not None else k_y),
            }

    d_lat, d_lng, d_x, d_y = DEFAULT_COORDS
    return {
        "lat": d_lat,
        "lng": d_lng,
        "mapX": int(map_x if map_x is not None else d_x),
        "mapY": int(map_y if map_y is not None else d_y),
    }
