/** Rounds to tetri; null when the value is not a positive amount. */
export function normalizeOfferAmount(value: unknown): number | null {
  const amount = typeof value === "number" ? value : Number(String(value ?? "").trim().replace(",", ".") || NaN)
  if (!Number.isFinite(amount)) return null
  const rounded = Math.round(amount * 100) / 100
  return rounded > 0 && rounded <= 99_999_999.99 ? rounded : null
}

/** One-tap discounts. Whole lari where possible; only values strictly below the price. */
export function quickOfferAmounts(price: number, percents: readonly number[] = [10, 15, 20]) {
  const amounts = percents.map((percent) => {
    const raw = price * (1 - percent / 100)
    return { percent, amount: price >= 10 ? Math.round(raw) : Math.round(raw * 100) / 100 }
  })
  return amounts.filter((item, index) =>
    item.amount > 0 && item.amount < price && amounts.findIndex((other) => other.amount === item.amount) === index)
}

export function offerMessage(amount: number) {
  return `გთავაზობ ${Number.isInteger(amount) ? amount : amount.toFixed(2)} ₾-ს.`
}
