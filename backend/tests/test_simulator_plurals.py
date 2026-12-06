import pytest

from app import content

pytestmark = pytest.mark.stage(5)

PLURALS = [
    ("recibos", "payslip"),
    ("sueldos", "payslip"),
    ("salarios", "payslip"),
    ("liquidaciones", "payslip"),
    ("direcciones", "personal_data_update"),
    ("domicilios", "personal_data_update"),
    ("telefonos", "personal_data_update"),
    ("cuentas bancarias", "personal_data_update"),
    ("contactos de emergencia", "personal_data_update"),
    ("reembolsos", "expense_report"),
    ("comprobantes", "expense_report"),
    ("facturas", "expense_report"),
    ("certificados medicos", "sick_leave"),
    ("licencias medicas", "sick_leave"),
    ("enfermedades", "sick_leave"),
    ("licencias anuales", "vacation_request"),
]

ACCENTED_PLURALS = [
    ("¿Dónde veo mis RECIBOS?", "payslip"),
    ("Liquidaciones anteriores", "payslip"),
    ("Quiero cambiar mis teléfonos", "personal_data_update"),
    ("Tengo dos Cuentas Bancarias", "personal_data_update"),
    ("¿Cómo cargo comprobantes?", "expense_report"),
    ("Facturas, tickets", "expense_report"),
    ("Certificados Médicos.", "sick_leave"),
    ("¿Cómo pido licencias médicas?", "sick_leave"),
    ("(enfermedades)", "sick_leave"),
    ("LICENCIAS ANUALES", "vacation_request"),
]

FALLBACK_INPUTS = [
    "¿Qué hora es en Tokio?",
    "Hola",
    "Necesito ayuda con la impresora",
    "Tengo una consulta sobre licencias",
    "¿Cuántas licencias tengo?",
    "Licencias",
    "Una licencia",
]


def topic(topic_id):
    return next(item for item in content.TOPICS if item["id"] == topic_id)


def assert_reply_is_topic(reply, topic_id):
    expected = topic(topic_id)
    assert reply.text == expected["answer"], topic_id
    assert reply.sources == expected["sources"], topic_id


@pytest.mark.parametrize(("phrase", "topic_id"), PLURALS)
def test_ac_5_13_plural_phrase_in_a_sentence_selects_its_topic(phrase, topic_id):
    from app.simulator import simulate

    assert_reply_is_topic(simulate(f"Tengo una consulta sobre {phrase}"), topic_id)


@pytest.mark.parametrize(("phrase", "topic_id"), PLURALS)
def test_ac_5_13_plural_phrase_alone_selects_its_topic(phrase, topic_id):
    from app.simulator import simulate

    assert_reply_is_topic(simulate(phrase), topic_id)


@pytest.mark.parametrize(("raw", "topic_id"), ACCENTED_PLURALS)
def test_ac_5_13_plural_matching_ignores_case_accents_and_punctuation(raw, topic_id):
    from app.simulator import simulate

    assert_reply_is_topic(simulate(raw), topic_id)


def test_ac_5_13_keywords_do_not_belong_to_two_topics():
    from app.simulator import normalize

    seen = {}
    for item in content.TOPICS:
        for keyword in item["keywords"]:
            key = normalize(keyword).strip()
            assert key not in seen or seen[key] == item["id"], f"{keyword!r} en {seen.get(key)} y {item['id']}"
            seen[key] = item["id"]


@pytest.mark.parametrize("word", ["licencias", "licencia"])
def test_ac_5_13_licencias_alone_is_not_a_keyword(word):
    keywords = {keyword for item in content.TOPICS for keyword in item["keywords"]}
    assert word not in keywords


@pytest.mark.parametrize("raw", FALLBACK_INPUTS)
def test_ac_5_13_unknown_texts_still_return_the_fallback(raw):
    from app.simulator import simulate

    reply = simulate(raw)
    assert reply.text == content.FALLBACK_ANSWER
    assert reply.sources == []


@pytest.mark.parametrize("phrase", [phrase for phrase, _ in PLURALS])
def test_ac_5_13_plural_matching_is_deterministic(phrase):
    from app.simulator import simulate

    replies = [simulate(f"Consulta: {phrase}") for _ in range(3)]
    assert all((reply.text, reply.sources) == (replies[0].text, replies[0].sources) for reply in replies)


def test_ac_5_13_examples_still_reach_every_topic():
    from app.simulator import simulate

    reached = set()
    for example in content.EXAMPLES:
        reply = simulate(example)
        matches = [item["id"] for item in content.TOPICS if item["answer"] == reply.text]
        assert len(matches) == 1, example
        reached.add(matches[0])
    assert reached == {item["id"] for item in content.TOPICS}
