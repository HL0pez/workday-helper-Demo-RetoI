import re
import unicodedata
from pathlib import Path

import pytest

pytestmark = pytest.mark.stage(2)

GUIDELINES = Path(__file__).resolve().parents[2] / "docs" / "ux-guidelines.md"

REQUIRED_SECTIONS = [
    ("tono", "voz", "lenguaje", "microcopy", "textos"),
    ("fuente",),
    ("error",),
    ("accesib",),
]


def normalize(text):
    decomposed = unicodedata.normalize("NFD", text.lower())
    return "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")


def read_guidelines():
    assert GUIDELINES.is_file(), "falta docs/ux-guidelines.md"
    return GUIDELINES.read_text(encoding="utf-8")


def headings(text):
    return [normalize(m.group(1)) for m in re.finditer(r"^#{2,3}\s+(.+)$", text, re.MULTILINE)]


def test_ac_2_8_guidelines_file_exists_and_has_title():
    text = read_guidelines()
    assert re.search(r"^#\s+\S", text, re.MULTILINE)


@pytest.mark.parametrize("alternatives", REQUIRED_SECTIONS, ids=lambda a: a[0])
def test_ac_2_8_guidelines_have_minimum_sections(alternatives):
    found = headings(read_guidelines())
    assert any(any(word in heading for word in alternatives) for heading in found), found


def test_ac_2_8_guidelines_mention_fictitious_label():
    assert "ejemplo ficticio" in normalize(read_guidelines())


def test_ac_2_8_guidelines_state_rioplatense_spanish():
    assert "rioplatense" in normalize(read_guidelines())
