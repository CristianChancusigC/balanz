from decimal import ROUND_DOWN, Decimal
from typing import Literal

ZERO = Decimal("0.00")
ONE_HUNDRED = Decimal("100.00")


class SettlementValidationError(Exception):
    pass


def to_cents(amount: Decimal) -> int:
    return int((amount.quantize(Decimal("0.01")) * 100).to_integral_value())


def from_cents(cents: int) -> Decimal:
    return (Decimal(cents) / Decimal(100)).quantize(Decimal("0.01"))


def calculate_group_shares(
    *,
    total_amount: Decimal,
    split_mode: Literal["equal", "custom", "percentage"],
    participant_count: int,
    custom_shares: list[Decimal | None] | None = None,
    percentages: list[Decimal | None] | None = None,
) -> list[Decimal]:
    """Calculate exact per-participant shares summing precisely to `total_amount`.

    Implements Option A (confirmed): floor to whole cents and distribute any remainder
    cents (+0.01 each) deterministically to the first participants in list order.
    """
    if participant_count < 2:
        raise SettlementValidationError("Una salida grupal requiere al menos 2 participantes")

    total_cents = to_cents(total_amount)
    if total_cents <= 0:
        raise SettlementValidationError("El monto total pagado debe ser mayor que cero")

    if split_mode == "equal":
        base, remainder = divmod(total_cents, participant_count)
        return [
            from_cents(base + (1 if idx < remainder else 0))
            for idx in range(participant_count)
        ]

    if split_mode == "custom":
        if not custom_shares or len(custom_shares) != participant_count:
            raise SettlementValidationError("Debes indicar la cuota de cada participante")
        if any(val is None or val < ZERO for val in custom_shares):
            raise SettlementValidationError("Todas las cuotas personalizadas deben ser mayores o iguales a 0")

        cents_list = [to_cents(val) for val in custom_shares if val is not None]
        sum_cents = sum(cents_list)
        if sum_cents != total_cents:
            raise SettlementValidationError(
                f"La suma de las cuotas ({from_cents(sum_cents):.2f}) debe coincidir exactamente "
                f"con el total pagado ({from_cents(total_cents):.2f})"
            )
        return [from_cents(c) for c in cents_list]

    if split_mode == "percentage":
        if not percentages or len(percentages) != participant_count:
            raise SettlementValidationError("Debes indicar el porcentaje de cada participante")
        if any(val is None or val < ZERO for val in percentages):
            raise SettlementValidationError("Todos los porcentajes deben ser mayores o iguales a 0")

        quantized_pcts = [val.quantize(Decimal("0.01")) for val in percentages if val is not None]
        pct_sum = sum(quantized_pcts, ZERO)
        if pct_sum != ONE_HUNDRED:
            raise SettlementValidationError(
                f"La suma de los porcentajes debe ser exactamente 100.00% (actual: {pct_sum:.2f}%)"
            )

        floor_cents: list[int] = []
        for pct in quantized_pcts:
            exact = (Decimal(total_cents) * pct) / ONE_HUNDRED
            floor_cents.append(int(exact.to_integral_value(rounding=ROUND_DOWN)))

        remainder = total_cents - sum(floor_cents)
        eligible_indices = [idx for idx, pct in enumerate(quantized_pcts) if pct > ZERO]
        for idx in eligible_indices[:remainder]:
            floor_cents[idx] += 1

        return [from_cents(c) for c in floor_cents]

    raise SettlementValidationError("Modo de reparto no soportado")


def calculate_settlement_transfers(
    balances: list[Decimal],
) -> list[tuple[int, int, Decimal]]:
    """Pair negative and positive participant balances into minimal transfers.

    Returns list of `(debtor_index, creditor_index, amount)` tuples.
    """
    creditors: list[list[int]] = []
    debtors: list[list[int]] = []

    for idx, balance in enumerate(balances):
        cents = to_cents(balance)
        if cents > 0:
            creditors.append([idx, cents])
        elif cents < 0:
            debtors.append([idx, -cents])

    # Largest amounts first, breaking ties deterministically by participant order.
    creditors.sort(key=lambda item: (-item[1], item[0]))
    debtors.sort(key=lambda item: (-item[1], item[0]))

    transfers: list[tuple[int, int, Decimal]] = []
    c_ptr = 0
    d_ptr = 0

    while d_ptr < len(debtors) and c_ptr < len(creditors):
        debtor_idx, debtor_owed = debtors[d_ptr]
        creditor_idx, creditor_due = creditors[c_ptr]

        transfer_cents = min(debtor_owed, creditor_due)
        if transfer_cents > 0:
            transfers.append((debtor_idx, creditor_idx, from_cents(transfer_cents)))

        debtors[d_ptr][1] -= transfer_cents
        creditors[c_ptr][1] -= transfer_cents

        if debtors[d_ptr][1] == 0:
            d_ptr += 1
        if creditors[c_ptr][1] == 0:
            c_ptr += 1

    return transfers
