"""
Growth Pro: AI growth tools for creators (captions, fan replies, pricing, content plans, coach).

Only creators with an active, paid Growth Pro plan can use these (no free access, so the AI bill is always covered).
Needs one Vercel setting: ANTHROPIC_API_KEY (preferred) or GEMINI_API_KEY.
Optional: AI_MODEL, AI_DAILY_LIMIT (default 60 requests per creator per day).
"""
import json
import os
import re

import httpx
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from services.payments import (SUPABASE_URL, _admin_headers, _bearer, _cfg, _current_user, _rest, _rpc_user)

router = APIRouter(prefix="/api/v1/ai", tags=["Growth Pro AI"])

SYSTEM = """You are the Growth Pro assistant inside The Wet Spot, an 18+ creator platform where verified adult creators
sell subscriptions, pay-to-unlock posts, paid private chat, tips and paid live shows. You help creators grow and earn.

Rules you always follow:
- Write flirty, confident, teasing marketing copy, but never sexually explicit descriptions.
- Everyone involved is an adult. Never reference minors, school ages, "teen", age-play, family role-play, or anything implying youth.
- Never suggest non-consensual themes, drugs, violence, or meeting fans in person / sharing personal contact details or
  off-platform payment (it breaks platform and card-network rules and is unsafe).
- Be practical and specific. Prices in US dollars. Keep each item short enough to paste.
- Reply with JSON only, exactly in the shape requested. No markdown, no commentary outside the JSON."""


def _ai_key():
    a, g = os.getenv("ANTHROPIC_API_KEY", "").strip(), os.getenv("GEMINI_API_KEY", "").strip()
    return ("anthropic", a) if a else ("gemini", g) if g else (None, None)


def _call_model(prompt: str, history: list[dict] | None = None, max_tokens: int = 900) -> str:
    provider, key = _ai_key()
    if not provider:
        raise HTTPException(503, "Growth Pro AI is switching on soon.")
    msgs = (history or []) + [{"role": "user", "content": prompt}]
    try:
        if provider == "anthropic":
            r = httpx.post("https://api.anthropic.com/v1/messages", timeout=60, headers={
                "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json"},
                json={"model": os.getenv("AI_MODEL", "claude-haiku-5-5"), "max_tokens": max_tokens,
                      "system": SYSTEM, "messages": msgs})
            r.raise_for_status()
            return "".join(b.get("text", "") for b in r.json().get("content", []))
        model = os.getenv("AI_MODEL", "gemini-2.5-flash")
        r = httpx.post(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                       params={"key": key}, timeout=60, json={
                           "systemInstruction": {"parts": [{"text": SYSTEM}]},
                           "contents": [{"role": "model" if m["role"] == "assistant" else "user",
                                         "parts": [{"text": m["content"]}]} for m in msgs],
                           "generationConfig": {"maxOutputTokens": max_tokens, "responseMimeType": "application/json"}})
        r.raise_for_status()
        parts = r.json()["candidates"][0]["content"]["parts"]
        return "".join(p.get("text", "") for p in parts)
    except httpx.HTTPError:
        raise HTTPException(502, "The AI service didn't answer. Try again in a moment.")
    except (KeyError, IndexError):
        raise HTTPException(502, "The AI couldn't write that one. Try rewording it.")


def _json(text: str) -> dict:
    m = re.search(r"\{.*\}", text, re.S)
    try:
        return json.loads(m.group(0) if m else text)
    except (ValueError, AttributeError):
        raise HTTPException(502, "The AI answer came back garbled. Try again.")


def _gate(authorization: str | None) -> tuple[str, dict]:
    """Signed in + Growth Pro + under today's limit."""
    jwt = _bearer(authorization)
    user = _current_user(jwt)
    if not _rpc_user(jwt, "has_growth_pro", {}):
        raise HTTPException(402, "Growth Pro is a paid plan. Upgrade to use the AI tools.")
    c = _cfg()
    if not c["service_key"]:
        raise HTTPException(503, "Growth Pro AI is switching on soon.")  # can't count usage without it
    if True:
        ok = _rest("POST", "rpc/use_ai_request", _admin_headers(c),
                   json={"p_user": user["id"], "p_limit": int(os.getenv("AI_DAILY_LIMIT", "60"))})
        if ok is False:
            raise HTTPException(429, "You've hit today's AI limit. It resets at midnight.")
    return jwt, user


def _stats(jwt: str) -> dict:
    try:
        return _rpc_user(jwt, "creator_growth_stats", {}) or {}
    except HTTPException:
        return {}


def _clip(s: str, n: int) -> str:
    return (s or "").strip()[:n]


class CaptionReq(BaseModel):
    topic: str = Field(..., max_length=500)
    tone: str = "flirty"
    where: str = "wetspot"


class ReplyReq(BaseModel):
    fan_message: str = Field(..., max_length=1500)
    goal: str = "upsell"


class IdeasReq(BaseModel):
    niche: str = Field("", max_length=300)


class CoachMsg(BaseModel):
    role: str
    content: str = Field(..., max_length=2000)


class CoachReq(BaseModel):
    messages: list[CoachMsg] = Field(..., max_length=20)


@router.get("/status")
def ai_status(authorization: str | None = Header(None)):
    provider, _ = _ai_key()
    out = {"ai_ready": bool(provider), "price_cents": int(os.getenv("GROWTH_PRO_PRICE_CENTS", "2500"))}
    if authorization:
        try:
            out["has_growth_pro"] = bool(_rpc_user(_bearer(authorization), "has_growth_pro", {}))
        except HTTPException:
            out["has_growth_pro"] = False
    return out


@router.post("/captions")
def captions(req: CaptionReq, authorization: str | None = Header(None)):
    _gate(authorization)
    where = {"wetspot": "a post on The Wet Spot", "teaser": "a safe-for-work teaser on X, Reddit or Instagram that drives fans to The Wet Spot (no nudity words; platform-safe)"}.get(req.where, "a post on The Wet Spot")
    out = _json(_call_model(
        f"Write 3 different captions for {where}. Tone: {_clip(req.tone, 40)}. What the post is about: {_clip(req.topic, 500)}.\n"
        'Also give 8 hashtags. JSON shape: {"captions": ["...", "...", "..."], "hashtags": ["#..."]}'))
    return {"captions": [str(x) for x in out.get("captions", [])][:3], "hashtags": [str(x) for x in out.get("hashtags", [])][:10]}


@router.post("/fan-reply")
def fan_reply(req: ReplyReq, authorization: str | None = Header(None)):
    _gate(authorization)
    goals = {"upsell": "warmly thank them and invite them to unlock paid content or a private chat",
             "thank": "make them feel appreciated so they stay subscribed",
             "retain": "win back a fan who seems about to leave, without sounding desperate",
             "boundary": "kindly but firmly decline an inappropriate or off-platform request and redirect to what's on offer"}
    out = _json(_call_model(
        f"A fan sent this private message:\n\"\"\"{_clip(req.fan_message, 1500)}\"\"\"\n"
        f"Write 3 different replies the creator could send. Goal: {goals.get(req.goal, goals['upsell'])}.\n"
        'JSON shape: {"replies": ["...", "...", "..."]}'))
    return {"replies": [str(x) for x in out.get("replies", [])][:3]}


@router.post("/pricing")
def pricing(authorization: str | None = Header(None)):
    jwt, _ = _gate(authorization)
    stats = _stats(jwt)
    out = _json(_call_model(
        "Here are this creator's real numbers from the last 30 days (cents where noted):\n"
        f"{json.dumps(stats)}\n"
        "Recommend prices. Typical ranges on fan platforms: subscriptions $5–$25/month, unlocks $5–$40, "
        "30-day private chat $10–$50, live show tickets $5–$30. New creators with few followers should start lower.\n"
        'JSON shape: {"subscription": 9.99, "private_chat": 19.99, "unlock_low": 7.99, "unlock_high": 19.99, '
        '"live_ticket": 9.99, "reasons": ["...", "...", "..."], "next_step": "..."}'))
    return {**out, "stats": stats}


@router.post("/content-plan")
def content_plan(req: IdeasReq, authorization: str | None = Header(None)):
    jwt, _ = _gate(authorization)
    stats = _stats(jwt)
    out = _json(_call_model(
        f"Creator's style/niche: {_clip(req.niche, 300) or 'not given'}. Their numbers: {json.dumps(stats)}.\n"
        "Make a 7-day plan that mixes free posts (to grow followers), subscriber posts, pay-to-unlock posts and one live show. "
        'JSON shape: {"days": [{"day": "Mon", "type": "free|subscribers|unlock|live", "idea": "...", "price": 0, "time": "8 PM"}]}'))
    return {"days": out.get("days", [])[:7]}


@router.post("/coach")
def coach(req: CoachReq, authorization: str | None = Header(None)):
    jwt, _ = _gate(authorization)
    stats = _stats(jwt)
    history = [{"role": "assistant" if m.role == "assistant" else "user", "content": _clip(m.content, 2000)}
               for m in req.messages[:-1]][-10:]
    while history and history[0]["role"] == "assistant":
        history.pop(0)
    last = req.messages[-1].content if req.messages else ""
    out = _json(_call_model(
        f"(Creator's live numbers: {json.dumps(stats)})\nCreator asks: {_clip(last, 2000)}\n"
        'Answer as their growth coach in under 150 words. JSON shape: {"reply": "..."}', history, 700))
    return {"reply": str(out.get("reply", ""))}
