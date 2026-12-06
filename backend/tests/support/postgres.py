POSTGRES_SKIP_REASON = "requiere -Postgres"

POSTGRES_UNAVAILABLE = (
    "No se pudo conectar a la base de tests de Postgres. "
    "Esta levantado 'docker compose up -d' y la base responde en el puerto configurado?"
)

POSTGRES_SETTINGS_INVALID = (
    "No se pudo cargar la configuracion de la base (variables POSTGRES_*). "
    "Defini los valores en el .env de la raiz a partir de .env.example y levanta 'docker compose up -d'."
)


def parse_postgres_flag(value):
    if value is None or value.strip() in ("", "0"):
        return False
    if value.strip() == "1":
        return True
    raise ValueError(f"HARNESS_POSTGRES invalida: {value!r}; se espera 0 o 1")


def postgres_skip_reason(has_postgres_marker, enabled):
    if has_postgres_marker and not enabled:
        return POSTGRES_SKIP_REASON
    return None
