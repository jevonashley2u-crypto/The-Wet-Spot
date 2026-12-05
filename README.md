# The Wet Spot

Creator platform at [thewetspot.space](https://www.thewetspot.space): React + Vite front end, FastAPI backend (`/api`) on Vercel, Supabase database and auth, LiveKit for live video.

## Run locally

1. `npm install`
2. `npm run dev` (http://localhost:3000)

## Vercel environment variables

| Name | What it's for |
| --- | --- |
| `LIVEKIT_URL` | LiveKit project WebSocket URL (wss://…livekit.cloud) |
| `LIVEKIT_API_KEY` | LiveKit API key (secret) |
| `LIVEKIT_API_SECRET` | LiveKit API secret (secret) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role key, used by the payment server only (secret) |
| `CCBILL_ACCOUNT` | CCBill client account number |
| `CCBILL_SUBACCOUNT` | CCBill sub-account (4 digits) |
| `CCBILL_FLEXFORM_ID` | FlexForm ID with Dynamic Pricing turned on |
| `CCBILL_SALT` | CCBill encryption key / salt (secret) |
| `CCBILL_WEBHOOK_KEY` | Any long random string; also put it in the webhook URL below (secret) |
| `PLATFORM_FEE_PERCENT` | Platform's cut of each sale. Default 20 |
| `PAYMENT_HOLD_DAYS` | Days before a sale can be paid out (refund/chargeback window). Default 7 |
| `GROWTH_PRO_PRICE_CENTS` | Growth Pro monthly access fee in cents. Default 999 ($9.99). Creators connect their own AI account (Claude, OpenAI or Gemini) and pay it directly; the platform holds no AI key or AI bill |
| `AI_DAILY_LIMIT` | AI requests per creator per day (abuse limit). Default 500 |

Payments stay switched off (fans see "Payments open soon", nothing is charged) until every CCBill variable and the service-role key are set.

### CCBill setup
1. In CCBill Admin, ask Merchant Support to turn on **Dynamic Pricing** for the sub-account and FlexForm.
2. Webhooks: URL `https://www.thewetspot.space/api/v1/pay/ccbill/webhook?key=<CCBILL_WEBHOOK_KEY>`, format URL-encoded or JSON, events NewSaleSuccess, NewSaleFailure, RenewalSuccess, Cancellation, Expiration, Refund, Chargeback, Void.
3. FlexForm approval page: `https://www.thewetspot.space/`.
4. Check `https://www.thewetspot.space/api/v1/pay/status` shows `"ready": true`.

The webhook only accepts calls from CCBill's IP ranges with the right key and a valid CCBill digest.

Changing a variable needs a new deployment before it takes effect.

## Database

Migrations live in `supabase/migrations`. `00006_paid_live_shows.sql` adds paid live show tickets. `00007_creator_money.sql` adds creator ID verification, payout details and requests, paid private chat, and CCBill payment records. `00008_growth_pro.sql` adds the Growth Pro plan, platform payments and AI usage limits. `00009_creator_ai_keys.sql` stores each creator's own AI key encrypted in Supabase Vault.
