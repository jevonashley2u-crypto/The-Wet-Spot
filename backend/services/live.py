import os
import httpx
import stripe
from fastapi import APIRouter, HTTPException, Header, Query
from pydantic import BaseModel
from livekit import api

router = APIRouter(prefix="/api/v1/live", tags=["Live Streaming"])

LIVEKIT_API_KEY = os.getenv("LIVEKIT_API_KEY")
LIVEKIT_API_SECRET = os.getenv("LIVEKIT_API_SECRET")
LIVEKIT_URL = os.getenv("LIVEKIT_URL")

# Public project values (the same ones the website already ships).
SUPABASE_URL = os.getenv("SUPABASE_URL") or os.getenv("VITE_SUPABASE_URL") or "https://wzeppdvxpqflkefozipv.supabase.co"
SUPABASE_ANON_KEY = (
    os.getenv("SUPABASE_ANON_KEY")
    or os.getenv("VITE_SUPABASE_ANON_KEY")
    or "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind6ZXBwZHZ4cHFmbGtlZm96aXB2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE1NzMwMzEsImV4cCI6MjA5NzE0OTAzMX0.zSkbjs4-rQklVTp6FmE8drkpRun9ZbddBxBhpuHKgEw"
)
SITE_URL = os.getenv("SITE_URL", "https://www.thewetspot.space")
PLATFORM_FEE_PERCENT = int(os.getenv("PLATFORM_FEE_PERCENT", "15"))

# What each join status means for the person asking.
JOIN_MESSAGES = {
    "not_found": "This show doesn't exist.",
    "not_live": "This show isn't live right now.",
    "age_unverified": "Live shows are for verified adults (18+). Your age hasn't been verified yet.",
    "needs_ticket": "This is a paid show. Buy a ticket to watch.",
    "needs_follow": "Follow this creator to watch their show.",
    "needs_subscription": "Subscribe to this creator to watch their show.",
    "blocked": "You can't watch this show.",
}


def _bearer(authorization: str | None) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Please sign in.")
    return authorization.split(" ", 1)[1].strip()


def _sb_headers(user_jwt: str) -> dict:
    return {"apikey": SUPABASE_ANON_KEY, "Authorization": f"Bearer {user_jwt}", "Content-Type": "application/json"}


def _current_user(user_jwt: str) -> dict:
    """Ask Supabase who this token belongs to. Rejects expired or forged tokens."""
    r = httpx.get(f"{SUPABASE_URL}/auth/v1/user", headers=_sb_headers(user_jwt), timeout=10)
    if r.status_code != 200:
        raise HTTPException(status_code=401, detail="Your session has expired. Please sign in again.")
    return r.json()


def _join_status(user_jwt: str, session_id: str) -> str:
    """The database decides who may watch (age check, follows, tickets) via live_join_status()."""
    r = httpx.post(
        f"{SUPABASE_URL}/rest/v1/rpc/live_join_status",
        headers=_sb_headers(user_jwt),
        json={"p_session": session_id},
        timeout=10,
    )
    if r.status_code != 200:
        raise HTTPException(status_code=400, detail="Couldn't check access to this show.")
    return r.json()


def _handle(user_jwt: str, user_id: str) -> str:
    r = httpx.get(
        f"{SUPABASE_URL}/rest/v1/public_profiles",
        headers=_sb_headers(user_jwt),
        params={"select": "handle", "id": f"eq.{user_id}"},
        timeout=10,
    )
    rows = r.json() if r.status_code == 200 else []
    return rows[0]["handle"] if rows else "viewer"


@router.get("/token")
def get_livekit_token(
    session_id: str = Query(..., description="The live show (live_sessions.id) to join"),
    authorization: str | None = Header(None),
):
    """
    Video access for one live show. The host gets to broadcast; viewers can only watch
    and chat, and only if the database says they may (18+, follows, paid ticket).
    """
    if not LIVEKIT_API_KEY or not LIVEKIT_API_SECRET or not LIVEKIT_URL:
        raise HTTPException(status_code=503, detail="Live video isn't switched on yet.")

    user_jwt = _bearer(authorization)
    user = _current_user(user_jwt)
    status = _join_status(user_jwt, session_id)
    if status not in ("host", "ok"):
        raise HTTPException(status_code=403, detail={"status": status, "message": JOIN_MESSAGES.get(status, "You can't watch this show.")})

    is_host = status == "host"
    grant = api.VideoGrants(
        room_join=True,
        room=session_id,
        can_publish=is_host,
        can_subscribe=True,
        can_publish_data=True,
    )
    token = (
        api.AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET)
        .with_identity(user["id"])
        .with_name(_handle(user_jwt, user["id"]))
        .with_grants(grant)
        .to_jwt()
    )
    return {"token": token, "url": LIVEKIT_URL, "role": "host" if is_host else "viewer"}


class TicketRequest(BaseModel):
    session_id: str


@router.post("/ticket-checkout")
def ticket_checkout(req: TicketRequest, authorization: str | None = Header(None)):
    """Start a Stripe Checkout for one paid show. The Stripe webhook issues the ticket."""
    user_jwt = _bearer(authorization)
    user = _current_user(user_jwt)

    status = _join_status(user_jwt, req.session_id)
    if status in ("host", "ok"):
        return {"already_has_access": True}
    if status != "needs_ticket":
        raise HTTPException(status_code=403, detail={"status": status, "message": JOIN_MESSAGES.get(status, "You can't buy a ticket for this show.")})

    stripe_key = os.getenv("STRIPE_SECRET_KEY")
    if not stripe_key:
        raise HTTPException(status_code=503, detail="Ticket sales aren't switched on yet.")
    stripe.api_key = stripe_key

    r = httpx.get(
        f"{SUPABASE_URL}/rest/v1/live_sessions",
        headers=_sb_headers(user_jwt),
        params={"select": "id,title,creator_id,ticket_price_cents", "id": f"eq.{req.session_id}"},
        timeout=10,
    )
    rows = r.json() if r.status_code == 200 else []
    if not rows or not rows[0].get("ticket_price_cents"):
        raise HTTPException(status_code=404, detail="Show not found.")
    show = rows[0]

    session = stripe.checkout.Session.create(
        mode="payment",
        line_items=[{
            "price_data": {
                "currency": "usd",
                "product_data": {"name": f"Live show ticket: {show['title']}"},
                "unit_amount": int(show["ticket_price_cents"]),
            },
            "quantity": 1,
        }],
        success_url=f"{SITE_URL}/?live={show['id']}&ticket=success",
        cancel_url=f"{SITE_URL}/?live={show['id']}&ticket=canceled",
        metadata={
            "kind": "live_ticket",
            "session_id": show["id"],
            "user_id": user["id"],
            "creator_id": show["creator_id"],
            "price_cents": str(show["ticket_price_cents"]),
        },
    )
    return {"checkout_url": session.url}


def record_live_ticket(supabase_admin, metadata: dict, stripe_ref: str):
    """Called by the Stripe webhook after a ticket payment succeeds."""
    gross = int(metadata.get("price_cents", "0"))
    fee = round(gross * PLATFORM_FEE_PERCENT / 100)
    payment = supabase_admin.table("payments").insert({
        "payer_id": metadata["user_id"],
        "creator_id": metadata["creator_id"],
        "kind": "live_ticket",
        "gross_cents": gross,
        "platform_fee_cents": fee,
        "net_cents": gross - fee,
        "status": "succeeded",
        "provider_ref": stripe_ref,
    }).execute()
    payment_id = payment.data[0]["id"] if payment.data else None
    supabase_admin.table("live_tickets").upsert({
        "session_id": metadata["session_id"],
        "user_id": metadata["user_id"],
        "payment_id": payment_id,
    }).execute()


@router.get("/status")
async def live_status():
    """Is live video set up, and does LiveKit accept our keys? Never returns the keys."""
    if not LIVEKIT_API_KEY or not LIVEKIT_API_SECRET or not LIVEKIT_URL:
        return {"configured": False, "keys_accepted": False}
    http_url = LIVEKIT_URL.replace("wss://", "https://").replace("ws://", "http://")
    lk = api.LiveKitAPI(http_url, LIVEKIT_API_KEY, LIVEKIT_API_SECRET)
    try:
        rooms = await lk.room.list_rooms(api.ListRoomsRequest())
        return {"configured": True, "keys_accepted": True, "active_rooms": len(rooms.rooms)}
    except Exception as e:
        msg = str(e).lower()
        reason = "keys_rejected" if ("401" in msg or "unauth" in msg or "invalid" in msg) else "unreachable"
        return {"configured": True, "keys_accepted": False, "reason": reason}
    finally:
        await lk.aclose()
