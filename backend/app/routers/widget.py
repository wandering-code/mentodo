"""Widgets de iOS con Scriptable (mismo esquema que Gastoenteritis).

- En Ajustes → Widgets de iOS el usuario monta uno o varios widgets con los
  bloques que quiera (tareas de hoy, atrasadas, un proyecto, el parte de
  horas, las vacaciones…) y su aspecto. Se guarda en `User.widget_prefs`.
- El widget del iPhone pide `GET /widget?w=<id o nombre>` con una clave de
  widget (solo `widget:read`) y recibe los bloques ya calculados y ya
  redactados (etiqueta, cifra, detalle, filas…): el script solo dibuja. Así
  la vista previa de la app y el iPhone enseñan exactamente lo mismo.
- `GET /widget/script` sirve ese dibujo. En el iPhone va un cargador mínimo
  que lo descarga cada vez, así los cambios de diseño llegan solos.
- La app usa `POST /widget/preview` (con la sesión) para la vista previa.
"""
import hashlib
import re
import secrets
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import hours as H
from ..auth import current_user
from ..db import get_db
from ..deadline import deadline_key, read_date
from ..models import (
    Card, Label, LabelGroup, Notification, PersonalToken, Project, TimeEntry, User, Vacation, WorkDay,
)
from ..teams import MONTHS, off_dates, teammate_ids, vacations_on

router = APIRouter(prefix="/widget", tags=["widget"])

SCRIPT = Path(__file__).resolve().parent.parent / "static" / "scriptable_widget.js"
MAX_WIDGETS = 8
MAX_BLOCKS = 6
MAX_TOKENS = 10
WIDGET_SCOPES = ["widget:read"]

BlockType = Literal[
    "tasks",  # tareas de un origen (hoy, atrasadas, próximas, To Do, bandeja…): cifra o lista
    "today",  # cómo va el día: hechas de las de hoy, con barra
    "project",  # un proyecto: pendientes, atrasadas y avance
    "projects",  # los proyectos con lo que tienen pendiente
    "hours",  # parte de horas de hoy: salida, sin imputar o trabajado
    "hours_week",  # balance de la semana
    "vacations",  # días que te quedan y las próximas
    "away",  # quién está o va a estar de vacaciones (tú y tu equipo)
    "notifications",  # avisos sin leer
]
Source = Literal["today", "overdue", "week", "upcoming", "todo", "inbox", "done_today"]
TextSize = Literal["off", "s", "m", "l", "xl"]
Accent = Literal["app", "bosque", "salvia", "oceano", "lavanda", "coral", "ambar", "rosa", "menta", "grafito"]

SOURCE_TITLES = {
    "today": "Para hoy", "overdue": "Atrasadas", "week": "Esta semana", "upcoming": "Próximas",
    "todo": "To Do", "inbox": "Bandeja", "done_today": "Hecho hoy",
}
# Mismos colores que la app (frontend/src/lib/palette.js)
COLORS = {
    "gris": "#8a857b", "marron": "#9a6b4b", "naranja": "#d9773a", "ambar": "#c99a1c", "verde": "#4f9a5f",
    "menta": "#2f9d86", "azul": "#3b78b0", "morado": "#7a68c9", "rosa": "#c9567f", "rojo": "#c4513f",
    "bosque": "#1f3228", "salvia": "#5f8a68", "oceano": "#3b78b0", "lavanda": "#7a68c9", "coral": "#d9654f",
    "grafito": "#3d3c39",
}
INBOX_COLOR = "#a29d93"
WEEKDAYS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"]
MONTHS_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]


# ─── Configuración ──────────────────────────────────────────────────────────


class BlockIn(BaseModel):
    type: BlockType
    # Título propio en vez del de serie (vacío: el de serie)
    title: str | None = Field(None, max_length=30)
    # Tareas: de dónde salen
    source: Source | None = None
    # Tareas / Proyectos: solo estos proyectos (0 = la bandeja). Vacío: todos
    projects: list[int] | None = Field(None, max_length=50)
    # Un proyecto: cuál
    project_id: int | None = None
    # Tareas: «total» (la cifra, un dato) o «list» (la lista)
    display: Literal["total", "list"] | None = None
    # Parte de horas de hoy: qué cifra va en grande
    metric: Literal["exit", "pending", "worked"] | None = None
    # Listas: cuántas filas como mucho
    count: int | None = Field(None, ge=1, le=10)

    @model_validator(mode="after")
    def _clean(self):
        if self.type == "project" and not self.project_id:
            raise ValueError("Elige el proyecto del bloque")
        # Cada bloque guarda solo las opciones que usa
        if self.type != "project":
            self.project_id = None
        if self.type == "tasks":
            self.source = self.source or "today"
            self.display = self.display or "list"
        else:
            self.source = self.display = None
        if self.type not in ("tasks", "projects", "today") or not self.projects:
            self.projects = None
        if self.type != "hours":
            self.metric = None
        if self.type not in ("tasks", "projects", "away"):
            self.count = None
        self.title = (self.title or "").strip() or None
        return self


class WidgetIn(BaseModel):
    id: str | None = Field(None, max_length=16)
    name: str = Field(min_length=1, max_length=30)
    blocks: list[BlockIn] = Field(min_length=1, max_length=MAX_BLOCKS)
    # Aspecto: claro/oscuro (o el del iPhone), tono («app»: el de tu perfil) y
    # fondo. El «semáforo» se tiñe de ámbar si hay cosas que vencen hoy y de
    # rojo si hay atrasadas (de lo que sale en el widget).
    theme: Literal["auto", "light", "dark"] = "auto"
    accent: Accent = "app"
    background: Literal["solid", "gradient", "alert"] = "solid"
    header: bool = True  # «Mentodo · 12:30» arriba en el mediano y el grande
    # Cómo se reparte el alto que sobra: juntos (y la alineación vertical decide),
    # repartido entre filas y bloques, o texto más grande hasta llenarlo
    space: Literal["compact", "spread", "grow"] = "compact"
    label_size: TextSize = "m"
    value_size: TextSize = "m"
    detail_size: TextSize = "m"
    align: Literal["auto", "left", "center", "right"] = "auto"
    valign: Literal["auto", "top", "center", "bottom"] = "auto"

    @model_validator(mode="after")
    def _visible(self):
        self.name = self.name.strip()
        if not self.name:
            raise ValueError("Ponle nombre al widget")
        if self.label_size == "off" and self.value_size == "off":
            raise ValueError("Deja visible al menos la etiqueta o la cifra")
        return self


class WidgetConfig(BaseModel):
    widgets: list[WidgetIn] = Field(max_length=MAX_WIDGETS)


def _default_widgets() -> list[dict]:
    return [{
        "id": "principal",
        "name": "Principal",
        "blocks": [{"type": "today"}, {"type": "tasks", "source": "overdue", "display": "total"},
                   {"type": "tasks", "source": "today", "display": "list"}],
    }]


def _widgets(user: User) -> list[dict]:
    return list((user.widget_prefs or {}).get("widgets") or _default_widgets())


@router.get("/config")
def get_config(user: User = Depends(current_user)):
    return WidgetConfig.model_validate({"widgets": _widgets(user)}).model_dump()


@router.put("/config")
def set_config(data: WidgetConfig, user: User = Depends(current_user), db: Session = Depends(get_db)):
    names = [w.name.casefold() for w in data.widgets]
    if len(set(names)) != len(names):
        raise HTTPException(422, "Dos widgets no pueden llamarse igual")
    pids = {p for w in data.widgets for b in w.blocks for p in ([b.project_id] if b.project_id else []) + (b.projects or []) if p}
    if pids:
        own = set(db.scalars(select(Project.id).where(Project.user_id == user.id, Project.id.in_(pids))))
        if pids - own:
            raise HTTPException(404, "Proyecto no encontrado")
    seen: set[str] = set()
    for w in data.widgets:
        if not w.id or w.id in seen:
            w.id = secrets.token_hex(4)
        seen.add(w.id)
    u = db.get(User, user.id)
    u.widget_prefs = {"widgets": data.model_dump(mode="json", exclude_none=True)["widgets"]}
    db.commit()
    return data.model_dump()


# ─── Claves de widget ───────────────────────────────────────────────────────


def _hash(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def _token_out(t: PersonalToken) -> dict:
    iso = lambda d: d.isoformat() if d else None  # noqa: E731
    return {"id": t.id, "name": t.name, "prefix": t.prefix, "scopes": t.scopes,
            "created_at": iso(t.created_at), "last_used_at": iso(t.last_used_at)}


class TokenIn(BaseModel):
    name: str = Field("Widget iPhone", min_length=1, max_length=60)


@router.get("/tokens")
def list_tokens(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(PersonalToken).where(PersonalToken.user_id == user.id, PersonalToken.revoked_at.is_(None))
                      .order_by(PersonalToken.created_at.desc())).all()
    return [_token_out(t) for t in rows]


@router.post("/tokens", status_code=201)
def create_token(body: TokenIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if len(list_tokens(user, db)) >= MAX_TOKENS:
        raise HTTPException(409, f"Como mucho {MAX_TOKENS} claves: revoca alguna")
    raw = "mt_" + secrets.token_urlsafe(32)
    t = PersonalToken(user_id=user.id, name=body.name.strip(), token_hash=_hash(raw), prefix=raw[:8],
                      scopes=list(WIDGET_SCOPES))
    db.add(t)
    db.commit()
    return {**_token_out(t), "token": raw}


@router.delete("/tokens/{token_id}", status_code=204)
def revoke_token(token_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    t = db.get(PersonalToken, token_id)
    if not t or t.user_id != user.id or t.revoked_at is not None:
        raise HTTPException(404, "Clave no encontrada")
    t.revoked_at = datetime.now(timezone.utc)
    db.commit()


def widget_user(authorization: str | None = Header(None), db: Session = Depends(get_db)) -> User:
    bad = HTTPException(401, "Clave no válida o revocada. Crea otra en Ajustes → Widgets de iOS.",
                        headers={"WWW-Authenticate": "Bearer"})
    raw = (authorization or "").removeprefix("Bearer ").strip()
    if not raw.startswith("mt_"):
        raise bad
    t = db.scalar(select(PersonalToken).where(PersonalToken.token_hash == _hash(raw), PersonalToken.revoked_at.is_(None)))
    if not t:
        raise bad
    if "widget:read" not in (t.scopes or []):
        raise HTTPException(403, "Esta clave no permite eso")
    user = db.get(User, t.user_id)
    if not user or user.status != "approved":
        raise bad
    t.last_used_at = datetime.now(timezone.utc)
    db.commit()
    return user


# ─── Formato ────────────────────────────────────────────────────────────────


def _plural(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


def _fmt_h(minutes: float, style: str, signed: bool = False) -> str:
    """8,25 h · 8:15 h (como fmtH de la app)"""
    neg = minutes < -0.5
    a = 0 if abs(minutes) < 0.5 else abs(minutes)
    body = f"{int(a // 60)}:{round(a % 60):02d}" if style == "hm" else f"{a / 60:.2f}".replace(".", ",")
    if style != "hm":
        body = re.sub(r",00$", "", body)
    return ("−" if neg else "+" if signed and a > 0 else "") + body + " h"


def _span(minutes: int) -> str:
    m = max(0, round(minutes))
    if m < 60:
        return f"{m} min"
    return f"{m // 60} h {m % 60:02d}" if m % 60 else f"{m // 60} h"


def _hm(minutes: int) -> str:
    m = minutes % 1440
    return f"{m // 60:02d}:{m % 60:02d}"


def _when(at: datetime, all_day: bool, today: date, tz: ZoneInfo) -> str:
    """Cuándo vence, corto: «hoy», «17:30», «ayer», «mañana», «vie», «8 dic»."""
    local = at.astimezone(tz)
    d = local.date()
    delta = (d - today).days
    if delta == 0:
        return "hoy" if all_day else local.strftime("%H:%M")
    if delta == 1:
        return "mañana"
    if delta == -1:
        return "ayer"
    if delta < 0 and delta > -7:
        return f"hace {-delta} d"
    if 1 < delta < 7:
        return WEEKDAYS[d.weekday()]
    return f"{d.day} {MONTHS_SHORT[d.month - 1]}" + (f" {d.year % 100}" if d.year != today.year else "")


def _range_short(start: date, end: date) -> str:
    """«3 ago» · «3–14 ago» · «28 jul–8 ago»"""
    if start == end:
        return f"{start.day} {MONTHS_SHORT[start.month - 1]}"
    if (start.year, start.month) == (end.year, end.month):
        return f"{start.day}–{end.day} {MONTHS_SHORT[end.month - 1]}"
    return f"{start.day} {MONTHS_SHORT[start.month - 1]}–{end.day} {MONTHS_SHORT[end.month - 1]}"


def _card_url(c: Card) -> str:
    return f"/p/{c.project_id}?card={c.id}" if c.project_id else f"/inbox?card={c.id}"


# ─── Datos que comparten los bloques ────────────────────────────────────────


class _Ctx:
    """Lo que comparten los bloques, calculado una vez por petición."""

    def __init__(self, db: Session, user: User):
        self.db, self.user = db, user
        try:
            self.tz = ZoneInfo(user.timezone or "Europe/Madrid")
        except Exception:  # noqa: BLE001
            self.tz = ZoneInfo("Europe/Madrid")
        self.now = datetime.now(self.tz)
        self.today = self.now.date()
        self._cards = None
        self._hours_day = None

    def load(self):
        if self._cards is not None:
            return
        db, uid = self.db, self.user.id
        self.projects = {p.id: p for p in db.scalars(select(Project).where(Project.user_id == uid))}
        pids = list(self.projects) or [0]
        groups = db.scalars(select(LabelGroup).where(LabelGroup.project_id.in_(pids))).all()
        labels = db.scalars(select(Label).where(Label.group_id.in_([g.id for g in groups] or [0]))).all()
        # Prioridad: posición de la etiqueta en el grupo «Prioridad» del proyecto (0 = la más alta)
        self.prio: dict[int, tuple[int | None, dict[int, int], int]] = {}
        for g in groups:
            if re.search(r"prioridad|priority", g.name, re.I) and g.project_id not in self.prio:
                ls = sorted((l for l in labels if l.group_id == g.id), key=lambda l: l.position)
                self.prio[g.project_id] = (g.id, {l.id: i for i, l in enumerate(ls)}, len(ls))
        cards = db.scalars(select(Card).where(Card.user_id == uid, Card.is_template.is_(False))).all()
        # Como en la app: fuera los estados que «no cuentan» y los proyectos archivados
        self._cards = [c for c in cards if not any(l.inactive for l in c.labels)
                       and (c.project_id is None or not getattr(self.projects.get(c.project_id), "archived", False))]

    @property
    def cards(self) -> list[Card]:
        self.load()
        return self._cards

    def due(self, c: Card):
        """(fecha local, momento, todo el día) de la entrega de la tarjeta, o None."""
        found = read_date(c, deadline_key(self.projects.get(c.project_id)))
        if not found:
            return None
        at, all_day = found
        return at.astimezone(self.tz).date(), at, all_day

    def rank(self, c: Card) -> float:
        p = self.prio.get(c.project_id)
        if not p:
            return 1
        _, pos, n = p
        hits = [pos[l.id] for l in c.labels if l.id in pos]
        return min(hits) if hits else (n - 1) / 2 if n else 1

    def done_today(self, c: Card) -> bool:
        return bool(c.done and c.completed_at and c.completed_at.astimezone(self.tz).date() == self.today)

    def color(self, c_or_p) -> str:
        if isinstance(c_or_p, Card):
            p = self.projects.get(c_or_p.project_id)
            return COLORS.get(p.color, COLORS["gris"]) if p else INBOX_COLOR
        return COLORS.get(c_or_p.color, COLORS["gris"])

    def in_projects(self, c: Card, chosen: list[int] | None) -> bool:
        return not chosen or (c.project_id or 0) in chosen

    # ── Tareas de cada origen, en el orden en que se enseñan ──
    def source(self, source: str, chosen: list[int] | None = None) -> list[Card]:
        today = self.today
        out: list[tuple[Any, Card]] = []
        todo_sel = self.user.todo_projects
        for c in self.cards:
            if not self.in_projects(c, chosen):
                continue
            if source == "done_today":
                if self.done_today(c):
                    out.append(((-c.completed_at.timestamp(),), c))
                continue
            if c.done:
                continue
            d = self.due(c)
            day = d[0] if d else None
            at = d[1].isoformat() if d else "9"
            if source == "today":
                overdue = day is not None and day < today
                due_today = day == today
                remind = c.remind_at and c.remind_at.astimezone(self.tz).date() == today
                flagged = c.in_todo and not d
                if overdue or due_today or remind or flagged:
                    urgency = 0 if overdue else 1 if (due_today or remind) else 2
                    out.append(((self.rank(c), urgency, at, c.position), c))
            elif source == "overdue":
                if day is not None and day < today:
                    out.append(((at, c.position), c))
            elif source == "week":
                if day is not None and today <= day <= today + timedelta(days=6):
                    out.append(((at, c.position), c))
            elif source == "upcoming":
                if day is not None and day >= today:
                    out.append(((at, c.position), c))
            elif source == "todo":
                if c.in_todo and (todo_sel is None or (c.project_id or 0) in todo_sel):
                    out.append(((0 if d else 1, at, c.position), c))
            elif source == "inbox":
                if c.project_id is None:
                    out.append(((-c.created_at.timestamp() if c.created_at else 0,), c))
        out.sort(key=lambda x: x[0])
        return [c for _, c in out]

    def row(self, c: Card) -> dict:
        d = self.due(c)
        overdue = bool(d and not c.done and d[0] < self.today)
        return {
            "text": c.title or "Sin título",
            "dot": self.color(c),  # el color de su proyecto
            "sub": _when(d[1], d[2], self.today, self.tz) if d else None,
            "sub_tone": "negative" if overdue else "accent" if d and d[0] == self.today else None,
            "strike": bool(c.done),
            "url": _card_url(c),
        }

    # ── Parte de horas de hoy ──
    def hours_day(self) -> dict:
        if self._hours_day is not None:
            return self._hours_day
        db, user, today = self.db, self.user, self.today
        saved = db.scalar(select(WorkDay).where(WorkDay.user_id == user.id, WorkDay.day == today))
        if saved:
            off = H.on_vacation(db, user, today)
            day = {"start": saved.start, "end": saved.end, "target": 0 if off else saved.target_minutes,
                   "lunch": saved.lunch_minutes, "lunch_from": saved.lunch_from}
        else:
            dd = H.day_defaults(user, today, db)
            day = {"start": None, "end": None, "target": dd["target_minutes"], "lunch": dd["lunch_minutes"],
                   "lunch_from": dd["lunch_from"]}
        imputed = db.scalar(select(func.coalesce(func.sum(TimeEntry.minutes), 0))
                            .where(TimeEntry.user_id == user.id, TimeEntry.day == today)) or 0
        now_m = self.now.hour * 60 + self.now.minute
        start = H.to_min(day["start"])
        lunch_from = H.to_min(day["lunch_from"]) or 0
        exit_m = worked = None
        if start is not None:
            exit_m = H.exit_minutes(start, day["target"], day["lunch"], lunch_from)
            end = H.to_min(day["end"])
            at = min(end, now_m) if end is not None else now_m
            lunch = day["lunch"] if start + day["target"] >= lunch_from else 0
            discount = 0 if at <= lunch_from else min(lunch, at - lunch_from)
            worked = max(0, min(day["target"], at - start - discount))
        self._hours_day = {**day, "imputed": int(imputed), "exit": exit_m, "worked": worked, "now": now_m}
        return self._hours_day


# ─── Bloques ────────────────────────────────────────────────────────────────
# Cada bloque devuelve lo que se pinta, ya redactado:
#   dato  → kind "stat": label, value, detail, value_tone, detail_tone, bar {ratio, marker}, dot
#   lista → kind "list": label, total (a la derecha del título), rows [{text, dot, right, …}], empty
# `level` (ok | warning | over) tiñe el fondo «semáforo». Los tonos: accent,
# positive, negative, warning, muted.


def _tasks(c: _Ctx, b: dict) -> dict:
    source = b.get("source") or "today"
    cards = c.source(source, b.get("projects"))
    label = SOURCE_TITLES[source]
    overdue = sum(1 for x in cards if (d := c.due(x)) and not x.done and d[0] < c.today)
    due_today = sum(1 for x in cards if (d := c.due(x)) and not x.done and d[0] == c.today)
    level = "over" if overdue and source in ("today", "overdue", "week", "upcoming", "todo") else \
        "warning" if due_today and source != "done_today" else "ok"
    if (b.get("display") or "list") == "list":
        return {
            "kind": "list", "label": label, "level": level,
            "total": str(len(cards)) if cards else None,
            "rows": [c.row(x) for x in cards[: int(b.get("count") or 8)]],
            "empty": {"today": "Nada para hoy ✓", "overdue": "Nada atrasado ✓", "week": "Semana libre",
                      "upcoming": "Nada con fecha", "todo": "To Do vacío ✓", "inbox": "Bandeja vacía ✓",
                      "done_today": "Aún nada hecho hoy"}[source],
        }
    n = len(cards)
    first = cards[0] if cards else None
    detail = None
    if first:
        d = c.due(first)
        detail = (first.title or "Sin título") + (f" · {_when(d[1], d[2], c.today, c.tz)}" if d and source != "done_today" else "")
    else:
        detail = {"overdue": "nada atrasado", "inbox": "bandeja vacía", "done_today": "aún nada"}.get(source, "nada pendiente")
    tone = "muted" if not n else "negative" if source == "overdue" else "positive" if source == "done_today" else None
    return {"kind": "stat", "label": label, "value": str(n), "detail": detail, "value_tone": tone, "level": level}


def _today(c: _Ctx, b: dict) -> dict:
    pending = c.source("today", b.get("projects"))
    done = c.source("done_today", b.get("projects"))
    total = len(pending) + len(done)
    overdue = sum(1 for x in pending if (d := c.due(x)) and d[0] < c.today)
    if not total:
        return {"kind": "stat", "label": "Hoy", "value": "Libre", "detail": "nada para hoy", "value_tone": "positive",
                "level": "ok"}
    left = len(pending)
    detail = f"{len(done)} de {total} hechas" + (f" · {overdue} atrasada{'s' if overdue != 1 else ''}" if overdue else "")
    return {
        "kind": "stat", "label": "Hoy", "value": "Todo hecho" if not left else _plural(left, "pendiente", "pendientes"),
        "short": "✓" if not left else str(left),
        "detail": detail, "detail_tone": "negative" if overdue else None,
        "value_tone": "positive" if not left else None,
        "bar": {"ratio": len(done) / total}, "ring": len(done) / total,
        "level": "over" if overdue else "warning" if left else "ok",
    }


def _project_stats(c: _Ctx, p: Project) -> dict:
    cards = [x for x in c.cards if x.project_id == p.id]
    pending = [x for x in cards if not x.done]
    done = len(cards) - len(pending)
    overdue = [x for x in pending if (d := c.due(x)) and d[0] < c.today]
    dated = sorted((x for x in pending if (d := c.due(x)) and d[0] >= c.today), key=lambda x: c.due(x)[1])
    return {"pending": len(pending), "done": done, "total": len(cards), "overdue": len(overdue),
            "next": dated[0] if dated else None}


def _project(c: _Ctx, b: dict) -> dict:
    c.load()
    p = c.projects.get(b.get("project_id"))
    if not p:
        return {"kind": "stat", "label": "Proyecto borrado", "value": "—", "value_tone": "muted", "level": "ok"}
    st = _project_stats(c, p)
    if st["overdue"]:
        detail, dtone = _plural(st["overdue"], "atrasada", "atrasadas"), "negative"
    elif st["next"]:
        n = st["next"]
        d = c.due(n)
        detail, dtone = f"{n.title or 'Sin título'} · {_when(d[1], d[2], c.today, c.tz)}", None
    else:
        detail, dtone = f"{st['done']} de {st['total']} hechas" if st["total"] else "sin tarjetas", None
    ratio = st["done"] / st["total"] if st["total"] else 0
    return {
        "kind": "stat", "label": f"{p.icon} {p.name}".strip(), "dot": None,
        "value": _plural(st["pending"], "pendiente", "pendientes") if st["pending"] else "Al día",
        "short": str(st["pending"]),
        "value_tone": "positive" if not st["pending"] else None,
        "detail": detail, "detail_tone": dtone,
        "bar": {"ratio": ratio} if st["total"] else None, "ring": ratio if st["total"] else None,
        "level": "over" if st["overdue"] else "ok",
    }


def _projects(c: _Ctx, b: dict) -> dict:
    c.load()
    chosen = b.get("projects")
    ps = sorted((p for p in c.projects.values() if not p.archived and (not chosen or p.id in chosen)),
                key=lambda p: p.position)
    rows, worst = [], "ok"
    for p in ps[: int(b.get("count") or 6)]:
        st = _project_stats(c, p)
        if st["overdue"]:
            worst = "over"
        rows.append({
            "text": f"{p.icon} {p.name}".strip(), "dot": None,
            "bar": {"ratio": st["done"] / st["total"] if st["total"] else 0, "color": c.color(p)},
            "right": str(st["pending"]) if st["pending"] else "✓",
            "right_tone": "negative" if st["overdue"] else "positive" if not st["pending"] else None,
            "url": f"/p/{p.id}",
        })
    return {"kind": "list", "label": "Proyectos", "rows": rows, "empty": "Sin proyectos", "level": worst}


def _hours_off(label: str) -> dict:
    return {"kind": "stat", "label": label, "value": "—", "value_tone": "muted",
            "detail": "Actívalo en Ajustes → Módulos", "level": "ok"}


def _hours(c: _Ctx, b: dict) -> dict:
    if not H.enabled(c.user):
        return _hours_off("Parte de horas")
    fmt = H.settings_of(c.user)["format"]
    d = c.hours_day()
    f = lambda m: _fmt_h(m, fmt)  # noqa: E731
    ratio = min(1, d["imputed"] / d["target"]) if d["target"] else None
    bar = {"ratio": ratio} if ratio is not None else None
    if d["target"] == 0 and not d["imputed"]:
        return {"kind": "stat", "label": "Parte de horas", "value": "Libre", "value_tone": "muted",
                "detail": "hoy no hay jornada", "level": "ok"}
    if not d["start"]:
        return {"kind": "stat", "label": "Parte de horas", "value": "Sin fichar", "short": "—", "value_tone": "warning",
                "detail": f"{f(d['imputed'])} de {f(d['target'])} imputadas", "bar": bar, "ring": ratio, "level": "ok"}
    metric = b.get("metric") or "exit"
    pend_now = (d["worked"] or 0) - d["imputed"]
    pend_tot = d["target"] - d["imputed"]
    status = f"{f(pend_now)} sin imputar" if pend_now > 0.5 else "todo imputado ✓" if pend_tot <= 0.5 else "al día"
    if metric == "exit":
        if d["end"]:
            label, value = "Has salido", d["end"]
        else:
            label, value = "Sales a las", _hm(d["exit"])
        left = d["exit"] - d["now"]
        detail = f"en {_span(left)} · {status}" if not d["end"] and 0 < left else status
        tone = "warning" if not d["end"] and left <= 0 else None
    elif metric == "pending":
        label = "Sin imputar"
        value = f(max(0, pend_now)) if pend_now > 0.5 else "✓"
        detail = f"{f(d['imputed'])} de {f(d['target'])}"
        tone = "warning" if pend_now > 0.5 else "positive"
    else:
        label, value = "Trabajado", f(d["worked"] or 0)
        detail = f"de {f(d['target'])} · {status}"
        tone = None
        ratio = min(1, (d["worked"] or 0) / d["target"]) if d["target"] else None
        bar = {"ratio": ratio} if ratio is not None else None
    return {"kind": "stat", "label": label, "value": value, "detail": detail, "value_tone": tone,
            "detail_tone": "warning" if pend_now > 0.5 and metric == "exit" else None,
            "bar": bar, "ring": ratio, "level": "warning" if pend_now > 60 else "ok"}


def _hours_week(c: _Ctx, _b: dict) -> dict:
    if not H.enabled(c.user):
        return _hours_off("Semana")
    db, user = c.db, c.user
    st = H.settings_of(user)
    monday = c.today - timedelta(days=c.today.weekday())
    keys = [monday + timedelta(days=i) for i in range(7)]
    saved = {d.day: d for d in db.scalars(select(WorkDay).where(WorkDay.user_id == user.id, WorkDay.day >= keys[0], WorkDay.day <= keys[-1]))}
    by_day: dict[date, int] = {}
    for day, m in db.execute(select(TimeEntry.day, func.sum(TimeEntry.minutes)).where(
            TimeEntry.user_id == user.id, TimeEntry.day >= keys[0], TimeEntry.day <= keys[-1]).group_by(TimeEntry.day)):
        by_day[day] = int(m)
    target_week = balance = 0
    for k in keys:
        s = saved.get(k)
        if s:
            target = 0 if H.on_vacation(db, user, k) else s.target_minutes
        else:
            target = H.day_defaults(user, k, db)["target_minutes"]
        target_week += target
        if by_day.get(k):
            balance += by_day[k] - target
    imputed = sum(by_day.values())
    f = lambda m, signed=False: _fmt_h(m, st["format"], signed)  # noqa: E731
    return {
        "kind": "stat", "label": "Semana", "value": f(balance, True) if abs(balance) >= 0.5 else "En hora",
        "value_tone": "positive" if balance > 0.5 else "negative" if balance < -0.5 else None,
        "detail": f"{f(imputed)} de {f(target_week)} imputadas",
        "bar": {"ratio": min(1, imputed / target_week)} if target_week else None,
        "ring": min(1, imputed / target_week) if target_week else None, "level": "ok",
    }


def _vac_allowance(user: User, year: int) -> int:
    raw = (user.prefs or {}).get("vacations") or {}
    days = raw.get("days") if isinstance(raw.get("days"), (int, float)) else 22
    by_year = raw.get("days_by_year") or {}
    carry = raw.get("carry") or {}
    num = lambda v: v if isinstance(v, (int, float)) else None  # noqa: E731
    base = num(by_year.get(str(year))) if num(by_year.get(str(year))) is not None else days
    return int(base + (num(carry.get(str(year))) or 0) - (num(carry.get(str(year + 1))) or 0))


def _vacations(c: _Ctx, _b: dict) -> dict:
    user, db, today = c.user, c.db, c.today
    if not vacations_on(user):
        return {"kind": "stat", "label": "Vacaciones", "value": "—", "value_tone": "muted",
                "detail": "Actívalo en Ajustes → Módulos", "level": "ok"}
    year = today.year
    mine = db.scalars(select(Vacation).where(Vacation.user_id == user.id).order_by(Vacation.start)).all()
    off = off_dates(db, user, {year - 1, year, year + 1})
    used = 0
    for v in mine:
        day = v.start
        while day <= v.end:
            charge = day.year - 1 if v.prev_year and day.year == v.end.year else day.year
            if charge == year and day.weekday() < 5 and day not in off and v.status in ("confirmada", "pedida"):
                used += 1
            day += timedelta(days=1)
    allowance = _vac_allowance(user, year)
    left = allowance - used
    now = next((v for v in mine if v.start <= today <= v.end and v.status == "confirmada"), None)
    nxt = next((v for v in mine if v.start > today and v.status != "posible"), None)
    if now:
        detail = f"de vacaciones hasta el {now.end.day} de {MONTHS[now.end.month - 1]}"
    elif nxt:
        n = (nxt.start - today).days
        detail = f"próximas {_range_short(nxt.start, nxt.end)} · {'mañana' if n == 1 else f'en {n} días'}"
    else:
        detail = "ninguna pedida todavía"
    return {
        "kind": "stat", "label": f"Vacaciones {year}", "value": _plural(left, "día", "días"), "short": str(left),
        "value_tone": "negative" if left < 0 else None, "detail": detail,
        "detail_tone": "positive" if now else None,
        "bar": {"ratio": min(1, used / allowance)} if allowance > 0 else None,
        "ring": min(1, used / allowance) if allowance > 0 else None, "level": "ok",
    }


def _away(c: _Ctx, b: dict) -> dict:
    user, db, today = c.user, c.db, c.today
    if not vacations_on(user):
        return {"kind": "list", "label": "Fuera", "rows": [], "empty": "Activa Vacaciones en Ajustes → Módulos", "level": "ok"}
    ids = teammate_ids(db, user.id) | {user.id}
    rows = db.scalars(select(Vacation).where(
        Vacation.user_id.in_(ids), Vacation.end >= today, Vacation.start <= today + timedelta(days=60),
        Vacation.status != "posible").order_by(Vacation.start, Vacation.id)).all()
    people = {u.id: u for u in db.scalars(select(User).where(User.id.in_(ids)))}
    from ..teams import person_color
    out = []
    for v in rows[: int(b.get("count") or 6)]:
        u = people.get(v.user_id)
        n = (v.start - today).days
        out.append({
            "text": "Tú" if v.user_id == user.id else (u.display_name if u else "?"),
            "dot": COLORS.get(person_color(u), COLORS["gris"]) if u else COLORS["gris"],
            "sub": _range_short(v.start, v.end) + ("" if v.status == "confirmada" else " · pedida"),
            "right": "ahora" if n <= 0 else "mañana" if n == 1 else f"en {n} d",
            "right_tone": "accent" if n <= 0 else "muted",
            "right_small": True,
            "url": f"/vacaciones?d={v.start.isoformat()}",
        })
    return {"kind": "list", "label": "Fuera", "rows": out, "empty": "Nadie fuera en 60 días", "level": "ok"}


def _notifications(c: _Ctx, _b: dict) -> dict:
    db, uid = c.db, c.user.id
    n = db.scalar(select(func.count()).select_from(Notification).where(Notification.user_id == uid, Notification.read.is_(False))) or 0
    last = db.scalar(select(Notification).where(Notification.user_id == uid, Notification.read.is_(False))
                     .order_by(Notification.created_at.desc()).limit(1))
    return {"kind": "stat", "label": "Avisos", "value": str(n), "value_tone": "warning" if n else "muted",
            "detail": last.title if last else "todo leído", "level": "ok"}


_BUILDERS = {
    "tasks": _tasks, "today": _today, "project": _project, "projects": _projects, "hours": _hours,
    "hours_week": _hours_week, "vacations": _vacations, "away": _away, "notifications": _notifications,
}


def _pick(widgets: list[dict], key: str | None) -> dict:
    """El widget por id o por nombre (lo que se escribe en «Parameter»); si no, el primero."""
    if key:
        k = key.strip().casefold()
        for w in widgets:
            if (w.get("id") or "").casefold() == k or (w.get("name") or "").casefold() == k:
                return w
    return widgets[0]


def build(db: Session, user: User, key: str | None, draft: dict | None = None) -> dict:
    """Los bloques del widget `key` (id o nombre), o de `draft` (vista previa sin guardar)."""
    widgets = _widgets(user)
    w = draft or _pick(widgets, key)
    c = _Ctx(db, user)
    blocks = []
    for b in w.get("blocks", []):
        fn = _BUILDERS.get(b.get("type", ""))
        if fn is None:
            continue
        data = fn(c, b)
        if b.get("title"):
            data["label"] = b["title"]
        blocks.append({"type": b["type"], **data})
    accent = w.get("accent", "app")
    return {
        "id": w.get("id"),
        "name": w.get("name"),
        "widgets": [x.get("name") for x in widgets],
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "style": {
            "theme": w.get("theme", "auto"),
            "accent": user.accent if accent == "app" else accent,
            "background": w.get("background", "solid"),
            "header": w.get("header", True),
            "space": w.get("space", "compact"),
            "label_size": w.get("label_size", "m"),
            "value_size": w.get("value_size", "m"),
            "detail_size": w.get("detail_size", "m"),
            "align": w.get("align", "auto"),
            "valign": w.get("valign", "auto"),
        },
        "blocks": blocks,
    }


@router.get("")
def widget_data(user: User = Depends(widget_user), db: Session = Depends(get_db),
                w: str | None = Query(None, max_length=40)):
    return build(db, user, w)


@router.post("/preview")
def widget_preview(data: WidgetIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Vista previa en la app del widget tal como se está editando (sin guardar)."""
    return build(db, db.get(User, user.id), None, data.model_dump(mode="json"))


@router.get("/script", response_class=PlainTextResponse)
def widget_script():
    """El dibujo del widget (JavaScript de Scriptable). No lleva datos ni secretos."""
    return PlainTextResponse(SCRIPT.read_text(encoding="utf-8"), media_type="text/javascript; charset=utf-8",
                             headers={"Cache-Control": "no-cache"})
