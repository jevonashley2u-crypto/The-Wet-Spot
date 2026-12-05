import { supabase } from './supabase';

export type PurchaseKind = 'unlock' | 'subscription' | 'chat_pass' | 'live_ticket' | 'tip' | 'growth_pro';

export const money = (cents: number | null | undefined) => `$${((cents || 0) / 100).toFixed(2)}`;

/** Dollars typed by a person -> cents, or null if it isn't a valid amount. */
export const toCents = (dollars: string): number | null => {
  const n = Number(dollars.replace(/[$,\s]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
};

/**
 * Starts a purchase. The server sets the price and sends the buyer to the secure payment page.
 * Returns an error message to show, or nothing if the browser is being redirected.
 */
export async function startPurchase(kind: PurchaseKind, targetId: string, tipCents?: number): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return 'Please sign in first.';
  try {
    const res = await fetch('/api/v1/pay/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ kind, target_id: targetId, tip_cents: tipCents ?? null }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const d = body?.detail;
      return typeof d === 'string' ? d : d?.message || 'Payment could not be started.';
    }
    if (body.checkout_url) {
      window.location.href = body.checkout_url;
      return null;
    }
    return 'Payment could not be started.';
  } catch {
    return 'Network problem. Try again.';
  }
}
