"""Vavuniya District GPS coordinates & area resolver for cricket grounds."""

from __future__ import annotations

VAVUNIYA_AREA_COORDS: list[tuple[str, float, float, int, int]] = [
    ("arafa nagar", 8.7546, 80.4852, 1080, 610),
    ("arafanagar", 8.7546, 80.4852, 1080, 610),
    ("sooduvanthapilavu", 8.7101, 80.4245, 720, 700),
    ("sooduvantha", 8.7101, 80.4245, 720, 700),
    ("kudiyiruppu", 8.7542, 80.4926, 1030, 665),
    ("urban council", 8.7542, 80.4926, 1030, 665),
    ("kurumankadu", 8.7618, 80.4835, 930, 530),
    ("nelukkulam", 8.7582, 80.4510, 790, 645),
    ("thandikulam", 8.7745, 80.5020, 1185, 465),
    ("cheddikulam", 8.6615, 80.3090, 595, 755),
    ("settikulam", 8.6615, 80.3090, 660, 680),
    ("omanthai", 8.8610, 80.5060, 1350, 340),
    ("poovarasankulam", 8.6980, 80.5480, 1380, 720),
    ("pampaimadu", 8.7550, 80.4150, 840, 730),
    ("nedunkerny", 8.9180, 80.6580, 1540, 420),
    ("pattaniyoor", 8.7510, 80.4890, 1100, 620),
    ("rambaikulam", 8.7490, 80.4950, 1120, 640),
    ("kovilkulam", 8.7450, 80.5050, 1160, 660),
    ("vairavapuliyankulam", 8.7590, 80.4980, 1140, 580),
    ("vavuniya town", 8.7514, 80.4971, 1100, 600),
]

DEFAULT_COORDS = (8.7514, 80.4971, 1100, 600)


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
    for key, k_lat, k_lng, k_x, k_y in VAVUNIYA_AREA_COORDS:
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
