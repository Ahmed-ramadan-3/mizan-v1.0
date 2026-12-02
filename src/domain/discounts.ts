import { type Money, applyRate } from "./money.js";

export interface DiscountResult { gross: Money; discount: Money; net: Money }

/** Trade discount (خصم تجاري): invoice is normally recorded at NET; no separate account. */
export function tradeDiscount(gross: Money, rateBp: number): DiscountResult {
  const discount = applyRate(gross, rateBp);
  return { gross, discount, net: gross - discount };
}

/**
 * Cash discount (خصم نقدي): applied ONLY when settlement terms are actually met.
 * `eligible` must come from the user's confirmed terms — it is never assumed.
 */
export function cashDiscount(net: Money, rateBp: number, eligible: boolean): DiscountResult {
  const discount = eligible ? applyRate(net, rateBp) : 0;
  return { gross: net, discount, net: net - discount };
}
