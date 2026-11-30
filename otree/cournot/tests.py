from faker import Faker
from otree.api import Bot, Submission, SubmissionMustFail
from otree.database import db

from . import Instructions, MarketChoice, Payment, Quantity, Quiz, QuizFeedback, Results, Survey, custom_export, quiz_items
from .economics import MARKETS, market_price


SYNTHETIC_CONFIG = 'synthetic_faker_48'


def synthetic_generator():
    return Faker('es_ES', use_weighting=False)


def synthetic_quiz_answers(round_number, fake):
    # Browser bots may receive a detached Player between page requests. Use the
    # round number captured before the first yield to choose the quiz phase.
    if round_number <= 10:
        items = [
            ('Si produces 20 unidades y las otras empresas producen 40 en total, ¿cuál es el precio?', 40),
            ('En ese caso, ¿cuánto ganas en puntos antes de convertirlos para el pago?', 780),
            ('Si el mercado produce 110 unidades en total, ¿cuál es el precio?', 0),
            ('¿Cuál es la cantidad máxima que puedes producir?', 100),
        ]
    else:
        cost = 300  # movement_cost for synthetic_faker_48
        items = [
            ('¿Cuántos puntos se descuentan si te quedas en tu mercado anterior?', 0),
            ('¿Cuántos puntos se descuentan si eliges un mercado distinto del anterior?', cost),
            ('Si cambias de mercado y tu beneficio bruto es de 800 puntos, ¿cuál es tu beneficio neto?', 800 - cost),
            ('Si después de elegir mercado ves que tiene cuatro empresas incluyéndote, ¿cuántas rivales tienes?', 3),
        ]
    wrong_index = fake.random_int(min=0, max=len(items) - 1)
    answers = {}
    for index, (key, (_, correct)) in enumerate(zip(Quiz.form_fields, items)):
        answers[key] = correct if index != wrong_index else (correct - 1 if correct > 0 else correct + 1)
    return answers


class PlayerBot(Bot):
    def play_round(self):
        p = self.player
        round_number = p.round_number
        is_synthetic = p.session.config['name'] == SYNTHETIC_CONFIG
        session_is_paid = p.session.config['paid']
        fake = synthetic_generator() if is_synthetic else None

        if round_number in (1, 11):
            yield Instructions
            if is_synthetic:
                fields = synthetic_quiz_answers(round_number, fake)
            else:
                fields = dict(zip(Quiz.form_fields, [answer for _, answer in quiz_items(p)]))
                if p.id_in_group == 1:
                    yield SubmissionMustFail(Quiz, {key: 9999 for key in fields}, check_html=False)
            yield Quiz, fields
            yield QuizFeedback

        if round_number > 10:
            if is_synthetic:
                yield MarketChoice, {'market': fake.random_element(elements=MARKETS)}
            else:
                previous = p.in_round(p.round_number - 1).market
                alternative = MARKETS[(MARKETS.index(previous) + 1) % len(MARKETS)]
                if p.round_number == 12 and p.id_in_group == 1:
                    yield Submission(MarketChoice, {'market': alternative}, timeout_happened=True)
                else:
                    yield MarketChoice, {'market': alternative if p.id_in_group == 1 else previous}
        if is_synthetic:
            yield Quantity, {'quantity': fake.random_int(min=0, max=100)}
        elif p.round_number in (1, 12) and p.id_in_group == 1:
            yield Submission(Quantity, {'quantity': 99}, timeout_happened=True)
        else:
            yield Quantity, {'quantity': 20 if p.round_number > 2 else 100}

        yield Results
        db.expire_all()
        p = self.player
        assert p.price == market_price(p.total_quantity)
        assert p.gross_profit == (p.price - 1) * p.quantity
        assert p.net_profit == p.gross_profit - p.paid_movement_cost
        peers = [other for other in p.group.get_players() if other.market == p.market]
        assert p.total_quantity == sum(other.quantity for other in peers)
        assert p.n_firms == len(peers)
        if not is_synthetic and p.id_in_group == 1 and p.round_number == 1:
            assert p.quantity_timeout and p.quantity == 0
            assert p.quiz_attempts == 2 and p.quiz_first_score == 0
        if not is_synthetic and p.id_in_group == 1 and p.round_number == 11:
            assert p.moved and p.paid_movement_cost == p.session.config['movement_cost']
        if not is_synthetic and p.id_in_group == 1 and p.round_number == 12:
            assert p.market_timeout and not p.moved
            assert p.quantity_timeout and p.quantity == p.in_round(11).quantity
            assert p.paid_movement_cost == 0
        if p.round_number == 30:
            if is_synthetic:
                yield Survey, {
                    'age': fake.random_int(min=18, max=70),
                    'degree': fake.job(),
                    'economics_courses': fake.random_int(min=0, max=12),
                    'risk': fake.random_int(min=0, max=10),
                }
            else:
                yield Survey, {'age': 22, 'degree': 'Economía', 'economics_courses': 2, 'risk': 5}
            assert p.payment_reference >= 0
            assert p.payment_actual == (p.payment_reference if session_is_paid else 0)
            if p.id_in_group == 1:
                rows = list(custom_export(p.in_all_rounds()))
                assert len(rows) == 121
                assert sum(row[7] for row in rows[1:5]) == 12
            yield Payment
