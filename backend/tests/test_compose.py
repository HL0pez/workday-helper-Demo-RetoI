import re
from pathlib import Path

import pytest

pytestmark = pytest.mark.stage(2)

ROOT = Path(__file__).resolve().parents[2]
COMPOSE = ROOT / "docker-compose.yml"
INIT_DIR = ROOT / "docker" / "init"
DATA_PATH = "/var/lib/postgresql/data"
INIT_PATH = "/docker-entrypoint-initdb.d"
CREDENTIAL_KEYS = ("POSTGRES_USER", "POSTGRES_PASSWORD")
REQUIRED_VAR = re.compile(r"^\$\{(?P<name>[A-Z_][A-Z0-9_]*):\?[^}]*\}$")
ANY_VAR = re.compile(r"^\$\{[A-Z_][A-Z0-9_]*(?:(?::?[-?])[^}]*)?\}$")
PORT = re.compile(
    r"^(?:(?P<ip>[0-9.]+):)?(?P<host>\$\{[^}]*\}|\d+):(?P<container>\d+)(?:/tcp)?$"
)
HOST_DEFAULT = re.compile(r"^\$\{[A-Z_][A-Z0-9_]*:?-(?P<value>\d+)\}$")


def unquote(value):
    value = value.strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
        return value[1:-1]
    return value


def tokenize(text):
    lines = []
    for raw in text.splitlines():
        stripped = raw.strip()
        if not stripped or stripped.startswith("#"):
            continue
        lines.append((len(raw) - len(raw.lstrip(" ")), stripped))
    return lines


def parse_node(lines, index, indent):
    if lines[index][1].startswith("- ") or lines[index][1] == "-":
        items = []
        while index < len(lines) and lines[index][0] == indent and lines[index][1].startswith("-"):
            items.append(unquote(lines[index][1][1:]))
            index += 1
        return items, index
    mapping = {}
    while index < len(lines) and lines[index][0] == indent:
        content = lines[index][1]
        if content.endswith(":"):
            key, value = content[:-1], ""
        else:
            assert ": " in content, content
            key, value = content.split(": ", 1)
        key = unquote(key)
        index += 1
        if value.strip():
            mapping[key] = unquote(value)
        elif index < len(lines) and lines[index][0] > indent:
            mapping[key], index = parse_node(lines, index, lines[index][0])
        else:
            mapping[key] = None
        if index < len(lines) and lines[index][0] > indent:
            raise AssertionError(f"indentacion inesperada en {lines[index][1]!r}")
    return mapping, index


def parse_yaml(text):
    lines = tokenize(text)
    assert lines, "documento vacio"
    node, index = parse_node(lines, 0, lines[0][0])
    assert index == len(lines), lines[index]
    return node


def environment_of(service):
    env = service.get("environment") or {}
    if isinstance(env, list):
        pairs = {}
        for item in env:
            key, _, value = item.partition("=")
            pairs[key] = value
        return pairs
    return env


def literal_credentials(env):
    problems = []
    for key in CREDENTIAL_KEYS:
        value = env.get(key)
        if value is None or not REQUIRED_VAR.match(value) or REQUIRED_VAR.match(value).group("name") != key:
            problems.append(key)
    for key, value in env.items():
        if key not in CREDENTIAL_KEYS and not ANY_VAR.match(value or ""):
            problems.append(key)
    return problems


def host_port(mapping):
    match = PORT.match(mapping)
    if not match:
        return None, None
    host = match.group("host")
    if host.isdigit():
        return int(host), int(match.group("container"))
    default = HOST_DEFAULT.match(host)
    return (int(default.group("value")) if default else None), int(match.group("container"))


def host_ip(mapping):
    match = PORT.match(mapping)
    return match.group("ip") if match else None


def split_volume(entry):
    parts = entry.split(":")
    assert len(parts) in (2, 3), entry
    return parts[0], parts[1]


@pytest.fixture(scope="module")
def compose():
    assert COMPOSE.is_file(), "falta docker-compose.yml"
    return parse_yaml(COMPOSE.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def db_service(compose):
    services = compose.get("services") or {}
    assert "db" in services, list(services)
    return services["db"]


def test_ac_2_11_compose_declares_db_service(compose):
    assert set(compose) >= {"services", "volumes"}
    assert isinstance(compose["services"].get("db"), dict)


def test_ac_2_11_db_uses_postgres_16_image(db_service):
    assert re.fullmatch(r"postgres:16(?:[.-][A-Za-z0-9.-]+)?", db_service.get("image", "")), db_service.get("image")


def test_ac_2_11_db_publishes_host_port_5433_to_5432(db_service):
    ports = db_service.get("ports") or []
    assert isinstance(ports, list) and ports
    assert (5433, 5432) in [host_port(p) for p in ports], ports


def test_ac_2_11_db_port_is_published_only_on_loopback(db_service):
    ports = db_service.get("ports") or []
    assert ports
    assert [host_ip(p) for p in ports] == ["127.0.0.1"] * len(ports), ports


def test_ac_2_11_credentials_come_from_required_variables(db_service):
    env = environment_of(db_service)
    assert set(CREDENTIAL_KEYS) <= set(env), list(env)
    assert literal_credentials(env) == []


def test_ac_2_11_database_name_defaults_to_development_database(db_service):
    value = environment_of(db_service).get("POSTGRES_DB", "")
    assert value == "workday" or re.fullmatch(r"\$\{POSTGRES_DB:?-workday\}", value), value


def test_ac_2_11_data_lives_in_named_volume(compose, db_service):
    declared = compose.get("volumes") or {}
    mounts = [split_volume(v) for v in db_service.get("volumes") or []]
    sources = [source for source, target in mounts if target.rstrip("/") == DATA_PATH]
    assert len(sources) == 1, mounts
    assert not sources[0].startswith((".", "/", "~", "$")), sources[0]
    assert sources[0] in declared, list(declared)


def test_ac_2_11_init_directory_is_mounted(db_service):
    mounts = [split_volume(v) for v in db_service.get("volumes") or []]
    sources = [source for source, target in mounts if target.rstrip("/") == INIT_PATH]
    assert sources, mounts
    assert Path(ROOT, sources[0]).resolve() == INIT_DIR.resolve(), sources[0]


def test_ac_2_11_init_script_creates_test_database():
    assert INIT_DIR.is_dir(), "falta docker/init"
    scripts = sorted(p for p in INIT_DIR.iterdir() if p.suffix in (".sql", ".sh"))
    assert scripts, "docker/init no tiene scripts .sql ni .sh"
    statement = re.compile(r"create\s+database\s+\"?workday_test\"?(?:\s|;|$)", re.IGNORECASE)
    assert any(statement.search(p.read_text(encoding="utf-8")) for p in scripts)


def test_ac_2_11_compose_has_no_urls_with_credentials():
    text = COMPOSE.read_text(encoding="utf-8")
    assert not re.search(r"postgres(?:ql)?(?:\+\w+)?://[^\s/]*:[^\s/@]*@", text)


def fictitious_value():
    return "".join(["valor", "-", "ficticio", "-", str(4 * 7)])


@pytest.mark.parametrize(
    "env",
    [
        lambda: {"POSTGRES_USER": "${POSTGRES_USER:?x}", "POSTGRES_PASSWORD": fictitious_value()},
        lambda: {"POSTGRES_USER": fictitious_value(), "POSTGRES_PASSWORD": "${POSTGRES_PASSWORD:?x}"},
        lambda: {"POSTGRES_USER": "${POSTGRES_USER:?x}", "POSTGRES_PASSWORD": "${POSTGRES_PASSWORD:-" + fictitious_value() + "}"},
        lambda: {"POSTGRES_USER": "${POSTGRES_USER:?x}", "POSTGRES_PASSWORD": "${OTRA_VARIABLE:?x}"},
        lambda: {"POSTGRES_USER": "${POSTGRES_USER:?x}"},
        lambda: {"POSTGRES_USER": "${POSTGRES_USER:?x}", "POSTGRES_PASSWORD": "${POSTGRES_PASSWORD:?x}", "POSTGRES_DB": fictitious_value()},
    ],
    ids=["password-literal", "user-literal", "password-con-default", "otra-variable", "sin-password", "otra-literal"],
)
def test_ac_2_11_checker_flags_fictitious_literal_credentials(env):
    assert literal_credentials(env()) != []


def test_ac_2_11_checker_reads_list_form_environment():
    service = {"environment": ["POSTGRES_USER=${POSTGRES_USER:?x}", "POSTGRES_PASSWORD=" + fictitious_value()]}
    assert literal_credentials(environment_of(service)) == ["POSTGRES_PASSWORD"]


@pytest.mark.parametrize(
    "mapping,expected",
    [
        ("5433:5432", (5433, 5432)),
        ("${POSTGRES_PORT:-5433}:5432", (5433, 5432)),
        ("127.0.0.1:5433:5432", (5433, 5432)),
        ("5432:5432", (5432, 5432)),
        ("${POSTGRES_PORT:?x}:5432", (None, 5432)),
    ],
)
def test_ac_2_11_port_parser(mapping, expected):
    assert host_port(mapping) == expected


@pytest.mark.parametrize(
    "mapping,expected",
    [
        ("127.0.0.1:${POSTGRES_PORT:-5433}:5432", "127.0.0.1"),
        ("127.0.0.1:5433:5432", "127.0.0.1"),
        ("0.0.0.0:5433:5432", "0.0.0.0"),
        ("${POSTGRES_PORT:-5433}:5432", None),
        ("5433:5432", None),
    ],
)
def test_ac_2_11_port_ip_parser(mapping, expected):
    assert host_ip(mapping) == expected
