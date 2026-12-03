import { applyRate } from "./money.js";
/** Trade discount (خصم تجاري): invoice is normally recorded at NET; no separate account. */
export function tradeDiscount(gross, rateBp) {
    const discount = applyRate(gross, rateBp);
    return { gross, discount, net: gross - discount };
}
/**
 * Cash discount (خصم نقدي): applied ONLY when settlement terms are actually met.
 * `eligible` must come from the user's confirmed terms — it is never assumed.
 */
export function cashDiscount(net, rateBp, eligible) {
    const discount = eligible ? applyRate(net, rateBp) : 0;
    return { gross: net, discount, net: net - discount };
}
