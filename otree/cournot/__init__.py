import json
from decimal import Decimal
from random import shuffle
from time import time

from otree.api import BaseConstants, BaseGroup, BasePlayer, BaseSubsession, Page, WaitPage, cu, models, widgets

from .economics import (
    INITIAL_SIZES, MARKETS, dispersion, display_number, nash_profit, payment, summarize_market,
)


class C(BaseConstants):
    NAME_IN_URL = 'cournot'
    PLAYERS_PER_GROUP = 12
    NUM_ROUNDS = 30
    FIXED_ROUNDS = 10


class Subsession(BaseSubsession):
    pass


class Group(BaseGroup):
    market_history = models.LongStringField()


class Player(BasePlayer):
    treatment = models.StringField()
    phase = models.IntegerField()
    assigned_market = models.StringField()
    market = models.StringField(choices=list(MARKETS), widget=widgets.RadioSelect)
    previous_market = models.StringField()
    n_firms = models.IntegerField()
    quantity = models.IntegerField(min=0, max=100, label='Tu cantidad')
    total_quantity = models.IntegerField()
    price = models.IntegerField()
    gross_profit = models.IntegerField()
    movement_cost = models.IntegerField()
    paid_movement_cost = models.IntegerField()
    net_profit = models.IntegerField()
    moved = models.BooleanField()
    market_timeout = models.BooleanField(initial=False)
    quantity_timeout = models.BooleanField(initial=False)
    market_start = models.FloatField()
    quantity_start = models.FloatField()
    market_seconds = models.FloatField()
    quantity_seconds = models.FloatField()
    kappa = models.FloatField()
    rival_persistence = models.FloatField()
    points_phase1 = models.FloatField(initial=0)
    points_phase2 = models.IntegerField(initial=0)
    payment_phase1 = models.FloatField()
    payment_phase2 = models.FloatField()
    participation_amount = models.FloatField()
    payment_reference = models.FloatField()
    payment_actual = models.FloatField()
    answer_a = models.IntegerField(min=0, max=10000)
    answer_b = models.IntegerField(min=0, max=10000)
    answer_c = models.IntegerField(min=0, max=10000)
    answer_d = models.IntegerField(min=0, max=10000)
    quiz_attempts = models.IntegerField(initial=0)
    quiz_first_score = models.IntegerField()
    quiz_score = models.IntegerField()
    age = models.IntegerField(min=18, max=120, label='Edad', blank=True)
    degree = models.StringField(label='Carrera', blank=True)
    economics_courses = models.IntegerField(min=0, max=100, label='Cursos de economía completados', blank=True)
    risk = models.IntegerField(
        min=0, max=10, label='Disposición a asumir riesgos (0 = ninguna, 10 = muy alta)', blank=True
    )


def creating_session(subsession):
    config = subsession.session.config
    for group in subsession.get_groups():
        assignments = [market for market, n in zip(MARKETS, INITIAL_SIZES) for _ in range(n)]
        if subsession.round_number == 1:
            shuffle(assignments)
        for player, market in zip(group.get_players(), assignments):
            if player.round_number > 1:
                market = player.in_round(1).assigned_market
            player.assigned_market = market
            player.phase = 1 if player.round_number <= C.FIXED_ROUNDS else 2
            player.treatment = config['name']
            player.movement_cost = config['movement_cost'] if player.phase == 2 else 0
            if player.phase == 1:
                player.market = market
                player.n_firms = INITIAL_SIZES[MARKETS.index(market)]


def get_previous_market(player):
    if player.round_number == 1:
        return player.assigned_market
    return player.in_round(player.round_number - 1).market


def set_market_sizes(group):
    players = group.get_players()
    for player in players:
        player.n_firms = sum(other.market == player.market for other in players)


def market_stats(group):
    buckets = {name: [] for name in MARKETS}
    for player in group.get_players():
        buckets[player.market].append(player.quantity)
    return {name: summarize_market(qs) for name, qs in buckets.items()}


def set_round_results(group):
    players = group.get_players()
    stats = market_stats(group)
    previous_group = group.in_round(group.round_number - 1) if group.round_number > 1 else None
    prior_history = json.loads(previous_group.market_history) if previous_group else []
    group.market_history = json.dumps([*prior_history, stats])
    previous = (
        {p.id_in_group: p.market for p in previous_group.get_players()} if previous_group else {}
    )
    for player in players:
        market = stats[player.market]
        player.previous_market = previous.get(player.id_in_group, player.assigned_market)
        player.moved = player.market != player.previous_market
        player.total_quantity = market['quantity']
        player.price = market['price']
        player.gross_profit = (player.price - 1) * player.quantity
        player.paid_movement_cost = player.movement_cost if player.moved else 0
        player.net_profit = player.gross_profit - player.paid_movement_cost
        player.kappa = market['kappa']
        previous_rivals = [
            other for other in players
            if other.id_in_group != player.id_in_group
            and previous.get(other.id_in_group) == player.previous_market
        ]
        if previous_rivals:
            player.rival_persistence = (
                sum(other.market == player.market for other in previous_rivals)
                / len(previous_rivals)
            )
        if player.phase == 1:
            player.points_phase1 = 100 * player.gross_profit / nash_profit(player.n_firms)
        else:
            player.points_phase2 = player.net_profit
        if player.round_number == C.NUM_ROUNDS:
            rounds = player.in_all_rounds()
            phase1, phase2, fee, total = payment(
                sum(p.points_phase1 for p in rounds),
                sum(p.points_phase2 for p in rounds),
                player.session.config,
            )
            player.payment_phase1 = float(phase1)
            player.payment_phase2 = float(phase2)
            player.participation_amount = float(fee)
            player.payment_reference = float(total)
            actual = total if player.session.config['paid'] else Decimal('0.00')
            player.payment_actual = float(actual)
            player.payoff = cu(actual)


def history(player, include_current=False):
    detailed = player.phase == 2 and player.session.config['info_level'] == 'detallada'
    last_period = player.round_number if include_current else player.round_number - 1
    snapshots = json.loads(player.group.in_round(last_period).market_history) if last_period else []
    rows = []
    for period, stats in reversed(list(enumerate(snapshots, start=1))):
        cells = [
            dict(n=m['n'], profit=display_number(m['mean_profit']), quantity=display_number(m['mean_quantity']))
            for m in stats.values()
        ]
        rows.append(dict(period=period, cells=cells))
    return dict(history=rows, markets=MARKETS, detailed=detailed)


def start_clock(player, field):
    if player.field_maybe_none(field) is None:
        setattr(player, field, time())


def elapsed(player, field, limit, timed_out):
    start = player.field_maybe_none(field)
    if timed_out:
        return float(limit)
    return round(max(0, time() - start), 3) if start is not None else None


def quiz_items(player):
    if player.phase == 1:
        return [
            ('Si produces 20 unidades y las otras empresas producen 40 en total, ¿cuál es el precio?', 40),
            ('En ese caso, ¿cuánto ganas en puntos antes de convertirlos para el pago?', 780),
            ('Si el mercado produce 110 unidades en total, ¿cuál es el precio?', 0),
            ('¿Cuál es la cantidad máxima que puedes producir?', 100),
        ]
    cost = player.movement_cost
    return [
        ('¿Cuántos puntos se descuentan si te quedas en tu mercado anterior?', 0),
        ('¿Cuántos puntos se descuentan si eliges un mercado distinto del anterior?', cost),
        ('Si cambias de mercado y tu beneficio bruto es de 800 puntos, ¿cuál es tu beneficio neto?', 800 - cost),
        ('Si después de elegir mercado ves que tiene cuatro empresas incluyéndote, ¿cuántas rivales tienes?', 3),
    ]


class Instructions(Page):
    @staticmethod
    def is_displayed(player):
        return player.round_number in (1, C.FIXED_ROUNDS + 1)


class Quiz(Page):
    form_model = 'player'
    form_fields = ['answer_a', 'answer_b', 'answer_c', 'answer_d']

    @staticmethod
    def is_displayed(player):
        return Instructions.is_displayed(player)

    @staticmethod
    def vars_for_template(player):
        return dict(questions=[item[0] for item in quiz_items(player)])

    @staticmethod
    def error_message(player, values):
        keys = Quiz.form_fields
        items = quiz_items(player)
        score = sum(values[key] == item[1] for key, item in zip(keys, items))
        player.quiz_attempts += 1
        if player.quiz_attempts == 1:
            player.quiz_first_score = score
        player.quiz_score = score
        if score < 3:
            corrections = {
                key: f'Respuesta correcta: {item[1]}.'
                for key, item in zip(keys, items) if values[key] != item[1]
            }
            return corrections


class QuizFeedback(Page):
    @staticmethod
    def is_displayed(player):
        return Instructions.is_displayed(player)

    @staticmethod
    def vars_for_template(player):
        return dict(items=quiz_items(player))


class StartRound(WaitPage):
    title_text = 'Preparando el periodo'
    body_text = 'Espera a que las demás personas de tu grupo estén listas.'


class MarketChoice(Page):
    form_model = 'player'
    form_fields = ['market']
    timeout_seconds = 30

    @staticmethod
    def is_displayed(player):
        return player.phase == 2

    @staticmethod
    def vars_for_template(player):
        start_clock(player, 'market_start')
        return dict(previous_market=get_previous_market(player), **history(player))

    @staticmethod
    def js_vars(player):
        return dict(previous_market=get_previous_market(player))

    @staticmethod
    def before_next_page(player, timeout_happened):
        player.market_timeout = timeout_happened
        player.market_seconds = elapsed(player, 'market_start', MarketChoice.timeout_seconds, timeout_happened)
        if timeout_happened:
            player.market = get_previous_market(player)


class MarketWait(WaitPage):
    title_text = 'Registrando las elecciones de mercado'
    body_text = 'En la siguiente pantalla verás cuántas empresas eligieron tu mercado.'
    after_all_players_arrive = set_market_sizes

    @staticmethod
    def is_displayed(player):
        return player.phase == 2


class Quantity(Page):
    form_model = 'player'
    form_fields = ['quantity']

    @staticmethod
    def get_timeout_seconds(player):
        if player.phase == 2:
            return 45
        return 60 if player.round_number <= 3 else 40

    @staticmethod
    def vars_for_template(player):
        start_clock(player, 'quantity_start')
        return dict(rivals=player.n_firms - 1, change_cost=Quantity.js_vars(player)['cost'])

    @staticmethod
    def js_vars(player):
        switched = player.market != get_previous_market(player)
        return dict(cost=player.movement_cost if switched else 0, rivals=player.n_firms - 1)

    @staticmethod
    def before_next_page(player, timeout_happened):
        player.quantity_timeout = timeout_happened
        player.quantity_seconds = elapsed(
            player, 'quantity_start', Quantity.get_timeout_seconds(player), timeout_happened
        )
        if timeout_happened:
            player.quantity = (
                player.in_round(player.round_number - 1).quantity if player.round_number > 1 else 0
            )


class ResultsWait(WaitPage):
    title_text = 'Calculando los resultados'
    body_text = 'Espera a que todas las empresas registren su cantidad.'
    after_all_players_arrive = set_round_results


class Results(Page):
    timeout_seconds = 20

    @staticmethod
    def vars_for_template(player):
        context = history(player, include_current=True)
        rivals = []
        if context['detailed']:
            rivals = [
                dict(code=f'E{p.id_in_group:02}', quantity=p.quantity)
                for p in player.get_others_in_group() if p.market == player.market
            ]
        return dict(points_phase1_fmt=display_number(player.points_phase1), rivals=rivals, **context)


class Survey(Page):
    form_model = 'player'
    form_fields = ['age', 'degree', 'economics_courses', 'risk']

    @staticmethod
    def is_displayed(player):
        return player.round_number == C.NUM_ROUNDS


class Payment(Page):
    @staticmethod
    def is_displayed(player):
        return player.round_number == C.NUM_ROUNDS

    @staticmethod
    def vars_for_template(player):
        return dict(
            paid=player.session.config['paid'],
            phase1_amount=display_number(player.payment_phase1),
            phase2_amount=display_number(player.payment_phase2),
            fee=display_number(player.participation_amount),
            total=display_number(player.payment_reference),
        )


page_sequence = [
    Instructions, Quiz, QuizFeedback, StartRound, MarketChoice, MarketWait,
    Quantity, ResultsWait, Results, Survey, Payment,
]


def custom_export(players):
    yield [
        'sesion', 'tratamiento', 'informacion', 'grupo', 'periodo', 'fase', 'mercado',
        'empresas', 'cantidad_total', 'precio', 'beneficio_bruto_promedio', 'beneficio_nash',
        'kappa', 'tasa_cambio_grupo', 'dispersion_observada_grupo', 'dispersion_nash_grupo',
        'dispersion_empresas_grupo', 'precio_acotado',
    ]
    seen = set()
    for player in players:
        group = player.group
        key = (player.session.code, player.round_number, group.id_in_subsession)
        if key in seen:
            continue
        seen.add(key)
        members = group.get_players()
        if any(p.field_maybe_none('gross_profit') is None for p in members):
            continue
        stats = market_stats(group)
        occupied = [m for m in stats.values() if m['n']]
        group_summary = [
            sum(p.moved for p in members) / len(members) if player.phase == 2 else None,
            dispersion([m['mean_profit'] for m in occupied]),
            dispersion([m['nash_profit'] for m in occupied]),
            dispersion([p.gross_profit for p in members]),
        ]
        for market, m in stats.items():
            yield [
                key[0], player.treatment, player.session.config['info_level'], key[2], key[1], player.phase,
                market, m['n'], m['quantity'], m['price'], m['mean_profit'], m['nash_profit'], m['kappa'],
                *group_summary, int(m['quantity'] > 100) if m['n'] else None,
            ]
