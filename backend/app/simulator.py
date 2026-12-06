import re
import unicodedata
from dataclasses import dataclass, field

from app import content


@dataclass(frozen=True)
class SimulatedReply:
    text: str
    sources: list[dict] = field(default_factory=list)


def normalize(text: str) -> str:
    decomposed = unicodedata.normalize("NFD", text.lower())
    return "".join(char for char in decomposed if unicodedata.category(char) != "Mn")


def _matches(keyword: str, normalized_text: str) -> bool:
    pattern = r"(?<!\w)" + re.escape(normalize(keyword)) + r"(?!\w)"
    return re.search(pattern, normalized_text) is not None


def simulate(text: str) -> SimulatedReply:
    normalized_text = normalize(text)
    for topic in content.TOPICS:
        if any(_matches(keyword, normalized_text) for keyword in topic["keywords"]):
            return SimulatedReply(
                text=topic["answer"],
                sources=[dict(source) for source in topic["sources"]],
            )
    return SimulatedReply(text=content.FALLBACK_ANSWER, sources=[])


def split_into_chunks(text: str) -> list[str]:
    chunks = re.findall(r"\s*\S+\s*", text)
    return chunks or [text]
