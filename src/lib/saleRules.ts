import type { CartItem } from "../types";

export interface SaleTotals {
  subtotal: number;
  itemDiscounts: number;
  discountTotal: number;
  total: number;
}

export function calculateSaleTotals(cart: CartItem[], globalDiscount: number): SaleTotals {
  const subtotal = cart.reduce(
    (sum, item) => sum + Math.max(0, item.product.precoVenda) * Math.max(0, item.quantidade),
    0
  );
  const itemDiscounts = cart.reduce((sum, item) => sum + Math.max(0, item.desconto), 0);
  const requestedDiscount = Math.max(0, globalDiscount) + itemDiscounts;
  const discountTotal = Math.min(requestedDiscount, subtotal);

  return {
    subtotal,
    itemDiscounts,
    discountTotal,
    total: Math.max(subtotal - discountTotal, 0)
  };
}
