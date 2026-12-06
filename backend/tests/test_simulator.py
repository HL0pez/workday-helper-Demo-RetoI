import pytest

from app import content

pytestmark = pytest.mark.stage(4)

FALLBACK_INPUTS = ["¿Qué hora es en Tokio?", "Hola", "Necesito ayuda con la impresora"]


def topic(topic_id):
    return next(item for item in content.TOPICS if item["id"] == topic_id)


def assert_reply_is_topic(reply, topic_id):
    expected = topic(topic_id)
    assert reply.text == expected["answer"]
    assert reply.sources == expected["sources"]


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("VACACIONES", "vacaciones"),
        ("VACACIÓNES", "vacaciones"),
        ("Liquidación", "liquidacion"),
        ("ÁÉÍÓÚ áéíóú Üü", "aeiou aeiou uu"),
        ("Días Libres", "dias libres"),
    ],
)
def test_ac_4_4_normalize_lowercases_and_removes_accents(raw, expected):
    from app.simulator import normalize

    assert normalize(raw) == expected


def test_ac_4_4_normalize_accepts_enie_as_n_or_enie():
    from app.simulator import normalize

    assert normalize("ÑANDÚ") in ("nandu", "ñandu")


@pytest.mark.parametrize(
    ("raw", "topic_id"),
    [
        ("VACACIÓNES", "vacation_request"),
        ("¿CÓMO PIDO VACACIONES?", "vacation_request"),
        ("Quiero ver mi liquidación", "payslip"),
        ("Quiero tomarme unos Días Libres", "vacation_request"),
        ("Necesito cambiar mi DIRECCIÓN", "personal_data_update"),
        ("¿Cómo cargo un certificado médico?", "sick_leave"),
        ("Tengo que rendir unos viáticos", "expense_report"),
    ],
)
def test_ac_4_4_matching_ignores_case_and_accents(raw, topic_id):
    from app.simulator import simulate

    assert_reply_is_topic(simulate(raw), topic_id)


@pytest.mark.parametrize(
    ("raw", "topic_id"),
    [
        ("Sueldo: ¿dónde lo veo?", "payslip"),
        ("(vacaciones)", "vacation_request"),
        ("¿Reembolso?", "expense_report"),
        ("Enfermedad.", "sick_leave"),
        ("teléfono,dirección", "personal_data_update"),
    ],
)
def test_ac_4_4_keywords_match_next_to_punctuation(raw, topic_id):
    from app.simulator import simulate

    assert_reply_is_topic(simulate(raw), topic_id)


def test_ac_4_4_text_with_keywords_of_two_topics_returns_one_whole_topic():
    from app.simulator import simulate

    raw = "Estoy de vacaciones y con una enfermedad"
    replies = [simulate(raw) for _ in range(3)]
    matches = [item for item in content.TOPICS if item["answer"] == replies[0].text]
    assert len(matches) == 1
    assert matches[0]["id"] in {"vacation_request", "sick_leave"}
    assert replies[0].sources == matches[0]["sources"]
    assert all((reply.text, reply.sources) == (replies[0].text, replies[0].sources) for reply in replies)


@pytest.mark.parametrize(
    ("topic_id", "keyword"),
    [(item["id"], keyword) for item in content.TOPICS for keyword in item["keywords"]],
)
def test_ac_4_4_every_keyword_selects_its_topic(topic_id, keyword):
    from app.simulator import simulate

    assert_reply_is_topic(simulate(f"Tengo una consulta sobre {keyword}"), topic_id)


def test_ac_4_4_every_topic_is_reachable_from_the_examples():
    from app.simulator import simulate

    reached = set()
    for example in content.EXAMPLES:
        reply = simulate(example)
        matches = [item["id"] for item in content.TOPICS if item["answer"] == reply.text]
        assert len(matches) == 1, example
        assert reply.sources == topic(matches[0])["sources"]
        reached.add(matches[0])
    assert reached == {item["id"] for item in content.TOPICS}


@pytest.mark.parametrize("raw", FALLBACK_INPUTS)
def test_ac_4_4_unknown_topic_returns_fallback_without_sources(raw):
    from app.simulator import simulate

    reply = simulate(raw)
    assert reply.text == content.FALLBACK_ANSWER
    assert reply.sources == []


@pytest.mark.parametrize("raw", ["¿Cómo pido vacaciones?", "¿Qué hora es en Tokio?", "Recibo de SUELDO"])
def test_ac_4_4_simulate_is_deterministic(raw):
    from app.simulator import simulate

    first = simulate(raw)
    second = simulate(raw)
    assert isinstance(first.text, str)
    assert isinstance(first.sources, list)
    assert (first.text, first.sources) == (second.text, second.sources)


def test_ac_4_4_simulated_sources_are_contract_sources():
    from app.simulator import simulate

    for item in content.TOPICS:
        reply = simulate(item["keywords"][0])
        for source in reply.sources:
            assert set(source) == {"title", "url", "excerpt", "is_example"}
            assert source["url"] is None
            assert source["is_example"] is True


@pytest.mark.parametrize(
    "text",
    [item["answer"] for item in content.TOPICS] + [content.FALLBACK_ANSWER, "á", "¿Qué tal? «Ñandú» \"sí\""],
)
def test_ac_4_4_split_into_chunks_rebuilds_the_text_exactly(text):
    from app.simulator import split_into_chunks

    chunks = split_into_chunks(text)
    assert isinstance(chunks, list)
    assert len(chunks) >= 1
    assert all(isinstance(chunk, str) for chunk in chunks)
    assert "".join(chunks) == text
    assert split_into_chunks(text) == chunks


@pytest.mark.parametrize("topic_id", [item["id"] for item in content.TOPICS])
def test_ac_4_4_topic_answers_are_split_into_several_chunks(topic_id):
    from app.simulator import split_into_chunks

    assert len(split_into_chunks(topic(topic_id)["answer"])) > 1
