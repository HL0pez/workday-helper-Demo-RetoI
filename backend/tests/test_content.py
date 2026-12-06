import json
import unicodedata

import pytest

pytestmark = pytest.mark.stage(2)

SOURCE_KEYS = {"title", "url", "excerpt", "is_example"}
TOPIC_KEYS = {"id", "keywords", "answer", "sources"}


def normalize(text):
    decomposed = unicodedata.normalize("NFD", text.lower())
    return "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")


@pytest.fixture
def content():
    from app import content as module

    return module


def assert_text(value):
    assert isinstance(value, str)
    assert value.strip() != ""


@pytest.mark.parametrize("name", ["CAPABILITIES", "LIMITATIONS", "EXAMPLES"])
def test_ac_2_7_text_lists_are_non_empty_lists_of_strings(content, name):
    values = getattr(content, name)
    assert isinstance(values, list)
    assert len(values) > 0
    for value in values:
        assert_text(value)
    assert len(set(values)) == len(values)


@pytest.mark.parametrize("name", ["DISCLAIMER", "FALLBACK_ANSWER"])
def test_ac_2_7_texts_are_non_empty_strings(content, name):
    assert_text(getattr(content, name))


def test_ac_2_7_topics_have_exact_shape(content):
    assert isinstance(content.TOPICS, list)
    assert len(content.TOPICS) > 0
    for topic in content.TOPICS:
        assert isinstance(topic, dict)
        assert set(topic) == TOPIC_KEYS
        assert_text(topic["id"])
        assert_text(topic["answer"])
        assert isinstance(topic["keywords"], list)
        assert len(topic["keywords"]) > 0
        assert isinstance(topic["sources"], list)
        assert len(topic["sources"]) > 0


def test_ac_2_7_topic_ids_are_unique(content):
    ids = [topic["id"] for topic in content.TOPICS]
    assert len(set(ids)) == len(ids)


def test_ac_2_7_keywords_are_lowercase_without_accents(content):
    for topic in content.TOPICS:
        for keyword in topic["keywords"]:
            assert_text(keyword)
            assert keyword == keyword.strip()
            assert keyword == normalize(keyword), f"{topic['id']}: {keyword!r}"


def test_ac_2_7_keywords_are_not_repeated_across_topics(content):
    seen = {}
    for topic in content.TOPICS:
        for keyword in topic["keywords"]:
            assert keyword not in seen, f"{keyword!r} en {seen.get(keyword)} y {topic['id']}"
            seen[keyword] = topic["id"]


def test_ac_2_7_sources_have_exact_contract_shape(content):
    for topic in content.TOPICS:
        for source in topic["sources"]:
            assert isinstance(source, dict)
            assert set(source) == SOURCE_KEYS
            assert_text(source["title"])
            assert_text(source["excerpt"])
            assert source["url"] is None
            assert source["is_example"] is True


def test_ac_2_7_source_titles_say_they_are_fictitious(content):
    for topic in content.TOPICS:
        for source in topic["sources"]:
            assert "ficticio" in normalize(source["title"]), source["title"]


def test_ac_2_7_each_example_contains_a_keyword(content):
    keywords = [keyword for topic in content.TOPICS for keyword in topic["keywords"]]
    for example in content.EXAMPLES:
        text = normalize(example)
        assert any(keyword in text for keyword in keywords), example


def test_ac_2_7_content_is_json_serializable(content):
    payload = {
        "capabilities": content.CAPABILITIES,
        "limitations": content.LIMITATIONS,
        "examples": content.EXAMPLES,
        "disclaimer": content.DISCLAIMER,
        "topics": content.TOPICS,
        "fallback": content.FALLBACK_ANSWER,
    }
    assert json.loads(json.dumps(payload, ensure_ascii=False)) == payload
