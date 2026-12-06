import re

MIN_STAGE = 1
MAX_STAGE = 8
_DIGITS = re.compile(r"[0-9]+")


def parse_stage(value):
    if value is None or value.strip() == "":
        return None
    text = value.strip()
    if not _DIGITS.fullmatch(text) or not MIN_STAGE <= int(text) <= MAX_STAGE:
        raise ValueError(
            f"HARNESS_STAGE invalida: {value!r}; se espera un entero entre {MIN_STAGE} y {MAX_STAGE}"
        )
    return int(text)


def marker_stage(args, kwargs):
    valid = (
        len(args) == 1
        and not kwargs
        and type(args[0]) is int
        and MIN_STAGE <= args[0] <= MAX_STAGE
    )
    if not valid:
        raise ValueError(
            f"el marker stage requiere un unico entero entre {MIN_STAGE} y {MAX_STAGE}"
        )
    return args[0]


def pending_reason(test_stage, current_stage):
    if current_stage is None or test_stage <= current_stage:
        return None
    return f"pendiente: etapa {test_stage}"
