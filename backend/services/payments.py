"""
Payments for The Wet Spot, built for CCBill (an adult-approved processor).

Flow
  1. A signed-in fan asks to buy something: POST /api/v1/pay/checkout {kind, target_id}.
     The server looks up the real price itself, records a *pending* payment, and returns a
     CCBill FlexForm link with that price (signed with the CCBill salt so it can't be edited).
  2. The fan pays on CCBill's page.
  3. CCBill calls POST /api/v1/pay/ccbill/webhook. We check it really came from CCBill, mark the
     payment succeeded, and deliver what was bought (unlocked post, show ticket, chat pass,
     subscription, or tip). Refunds and chargebacks take it back.

Nothing here charges anyone until these Vercel settings exist:
  CCBILL_ACCOUNT, CCBILL_SUBACCOUNT, CCBILL_FLEXFORM_ID, CCBILL_SALT, CCBILL_WEBHOOK_KEY,
  SUPABASE_SERVICE_ROLE_KEY
Optional: PLATFORM_FEE_PERCENT (default 20), PAYMENT_HOLD_DAYS (default 7).
"""
import hashlib
import ipaddress
import json
import os
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Header, HTTPException, Request
from pydantic import BaseModel

router = APIRouter(prefix="/api/v1/pay", tags=["Payments"])

SUPABASE_URL = os.getenv("SUPABASE_URL") or os.getenv("VITE_SUPABASE_URL") or "https://wzeppdvxpqflkefozipv.supabase.co"
SUPABASE_ANON_KEY = (
    os.getenv("SUPABASE_ANON_KEY")
    or os.getenv("VITE_SUPABASE_ANON_KEY")
    or "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind6ZXBwZHZ4cHFmbGtlZm96aXB2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE1NzMwMzEsImV4cCI6MjA5NzE0OTAzMX0.zSkbjs4-rQklVTp6FmE8drkpRun9ZbddBxBhpuHKgEw"
)
FLEXFORM_BASE = "https://api.ccbill.com/wap-frontflex/flexforms/"
USD = "840"
CCBILL_NETWORKS = [ipaddress.ip_network(n) for n in (
    "64.38.212.0/24", "64.38.215.0/24", "64.38.240.0/24", "64.38.241.0/24")]

KINDS = ("unlock", "subscription", "chat_pass", "live_ticket", "tip", "growth_pro")
RECURRING = ("subscription", "growth_pro")
ACCESS_DAYS = 30  # subscriptions renew every 30 days; chat passes last 30 days


def _cfg() -> dict:
    return {
        "account": os.getenv("CCBILL_ACCOUNT", "").strip(),
        "subaccount": os.getenv("CCBILL_SUBACCOUNT", "").strip(),
        "flexform": os.getenv("CCBILL_FLEXFORM_ID", "").strip(),
        "salt": os.getenv("CCBILL_SALT", "").strip(),
        "webhook_key": os.getenv("CCBILL_WEBHOOK_KEY", "").strip(),
        "service_key": os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip(),
        "fee_percent": int(os.getenv("PLATFORM_FEE_PERCENT", "20")),
        "hold_days": int(os.getenv("PAYMENT_HOLD_DAYS", "7")),
    }


def _ready(c: dict) -> bool:
    return all(c[k] for k in ("account", "subaccount", "flexform", "salt", "webhook_key", "service_key"))


# ---------------------------------------------------------------------------
# Supabase helpers
# ---------------------------------------------------------------------------
def _user_headers(jwt: str) -> dict:
    return {"apikey": SUPABASE_ANON_KEY, "Authorization": f"Bearer {jwt}", "Content-Type": "application/json"}


def _admin_headers(c: dict) -> dict:
    return {"apikey": c["service_key"], "Authorization": f"Bearer {c['service_key']}",
            "Content-Type": "application/json", "Prefer": "return=representation"}


def _rest(method: str, path: str, headers: dict, **kw):
    r = httpx.request(method, f"{SUPABASE_URL}/rest/v1/{path}", headers=headers, timeout=15, **kw)
    if r.status_code >= 400:
        raise HTTPException(status_code=502, detail=f"Database error ({r.status_code})")
    return r.json() if r.content else None


def _one(rows):
    return rows[0] if rows else None


def _bearer(authorization: str | None) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Please sign in.")
    return authorization.split(" ", 1)[1].strip()


def _current_user(jwt: str) -> dict:
    r = httpx.get(f"{SUPABASE_URL}/auth/v1/user", headers=_user_headers(jwt), timeout=10)
    if r.status_code != 200:
        raise HTTPException(status_code=401, detail="Your session has expired. Please sign in again.")
    return r.json()


def _rpc_user(jwt: str, fn: str, args: dict):
    return _rest("POST", f"rpc/{fn}", _user_headers(jwt), json=args)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(d: datetime) -> str:
    return d.isoformat()


# ---------------------------------------------------------------------------
# Pricing: the server decides what something costs, never the browser
# ---------------------------------------------------------------------------
def _quote(c: dict, jwt: str, user_id: str, kind: str, target_id: str, tip_cents: int | None) -> dict:
    admin = _admin_headers(c)
    if kind == "unlock":
        post = _one(_rest("GET", "posts", admin, params={
            "select": "id,creator_id,visibility,price_cents,status", "id": f"eq.{target_id}"}))
        if not post or post["visibility"] != "paid" or not post.get("price_cents"):
            raise HTTPException(404, "This post isn't for sale.")
        if _one(_rest("GET", "post_unlocks", admin, params={
                "select": "post_id", "post_id": f"eq.{target_id}", "buyer_id": f"eq.{user_id}"})):
            raise HTTPException(409, "You already unlocked this post.")
        return {"creator_id": post["creator_id"], "cents": int(post["price_cents"]), "label": "Unlock post"}

    if kind in ("subscription", "chat_pass", "tip"):
        settings = _one(_rest("GET", "creator_settings", admin, params={
            "select": "creator_id,subscription_price_cents,chat_price_cents", "creator_id": f"eq.{target_id}"}))
        if not settings:
            raise HTTPException(404, "Creator not found.")
        if kind == "subscription":
            cents = settings.get("subscription_price_cents") or 0
            if cents < 100:
                raise HTTPException(400, "This creator hasn't set a subscription price.")
            if _rest("POST", "rpc/has_active_subscription", admin, json={"p_fan": user_id, "p_creator": target_id}):
                raise HTTPException(409, "You're already subscribed.")
            return {"creator_id": target_id, "cents": int(cents), "label": "Monthly subscription"}
        if kind == "chat_pass":
            cents = settings.get("chat_price_cents") or 0
            if cents < 100:
                raise HTTPException(400, "Messaging this creator is free.")
            return {"creator_id": target_id, "cents": int(cents), "label": "30-day private chat"}
        if not tip_cents or not 100 <= tip_cents <= 50000:
            raise HTTPException(400, "Tips can be $1 to $500.")
        return {"creator_id": target_id, "cents": int(tip_cents), "label": "Tip"}

    if kind == "live_ticket":
        status = _rpc_user(jwt, "live_join_status", {"p_session": target_id})
        if status in ("host", "ok"):
            raise HTTPException(409, "You already have access to this show.")
        if status != "needs_ticket":
            raise HTTPException(403, "Tickets aren't available for this show.")
        show = _one(_rest("GET", "live_sessions", admin, params={
            "select": "id,creator_id,ticket_price_cents", "id": f"eq.{target_id}"}))
        if not show or not show.get("ticket_price_cents"):
            raise HTTPException(404, "Show not found.")
        return {"creator_id": show["creator_id"], "cents": int(show["ticket_price_cents"]), "label": "Live show ticket"}

    raise HTTPException(400, "Unknown purchase type.")


def _money(cents: int) -> str:
    return f"{cents / 100:.2f}"


def _flexform_url(c: dict, kind: str, cents: int, payment_id: str) -> str:
    price = _money(cents)
    params = {"clientAccnum": c["account"], "clientSubacc": c["subaccount"], "initialPrice": price,
              "initialPeriod": str(ACCESS_DAYS), "currencyCode": USD}
    if kind in RECURRING:
        params.update({"recurringPrice": price, "recurringPeriod": str(ACCESS_DAYS), "numRebills": "99"})
        raw = f"{price}{ACCESS_DAYS}{price}{ACCESS_DAYS}99{USD}{c['salt']}"
    else:
        raw = f"{price}{ACCESS_DAYS}{USD}{c['salt']}"
    params["formDigest"] = hashlib.md5(raw.encode()).hexdigest()
    params["X-payment_id"] = payment_id  # comes back to us in the webhook
    return FLEXFORM_BASE + c["flexform"] + "?" + urlencode(params)


def start_checkout(jwt: str, kind: str, target_id: str, tip_cents: int | None = None) -> dict:
    c = _cfg()
    if kind not in KINDS:
        raise HTTPException(400, "Unknown purchase type.")
    user = _current_user(jwt)
    if not _ready(c):
        raise HTTPException(503, "Payments open soon. Nothing has been charged.")
    if not _rpc_user(jwt, "is_adult", {}):
        raise HTTPException(403, "Purchases are for verified adults (18+).")

    if kind == "growth_pro":
        if _rpc_user(jwt, "has_growth_pro", {}):
            raise HTTPException(409, "You already have Growth Pro.")
        if not _rpc_user(jwt, "is_creator", {}):
            raise HTTPException(403, "Growth Pro is for creators.")
        cents = int(os.getenv("GROWTH_PRO_PRICE_CENTS", "2500"))
        row = _one(_rest("POST", "platform_payments", _admin_headers(c), json={
            "user_id": user["id"], "kind": "growth_pro", "amount_cents": cents, "status": "pending", "provider": "ccbill"}))
        return {"checkout_url": _flexform_url(c, kind, cents, "gp-" + row["id"]), "label": "Growth Pro", "amount_cents": cents}

    q = _quote(c, jwt, user["id"], kind, target_id, tip_cents)
    if q["creator_id"] == user["id"]:
        raise HTTPException(400, "You can't buy your own content.")
    if not _rest("POST", "rpc/is_verified_creator", _admin_headers(c), json={"uid": q["creator_id"]}):
        raise HTTPException(403, "This creator can't accept payments yet.")

    fee = round(q["cents"] * c["fee_percent"] / 100)
    payment = _one(_rest("POST", "payments", _admin_headers(c), json={
        "payer_id": user["id"], "creator_id": q["creator_id"], "kind": kind, "target_id": target_id,
        "post_id": target_id if kind == "unlock" else None,
        "gross_cents": q["cents"], "platform_fee_cents": fee, "net_cents": q["cents"] - fee,
        "status": "pending", "provider": "ccbill",
    }))
    return {"checkout_url": _flexform_url(c, kind, q["cents"], payment["id"]), "label": q["label"],
            "amount_cents": q["cents"]}


class CheckoutRequest(BaseModel):
    kind: str
    target_id: str
    tip_cents: int | None = None


@router.get("/status")
def pay_status():
    c = _cfg()
    return {"provider": "ccbill", "ready": _ready(c), "fee_percent": c["fee_percent"], "hold_days": c["hold_days"]}


@router.post("/checkout")
def checkout(req: CheckoutRequest, authorization: str | None = Header(None)):
    return start_checkout(_bearer(authorization), req.kind, req.target_id, req.tip_cents)


# ---------------------------------------------------------------------------
# CCBill webhook
# ---------------------------------------------------------------------------
def _client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for", "")
    return (fwd.split(",")[0].strip() if fwd else "") or request.headers.get("x-real-ip", "") or (
        request.client.host if request.client else "")


def _from_ccbill(ip: str) -> bool:
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return False
    return any(addr in n for n in CCBILL_NETWORKS)


async def _body(request: Request) -> dict:
    raw = await request.body()
    if "json" in request.headers.get("content-type", ""):
        try:
            data = json.loads(raw or b"{}")
            return data if isinstance(data, dict) else {}
        except ValueError:
            return {}
    form = await request.form()
    return {k: v for k, v in form.items()}


def _pass_through(data: dict, key: str) -> str | None:
    for k in (f"X-{key}", key, f"x-{key}", f"X_{key}"):
        if data.get(k):
            return str(data[k])
    return None


def _deliver(c: dict, p: dict):
    """Give the buyer what they paid for."""
    admin = _admin_headers(c)
    up = {**admin, "Prefer": "resolution=merge-duplicates,return=minimal"}
    kind, buyer, creator, target = p["kind"], p["payer_id"], p["creator_id"], p.get("target_id")
    until = _iso(_now() + timedelta(days=ACCESS_DAYS))
    if kind == "unlock":
        _rest("POST", "post_unlocks", up, json={"post_id": target, "buyer_id": buyer, "payment_id": p["id"]})
    elif kind == "live_ticket":
        _rest("POST", "live_tickets", up, json={"session_id": target, "user_id": buyer, "payment_id": p["id"]})
    elif kind == "chat_pass":
        _rest("POST", "chat_passes", up, json={"fan_id": buyer, "creator_id": creator, "expires_at": until,
                                                "payment_id": p["id"]})
    elif kind == "subscription":
        existing = _one(_rest("GET", "subscriptions", admin, params={
            "select": "id", "fan_id": f"eq.{buyer}", "creator_id": f"eq.{creator}", "order": "created_at.desc",
            "limit": "1"}))
        row = {"status": "active", "provider": "ccbill", "provider_subscription_id": p.get("subscription_ref"),
               "price_cents": p["gross_cents"], "current_period_end": until, "cancel_at_period_end": False,
               "updated_at": _iso(_now())}
        if existing:
            _rest("PATCH", "subscriptions", admin, params={"id": f"eq.{existing['id']}"}, json=row)
        else:
            _rest("POST", "subscriptions", admin, json={**row, "fan_id": buyer, "creator_id": creator})


def _take_back(c: dict, p: dict):
    admin = _admin_headers(c)
    kind, buyer, creator, target = p["kind"], p["payer_id"], p["creator_id"], p.get("target_id")
    if kind == "unlock":
        _rest("DELETE", "post_unlocks", admin, params={"post_id": f"eq.{target}", "buyer_id": f"eq.{buyer}"})
    elif kind == "live_ticket":
        _rest("DELETE", "live_tickets", admin, params={"session_id": f"eq.{target}", "user_id": f"eq.{buyer}"})
    elif kind == "chat_pass":
        _rest("DELETE", "chat_passes", admin, params={"fan_id": f"eq.{buyer}", "creator_id": f"eq.{creator}"})
    elif kind == "subscription":
        _rest("PATCH", "subscriptions", admin, params={"fan_id": f"eq.{buyer}", "creator_id": f"eq.{creator}",
                                                        "provider": "eq.ccbill"},
              json={"status": "expired", "current_period_end": _iso(_now()), "updated_at": _iso(_now())})


@router.post("/ccbill/webhook")
async def ccbill_webhook(request: Request):
    c = _cfg()
    if not _ready(c):
        raise HTTPException(503, "Payments not configured")
    if request.query_params.get("key") != c["webhook_key"]:
        raise HTTPException(403, "Forbidden")
    if not _from_ccbill(_client_ip(request)):
        raise HTTPException(403, "Forbidden")

    event = request.query_params.get("eventType", "")
    data = await _body(request)
    admin = _admin_headers(c)
    sub_id = str(data.get("subscriptionId") or "")

    if event == "NewSaleSuccess":
        digest = str(data.get("dynamicPricingValidationDigest") or "")
        if hashlib.md5(f"{sub_id}1{c['salt']}".encode()).hexdigest() != digest:
            raise HTTPException(400, "Bad digest")
        payment_id = _pass_through(data, "payment_id")
        if payment_id and payment_id.startswith("gp-"):
            return _growth_pro_sale(c, data, payment_id[3:], sub_id)
        p = _one(_rest("GET", "payments", admin, params={"select": "*", "id": f"eq.{payment_id}"})) if payment_id else None
        if not p:
            return {"ok": True, "note": "unknown payment"}
        if p["status"] != "pending":
            return {"ok": True, "note": "already handled"}
        billed = str(data.get("billedInitialPrice") or data.get("accountingInitialPrice") or "")
        try:
            if round(float(billed) * 100) != p["gross_cents"]:
                raise HTTPException(400, "Amount mismatch")
        except ValueError:
            raise HTTPException(400, "Amount missing")
        p = _one(_rest("PATCH", "payments", admin, params={"id": f"eq.{p['id']}", "status": "eq.pending"}, json={
            "status": "succeeded", "provider_ref": str(data.get("transactionId") or sub_id),
            "subscription_ref": sub_id, "available_at": _iso(_now() + timedelta(days=c["hold_days"]))}))
        if p:
            _deliver(c, p)
        return {"ok": True}

    if event == "NewSaleFailure":
        payment_id = _pass_through(data, "payment_id")
        if payment_id and payment_id.startswith("gp-"):
            _rest("PATCH", "platform_payments", admin, params={"id": f"eq.{payment_id[3:]}", "status": "eq.pending"},
                  json={"status": "failed"})
        elif payment_id:
            _rest("PATCH", "payments", admin, params={"id": f"eq.{payment_id}", "status": "eq.pending"},
                  json={"status": "failed"})
        return {"ok": True}

    if sub_id and _one(_rest("GET", "platform_payments", admin, params={"select": "id", "subscription_ref": f"eq.{sub_id}", "limit": "1"})):
        return _growth_pro_event(c, event, data, sub_id)

    original = _one(_rest("GET", "payments", admin, params={
        "select": "*", "subscription_ref": f"eq.{sub_id}", "order": "created_at.desc", "limit": "1"})) if sub_id else None
    if not original:
        return {"ok": True, "note": "unknown subscription"}

    if event == "RenewalSuccess" and original["kind"] == "subscription":
        renewal_ref = str(data.get("transactionId") or "")
        if renewal_ref and _one(_rest("GET", "payments", admin, params={"select": "id", "provider_ref": f"eq.{renewal_ref}"})):
            return {"ok": True, "note": "already handled"}
        p = _one(_rest("POST", "payments", admin, json={
            "payer_id": original["payer_id"], "creator_id": original["creator_id"], "kind": "subscription",
            "target_id": original.get("target_id"), "gross_cents": original["gross_cents"],
            "platform_fee_cents": original["platform_fee_cents"], "net_cents": original["net_cents"],
            "status": "succeeded", "provider": "ccbill", "provider_ref": renewal_ref or None,
            "subscription_ref": sub_id, "available_at": _iso(_now() + timedelta(days=c["hold_days"]))}))
        _deliver(c, p)
    elif event == "Cancellation" and original["kind"] == "subscription":
        _rest("PATCH", "subscriptions", admin, params={"provider_subscription_id": f"eq.{sub_id}"},
              json={"cancel_at_period_end": True, "updated_at": _iso(_now())})
    elif event == "Expiration" and original["kind"] == "subscription":
        _rest("PATCH", "subscriptions", admin, params={"provider_subscription_id": f"eq.{sub_id}"},
              json={"status": "expired", "updated_at": _iso(_now())})
    elif event in ("Refund", "Chargeback", "Void"):
        _rest("PATCH", "payments", admin, params={"id": f"eq.{original['id']}"}, json={"status": "refunded"})
        _take_back(c, original)
    return {"ok": True}


# ---------------------------------------------------------------------------
# Growth Pro (paid to the platform, not to a creator)
# ---------------------------------------------------------------------------
def _growth_pro_sale(c: dict, data: dict, row_id: str, sub_id: str):
    admin = _admin_headers(c)
    row = _one(_rest("GET", "platform_payments", admin, params={"select": "*", "id": f"eq.{row_id}"}))
    if not row or row["status"] != "pending":
        return {"ok": True, "note": "already handled"}
    billed = str(data.get("billedInitialPrice") or data.get("accountingInitialPrice") or "0")
    try:
        if round(float(billed) * 100) != row["amount_cents"]:
            raise HTTPException(400, "Amount mismatch")
    except ValueError:
        raise HTTPException(400, "Amount missing")
    _rest("PATCH", "platform_payments", admin, params={"id": f"eq.{row_id}", "status": "eq.pending"}, json={
        "status": "succeeded", "provider_ref": str(data.get("transactionId") or sub_id), "subscription_ref": sub_id})
    _rest("POST", "growth_pro", {**admin, "Prefer": "resolution=merge-duplicates,return=minimal"}, json={
        "user_id": row["user_id"], "status": "active", "provider_subscription_id": sub_id,
        "price_cents": row["amount_cents"], "current_period_end": _iso(_now() + timedelta(days=ACCESS_DAYS)),
        "cancel_at_period_end": False, "updated_at": _iso(_now())})
    return {"ok": True}


def _growth_pro_event(c: dict, event: str, data: dict, sub_id: str):
    admin = _admin_headers(c)
    first = _one(_rest("GET", "platform_payments", admin, params={
        "select": "*", "subscription_ref": f"eq.{sub_id}", "order": "created_at.desc", "limit": "1"}))
    where = {"provider_subscription_id": f"eq.{sub_id}"}
    if event == "RenewalSuccess":
        ref = str(data.get("transactionId") or "")
        if ref and _one(_rest("GET", "platform_payments", admin, params={"select": "id", "provider_ref": f"eq.{ref}"})):
            return {"ok": True, "note": "already handled"}
        _rest("POST", "platform_payments", admin, json={
            "user_id": first["user_id"], "kind": "growth_pro", "amount_cents": first["amount_cents"],
            "status": "succeeded", "provider": "ccbill", "provider_ref": ref or None, "subscription_ref": sub_id})
        _rest("PATCH", "growth_pro", admin, params=where, json={
            "status": "active", "current_period_end": _iso(_now() + timedelta(days=ACCESS_DAYS)), "updated_at": _iso(_now())})
    elif event == "Cancellation":
        _rest("PATCH", "growth_pro", admin, params=where, json={"status": "canceled", "cancel_at_period_end": True, "updated_at": _iso(_now())})
    elif event == "Expiration":
        _rest("PATCH", "growth_pro", admin, params=where, json={"status": "expired", "updated_at": _iso(_now())})
    elif event in ("Refund", "Chargeback", "Void"):
        _rest("PATCH", "platform_payments", admin, params={"id": f"eq.{first['id']}"}, json={"status": "refunded"})
        _rest("PATCH", "growth_pro", admin, params=where, json={"status": "expired", "current_period_end": _iso(_now()), "updated_at": _iso(_now())})
    return {"ok": True}
