"""Canonical forms of the identifiers shared with the Sportynix app backend.

The app backend (indoor_booking/users/identity.py) must normalize values
exactly the same way, otherwise genuine players stop matching. Both projects run
the same test vectors: change the two files and the vectors together.
"""

import re
import unicodedata

ID_TYPE_NIC = 'nic'
ID_TYPE_BOARD = 'board_id'


def _clean(raw):
    return unicodedata.normalize('NFKC', str(raw or '')).strip()


def normalize_email(raw):
    return _clean(raw).lower()


def normalize_phone(raw):
    """Digits only, with Sri Lankan numbers as 947XXXXXXXX. '' when empty."""
    text = _clean(raw)
    if re.fullmatch(r'\d{9,11}\.\d+', text):  # Excel float such as 775825094.0
        text = text.split('.', 1)[0]
    digits = re.sub(r'[^0-9]', '', text)
    if digits.startswith('00'):
        digits = digits[2:]
    if digits.startswith('940') and len(digits) == 12:  # +94 (0)77 ...
        digits = '94' + digits[3:]
    elif digits.startswith('0') and len(digits) == 10:
        digits = '94' + digits[1:]
    elif len(digits) == 9 and digits.startswith('7'):
        digits = '94' + digits
    return digits


def normalize_nic(raw):
    """12-digit NIC, converting old 9-digit + V/X numbers. '' when invalid."""
    text = re.sub(r'[\s\-.]+', '', _clean(raw)).upper()
    if re.fullmatch(r'[0-9]{9}[VX]?', text):
        return '19' + text[:5] + '0' + text[5:9]
    match = re.fullmatch(r'([0-9]{12})[VX]?', text)
    return match.group(1) if match else ''


def normalize_board_id(raw):
    """VAV-1001, 'vav 1001' and 'VAV1001' all become VAV1001. '' when invalid."""
    text = re.sub(r'[^A-Z0-9]', '', _clean(raw).upper())
    if re.fullmatch(r'[A-Z]{2,6}[A-Z0-9]{3,24}', text) and re.search(r'[0-9]', text):
        return text
    return ''


def parse_identity(raw):
    """Return (id_type, normalized) for a NIC or Board ID, or ('', '')."""
    nic = normalize_nic(raw)
    if nic:
        return ID_TYPE_NIC, nic
    board_id = normalize_board_id(raw)
    if board_id:
        return ID_TYPE_BOARD, board_id
    return '', ''
