CAPABILITIES: list[str] = [
    "Orientarte con pasos generales sobre trámites frecuentes de Workday para empleados.",
    "Responder sobre vacaciones, recibo de sueldo, datos personales, rendición de gastos y licencia por enfermedad.",
    "Mostrarte las fuentes de ejemplo en las que se basa cada respuesta.",
    "Guardar tu calificación y tu comentario sobre cada respuesta.",
]

LIMITATIONS: list[str] = [
    "Las respuestas son simuladas: no provienen de Workday ni de documentos reales.",
    "Las fuentes son ejemplos ficticios y no tienen enlaces.",
    "No puedo hacer trámites, ver tus datos ni modificar nada en Workday.",
    "Solo conozco unos pocos temas; fuera de ellos te voy a indicar mi alcance.",
    "Los nombres de los menús pueden variar según la configuración de cada organización.",
]

EXAMPLES: list[str] = [
    "¿Cómo solicito vacaciones?",
    "¿Dónde veo mi recibo de sueldo?",
    "¿Cómo actualizo mis datos personales?",
    "¿Cómo rindo un gasto de viaje?",
    "¿Cómo aviso una licencia por enfermedad?",
]

DISCLAIMER: str = (
    "Workday Helper es una prueba de concepto académica. Las respuestas son simuladas, "
    "no provienen de Workday y las fuentes citadas son ejemplos ficticios. "
    "No ingreses datos personales ni información confidencial."
)

TOPICS: list[dict] = [
    {
        "id": "vacation_request",
        "keywords": ["vacaciones", "dias libres", "licencia anual", "licencias anuales", "descanso anual"],
        "answer": (
            "Para solicitar vacaciones, en general los pasos son estos:\n"
            "1. Entrá a Workday y buscá la opción de ausencias o tiempo libre.\n"
            "2. Elegí \"Solicitar ausencia\" y marcá en el calendario los días que querés tomarte.\n"
            "3. Seleccioná el tipo de ausencia correspondiente a vacaciones y revisá el saldo de días disponible.\n"
            "4. Agregá un comentario si hace falta y enviá la solicitud.\n"
            "5. Tu responsable recibe la solicitud para aprobarla; vas a ver el estado en la misma sección.\n\n"
            "Esta es una respuesta simulada: confirmá el procedimiento y los plazos de aviso con tu equipo de Recursos Humanos."
        ),
        "sources": [
            {
                "title": "Guía de solicitud de vacaciones (Ejemplo ficticio)",
                "url": None,
                "excerpt": "Las solicitudes de vacaciones se cargan desde la sección de ausencias y quedan pendientes hasta que las aprueba el responsable directo.",
                "is_example": True,
            },
            {
                "title": "Política de licencia anual (Ejemplo ficticio)",
                "url": None,
                "excerpt": "Se recomienda solicitar las vacaciones con al menos quince días de anticipación y verificar el saldo disponible antes de enviar la solicitud.",
                "is_example": True,
            },
        ],
    },
    {
        "id": "payslip",
        "keywords": [
            "recibo de sueldo",
            "recibo",
            "recibos",
            "sueldo",
            "sueldos",
            "salario",
            "salarios",
            "liquidacion",
            "liquidaciones",
        ],
        "answer": (
            "Para ver tu recibo de sueldo, en general podés seguir estos pasos:\n"
            "1. Entrá a Workday y abrí la sección de pagos o compensación.\n"
            "2. Elegí la opción para ver tus recibos de pago.\n"
            "3. Seleccioná el período que te interesa para ver el detalle.\n"
            "4. Si lo necesitás, descargá el recibo en PDF desde esa misma pantalla.\n\n"
            "Esta es una respuesta simulada: si encontrás una diferencia en tu liquidación, consultala con el equipo de Recursos Humanos o de sueldos."
        ),
        "sources": [
            {
                "title": "Cómo consultar tus recibos de pago (Ejemplo ficticio)",
                "url": None,
                "excerpt": "Los recibos de cada período quedan disponibles en la sección de pagos y se pueden descargar en formato PDF.",
                "is_example": True,
            },
        ],
    },
    {
        "id": "personal_data_update",
        "keywords": [
            "datos personales",
            "direccion",
            "direcciones",
            "domicilio",
            "domicilios",
            "telefono",
            "telefonos",
            "cuenta bancaria",
            "cuentas bancarias",
            "contacto de emergencia",
            "contactos de emergencia",
        ],
        "answer": (
            "Para actualizar tus datos personales, en general los pasos son estos:\n"
            "1. Entrá a Workday y abrí tu perfil.\n"
            "2. Buscá la sección de información personal o de contacto.\n"
            "3. Elegí \"Editar\" en el dato que querés cambiar, por ejemplo tu dirección, teléfono o contacto de emergencia.\n"
            "4. Guardá los cambios. Algunos datos, como la cuenta bancaria, pueden requerir la aprobación de Recursos Humanos.\n\n"
            "Esta es una respuesta simulada: no ingreses tus datos en este chat, hacelo solo en el sistema oficial de tu organización."
        ),
        "sources": [
            {
                "title": "Actualización de datos de contacto (Ejemplo ficticio)",
                "url": None,
                "excerpt": "Cada empleado puede modificar su dirección, teléfono y contactos de emergencia desde su perfil.",
                "is_example": True,
            },
            {
                "title": "Cambios de cuenta bancaria para el cobro (Ejemplo ficticio)",
                "url": None,
                "excerpt": "Los cambios de cuenta bancaria quedan pendientes de validación por Recursos Humanos antes de aplicarse a la próxima liquidación.",
                "is_example": True,
            },
        ],
    },
    {
        "id": "expense_report",
        "keywords": [
            "gasto",
            "gastos",
            "rendir",
            "rindo",
            "reembolso",
            "reembolsos",
            "viaticos",
            "comprobante",
            "comprobantes",
            "factura",
            "facturas",
        ],
        "answer": (
            "Para rendir un gasto, en general podés seguir estos pasos:\n"
            "1. Entrá a Workday y abrí la sección de gastos.\n"
            "2. Creá un informe de gastos nuevo e indicá el motivo, por ejemplo un viaje de trabajo.\n"
            "3. Agregá cada gasto con su fecha, importe y categoría.\n"
            "4. Adjuntá una foto o un archivo del comprobante o la factura de cada gasto.\n"
            "5. Enviá el informe para que lo apruebe tu responsable; el reembolso se procesa después de la aprobación.\n\n"
            "Esta es una respuesta simulada: revisá con tu área de Finanzas qué gastos son reembolsables y los plazos para rendirlos."
        ),
        "sources": [
            {
                "title": "Procedimiento de rendición de gastos (Ejemplo ficticio)",
                "url": None,
                "excerpt": "Todo gasto debe rendirse con su comprobante adjunto dentro de los treinta días posteriores a la fecha en que se realizó.",
                "is_example": True,
            },
        ],
    },
    {
        "id": "sick_leave",
        "keywords": [
            "enfermedad",
            "enfermedades",
            "enfermo",
            "enferma",
            "certificado medico",
            "certificados medicos",
            "licencia medica",
            "licencias medicas",
        ],
        "answer": (
            "Para avisar una licencia por enfermedad, en general los pasos son estos:\n"
            "1. Avisá a tu responsable lo antes posible por el canal habitual.\n"
            "2. Entrá a Workday y abrí la sección de ausencias.\n"
            "3. Elegí \"Solicitar ausencia\" y seleccioná el tipo de ausencia por enfermedad.\n"
            "4. Indicá las fechas y adjuntá el certificado médico si te lo piden.\n"
            "5. Enviá la solicitud y seguí su estado en la misma sección.\n\n"
            "Esta es una respuesta simulada: confirmá con Recursos Humanos qué documentación se requiere en tu caso."
        ),
        "sources": [
            {
                "title": "Guía de ausencias por enfermedad (Ejemplo ficticio)",
                "url": None,
                "excerpt": "Las ausencias por enfermedad se registran en la sección de ausencias y pueden requerir un certificado médico según su duración.",
                "is_example": True,
            },
        ],
    },
]

FALLBACK_ANSWER: str = (
    "No tengo una respuesta simulada para esa consulta. Por ahora puedo orientarte sobre estos temas: "
    "solicitar vacaciones, ver tu recibo de sueldo, actualizar tus datos personales, "
    "rendir gastos y avisar una licencia por enfermedad.\n\n"
    "Probá reformular tu pregunta con alguno de esos temas. Para cualquier otro trámite, "
    "consultá a tu equipo de Recursos Humanos."
)
