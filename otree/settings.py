import os


def config(name, label, cost, info='agregada', paid=True):
    return dict(
        name=name,
        display_name=label,
        num_demo_participants=12,
        app_sequence=['cournot'],
        movement_cost=cost,
        info_level=info,
        paid=paid,
    )


synthetic_config = config(
    'synthetic_faker_48',
    'DATOS SINTÉTICOS · Faker · 48 participantes · Sin pago',
    300,
    paid=False,
)
synthetic_config.update(
    num_demo_participants=48,
    use_browser_bots=True,
    doc='Datos generados automáticamente con Faker. No son respuestas de personas reales.',
)


SESSION_CONFIGS = [
    config('t1', 'T1 · 0 puntos · Información agregada', 0),
    config('t3', 'T3 · 300 puntos · Información agregada', 300),
    config('piloto_p1', 'Piloto técnico P1 · T3 · Sin pago', 300, paid=False),
    config('t2', 'T2 · 0 puntos · Información detallada', 0, 'detallada'),
    config('t4', 'T4 · 300 puntos · Información detallada', 300, 'detallada'),
    config('t5', 'T5 · 150 puntos · Información agregada', 150),
    config('t6', 'T6 · 450 puntos · Información agregada', 450),
    synthetic_config,
]

SESSION_CONFIG_DEFAULTS = dict(
    real_world_currency_per_point=1,
    participation_fee=0,
    tasa_fase1=0.008,
    divisor_fase2=560,
    cuota_soles=5,
    doc='',
)
LANGUAGE_CODE = 'es'
REAL_WORLD_CURRENCY_CODE = 'PEN'
USE_POINTS = False
ADMIN_USERNAME = 'admin'
ADMIN_PASSWORD = os.environ.get('OTREE_ADMIN_PASSWORD')
SECRET_KEY = os.environ.get('OTREE_SECRET_KEY', 'cournot-local-development-only')
PARTICIPANT_FIELDS = []
SESSION_FIELDS = []
