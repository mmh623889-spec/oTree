"""Cálculos de mercado y pagos independientes de las pantallas."""

from decimal import Decimal, ROUND_HALF_UP
from statistics import mean, stdev

MARKETS = ('A', 'B', 'C', 'D')
INITIAL_SIZES = (1, 2, 3, 6)


def nash_profit(n):
    return (99 / (n + 1)) ** 2


def market_price(total_quantity):
    return max(100 - total_quantity, 0)


def collusion_index(n, total_quantity):
    if n < 2:
        return None
    nash_quantity = 99 * n / (n + 1)
    return (nash_quantity - total_quantity) / (nash_quantity - 49.5)


def summarize_market(quantity_list):
    n = len(quantity_list)
    total = sum(quantity_list)
    price = market_price(total)
    return dict(
        n=n,
        quantity=total,
        price=price if n else None,
        mean_quantity=mean(quantity_list) if n else None,
        mean_profit=mean(q * (price - 1) for q in quantity_list) if n else None,
        nash_profit=nash_profit(n) if n else None,
        kappa=collusion_index(n, total),
    )


def dispersion(values):
    return stdev(values) if len(values) > 1 else 0.0


def money(value):
    return value.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)


def payment(phase1_points, phase2_points, config):
    phase1 = money(Decimal(str(phase1_points)) * Decimal(str(config['tasa_fase1'])))
    phase2 = money(Decimal(max(phase2_points, 0)) / Decimal(str(config['divisor_fase2'])))
    fee = money(Decimal(str(config['cuota_soles'])))
    total = max(phase1 + phase2 + fee, Decimal('0.00'))
    return phase1, phase2, fee, total


def display_number(value):
    if value is None:
        return '—'
    return f'{value:,.2f}'.replace(',', ' ').replace('.', ',')
