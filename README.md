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
| `STRIPE_SECRET_KEY` | Stripe key, turns on paid live show tickets |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret (`/api/v1/billing/webhook`) |
| `SUPABASE_URL` | Supabase project URL, used by the payment webhook |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role key, used by the payment webhook only |

Changing a variable needs a new deployment before it takes effect.

## Database

Migrations live in `supabase/migrations`. `00006_paid_live_shows.sql` adds paid live show tickets.
