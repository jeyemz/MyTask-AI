from __future__ import annotations

import os
import time
import re
import base64
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
import threading
import smtplib
from email.mime.text import MIMEText
from typing import Optional, Literal

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from pydantic import BaseModel, EmailStr, Field
from pydantic_settings import BaseSettings
from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    and_,
    create_engine,
    or_,
    select,
    text,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, relationship
from sqlalchemy.exc import IntegrityError
from sqlalchemy.exc import OperationalError
from passlib.context import CryptContext


class Settings(BaseSettings):
    DATABASE_URL: str = Field(..., description="SQLAlchemy DB URL, e.g. mysql+pymysql://user:pass@mysql:3306/db")
    JWT_SECRET: str = Field(..., description="Secret used to sign JWTs")
    JWT_ALG: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 24h

    OPENAI_API_KEY: Optional[str] = Field(None, description="OpenAI API key")
    OPENAI_MODEL: str = Field("gpt-4o-mini", description="OpenAI model")

    # SMTP settings for email reminders.
    SMTP_HOST: Optional[str] = Field(None, description="SMTP host, e.g. smtp.gmail.com")
    SMTP_PORT: int = 587
    SMTP_USERNAME: Optional[str] = Field(None, description="SMTP username")
    SMTP_USER: Optional[str] = Field(None, description="Alias for SMTP_USERNAME (common in .env examples)")
    SMTP_PASSWORD: Optional[str] = Field(None, description="SMTP password / app password")
    SMTP_FROM: str = Field("MyTask AI <no-reply@mytaskai.local>", description="From address for emails")
    SMTP_USE_TLS: bool = Field(True, description="Use STARTTLS if supported")
    SMTP_USE_SSL: bool = Field(False, description="Use SMTP over SSL")
    SMTP_TIMEOUT_SEC: int = 20

    # Reminder worker polling interval.
    REMINDER_POLL_SECONDS: int = 30

    # IANA timezone for due times in reminder emails. If unset, uses OS/env TZ (e.g. Docker `TZ`).
    # Stored due_at is UTC when naive (typical MySQL DATETIME from browser ISO timestamps).
    REMINDER_EMAIL_TIMEZONE: Optional[str] = Field(None, description="IANA TZ, e.g. America/New_York")

    # If true, clears tables on startup (DEV ONLY).
    RESET_DB_ON_START: bool = False
    FRONTEND_URL: str = "http://localhost:3000"


settings = Settings(
    _env_file=None,  # only env vars
    _env_file_encoding="utf-8",
)


def _due_as_utc_aware(due: datetime) -> datetime:
    """DB often returns naive DATETIME; we persist UTC wall time from the API."""
    if due.tzinfo is None:
        return due.replace(tzinfo=timezone.utc)
    return due.astimezone(timezone.utc)


def format_due_at_for_email(due: datetime) -> str:
    """Human-readable local due time in REMINDER_EMAIL_TIMEZONE, TZ env, or UTC."""
    due_u = _due_as_utc_aware(due)
    tz_name = (settings.REMINDER_EMAIL_TIMEZONE or os.environ.get("TZ") or "UTC").strip() or "UTC"
    try:
        local_tz = ZoneInfo(tz_name)
    except Exception:
        local_tz = ZoneInfo("UTC")
        tz_name = "UTC"
    local = due_u.astimezone(local_tz)
    abbrev = local.tzname() or tz_name
    return local.strftime("%A, %B %d, %Y") + f" at {local.hour}:{local.minute:02d} ({abbrev})"


oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")

# PBKDF2 parameters (simple, robust, no 72-byte bcrypt limitation).
PASSWORD_ITERATIONS = 200_000


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PASSWORD_ITERATIONS)
    return "pbkdf2_sha256$" + str(PASSWORD_ITERATIONS) + "$" + base64.b64encode(salt).decode("utf-8") + "$" + base64.b64encode(dk).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        algo, iter_s, salt_b64, hash_b64 = password_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        iterations = int(iter_s)
        salt = base64.b64decode(salt_b64)
        expected = base64.b64decode(hash_b64)
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
        return hmac.compare_digest(dk, expected)
    except Exception:
        return False


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False, unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))

    workspaces_created: Mapped[list["Workspace"]] = relationship(back_populates="created_by")


class Workspace(Base):
    __tablename__ = "workspaces"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    created_by_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    # If enabled, new tasks will default to email reminders enabled.
    email_reminders_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    created_by: Mapped["User"] = relationship(back_populates="workspaces_created")
    members: Mapped[list["WorkspaceMember"]] = relationship(back_populates="workspace", cascade="all, delete-orphan")
    projects: Mapped[list["Project"]] = relationship(back_populates="workspace", cascade="all, delete-orphan")


class WorkspaceMember(Base):
    __tablename__ = "workspace_members"
    __table_args__ = (
        UniqueConstraint("workspace_id", "user_id", name="uq_workspace_member"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id"), nullable=False)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    role: Mapped[str] = mapped_column(String(50), nullable=False, default="member")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))

    workspace: Mapped["Workspace"] = relationship(back_populates="members")


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id"), nullable=False, index=True)
    created_by_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)

    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    project_type: Mapped[str] = mapped_column(String(20), nullable=False, default="SHARED")  # SOLO | SHARED
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))

    workspace: Mapped["Workspace"] = relationship(back_populates="projects")


class ProjectInvite(Base):
    __tablename__ = "project_invites"
    __table_args__ = (
        UniqueConstraint("project_id", "email", name="uq_project_invite_project_email"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"), nullable=False, index=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id"), nullable=False, index=True)
    invited_by_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    email: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    role: Mapped[str] = mapped_column(String(50), nullable=False, default="member")
    invite_token: Mapped[str] = mapped_column(String(255), nullable=False, unique=True, index=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="PENDING")  # PENDING | ACCEPTED
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    accepted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class Task(Base):
    __tablename__ = "tasks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id"), nullable=False, index=True)
    created_by_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)

    project_id: Mapped[Optional[int]] = mapped_column(ForeignKey("projects.id"), nullable=True, index=True)
    assigned_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)

    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    category: Mapped[str] = mapped_column(String(20), nullable=False, default="")  # legacy; unused in API
    priority: Mapped[str] = mapped_column(String(10), nullable=False, default="Medium")  # Low | Medium | High
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="TODO")  # TODO | COMPLETED

    due_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    # Per-task override for email reminders.
    email_reminder_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    reminder_sent_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))


engine = create_engine(
    settings.DATABASE_URL,
    pool_pre_ping=True,
    pool_size=10,
    max_overflow=30,
)


class TokenPayload(BaseModel):
    sub: str
    exp: int


def create_access_token(*, user_id: int) -> str:
    now = datetime.now(timezone.utc)
    exp = now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    payload = {"sub": str(user_id), "exp": int(exp.timestamp())}
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALG)


#


def get_db() -> Session:
    return Session(engine, expire_on_commit=False)


def send_reminder_email(*, to_email: str, subject: str, body: str) -> None:
    """
    Sends a single email using SMTP settings from environment.
    If SMTP is not configured, this function raises ValueError.
    """
    smtp_host = (settings.SMTP_HOST or "").strip().strip('"').strip("'")
    smtp_username = (settings.SMTP_USERNAME or settings.SMTP_USER or "").strip().strip('"').strip("'")
    # Gmail app passwords are 16 chars; users often paste with spaces — remove whitespace.
    smtp_password = re.sub(r"\s+", "", (settings.SMTP_PASSWORD or "").strip().strip('"').strip("'"))
    smtp_from = (settings.SMTP_FROM or "").strip().strip('"').strip("'")
    if not smtp_from:
        smtp_from = smtp_username

    if not smtp_host or not smtp_username or not smtp_password:
        raise ValueError("SMTP is not configured")

    msg = MIMEText(body, "plain", "utf-8")
    msg["Subject"] = subject
    msg["From"] = smtp_from
    msg["To"] = to_email

    if settings.SMTP_USE_SSL:
        with smtplib.SMTP_SSL(smtp_host, settings.SMTP_PORT, timeout=settings.SMTP_TIMEOUT_SEC) as server:
            server.login(smtp_username, smtp_password)
            server.sendmail(smtp_from, [to_email], msg.as_string())
        return

    with smtplib.SMTP(smtp_host, settings.SMTP_PORT, timeout=settings.SMTP_TIMEOUT_SEC) as server:
        server.ehlo()
        if settings.SMTP_USE_TLS:
            server.starttls()
            server.ehlo()
        server.login(smtp_username, smtp_password)
        server.sendmail(smtp_from, [to_email], msg.as_string())


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    try:
        payload = jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALG])
        user_id = int(payload.get("sub", "0"))
    except (JWTError, ValueError):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")

    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    return user


class AuthSignupIn(BaseModel):
    full_name: str
    email: EmailStr
    password: str


class AuthLoginIn(BaseModel):
    email: EmailStr
    password: str


class DevLoginIn(BaseModel):
    email: EmailStr | None = None
    full_name: Optional[str] = None
    email_reminders_enabled: Optional[bool] = False


class TokenOut(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"


class MeOut(BaseModel):
    id: int
    full_name: str
    email: str


class WorkspaceCreateIn(BaseModel):
    name: str
    email_reminders_enabled: bool = False


class TaskCreateIn(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    description: Optional[str] = None
    due_at: Optional[datetime] = None
    project_id: Optional[int] = None
    assigned_user_id: Optional[int] = None
    email_reminder_enabled: Optional[bool] = None


class TaskUpdateIn(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=255)
    description: Optional[str] = None
    status: Optional[Literal["TODO", "COMPLETED"]] = None
    due_at: Optional[datetime] = None
    email_reminder_enabled: Optional[bool] = None


class TaskOut(BaseModel):
    id: int
    title: str
    description: Optional[str] = None
    status: str
    due_at: Optional[datetime] = None
    project_id: Optional[int] = None
    assigned_user_id: Optional[int] = None
    assigned_user_name: Optional[str] = None
    created_by_user_name: Optional[str] = None
    email_reminder_enabled: bool = False
    reminder_sent_at: Optional[datetime] = None


class ProjectOut(BaseModel):
    id: int
    title: str
    description: Optional[str] = None
    project_type: str
    status: Optional[str] = None
    progress: Optional[int] = None
    tasks: Optional[int] = None


class DashboardOut(BaseModel):
    own_tasks: int
    project_tasks: int
    recent: list[TaskOut]


class ProjectDetailOut(BaseModel):
    project: ProjectOut
    members: list[dict]
    tasks: list[TaskOut]
    is_owner: bool = False
    # Workspace owners can invite (adds people to the whole workspace). Project creator alone may not be.
    is_workspace_owner: bool = False


class ProjectCreateIn(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    description: Optional[str] = None
    project_type: Literal["SOLO", "SHARED"] = "SHARED"


class ProjectUpdateIn(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=255)
    description: Optional[str] = None
    project_type: Optional[Literal["SOLO", "SHARED"]] = None


class ProjectAddMemberIn(BaseModel):
    email: EmailStr
    # Workspace owner cannot be granted via invite (multi-tenant safety).
    role: Literal["member"] = "member"


app = FastAPI(title="MyTask AI API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000", "*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup() -> None:
    # Create tables empty if they do not exist.
    # For a clean dev run, set RESET_DB_ON_START=true and restart containers.
    # MySQL readiness can lag behind container start, so retry a few times.
    last_err: Optional[Exception] = None
    for _ in range(15):
        try:
            if settings.RESET_DB_ON_START:
                Base.metadata.drop_all(engine)
            Base.metadata.create_all(engine)
            # Lightweight migration for existing dev databases.
            with engine.begin() as conn:
                conn.execute(
                    text(
                        "ALTER TABLE tasks "
                        "ADD COLUMN description TEXT NULL"
                    )
                )
            return
        except Exception as e:
            # Ignore duplicate-column migration errors and continue startup.
            if "Duplicate column name 'description'" in str(e):
                return
            if not isinstance(e, OperationalError):
                raise
            last_err = e
            time.sleep(2)
    raise RuntimeError(f"DB init failed: {last_err}")

    # Start reminder worker after DB is ready.


_reminder_worker_started = False


def reminder_worker_loop() -> None:
    global _reminder_worker_started
    # Run forever in background (dev mode).
    while True:
        db = get_db()
        try:
            # MySQL DATETIME commonly behaves as timezone-naive.
            # Use naive UTC boundaries to avoid timezone comparison drift.
            # Compare in UTC so naive MySQL datetimes (UTC wall) align with reminder window.
            now = datetime.now(timezone.utc)
            reminder_window_end = now + timedelta(hours=1)
            tasks_stmt = (
                select(Task)
                .where(
                    Task.email_reminder_enabled == True,  # noqa: E712
                    Task.reminder_sent_at.is_(None),
                    Task.due_at.is_not(None),
                    Task.status != "COMPLETED",
                )
                .limit(100)
            )
            # Filter by due window in Python so naive/aware due_at both work.
            raw_tasks = list(db.execute(tasks_stmt).scalars().all())
            tasks = []
            for t in raw_tasks:
                if t.due_at is None:
                    continue
                due_cmp = _due_as_utc_aware(t.due_at)
                if due_cmp > now and due_cmp <= reminder_window_end:
                    tasks.append(t)
            tasks = tasks[:50]
            if tasks:
                users_by_id: dict[int, User] = {}
                user_ids = {t.created_by_user_id for t in tasks}
                for uid in user_ids:
                    u = db.get(User, uid)
                    if u:
                        users_by_id[uid] = u

                for t in tasks:
                    u = users_by_id.get(t.created_by_user_id)
                    if not u or not u.email:
                        continue

                    try:
                        due_line = format_due_at_for_email(t.due_at) if t.due_at else "No due date"
                        send_reminder_email(
                            to_email=u.email,
                            subject=f"MyTask AI reminder: {t.title}",
                            body=(
                                f"Hi {u.full_name},\n\n"
                                f"This is your reminder for the task: {t.title}\n"
                                f"Due: {due_line}\n\n"
                                "This reminder is sent about 1 hour before the due time.\n\n"
                                "— Sent by MyTask AI"
                            ),
                        )
                        t.reminder_sent_at = now.astimezone(timezone.utc).replace(tzinfo=None)
                    except Exception as e:
                        # If SMTP fails, don't mark as sent; retry next poll.
                        print(f"[reminder-worker] SMTP send failed for task_id={t.id}: {e}")
                        continue

                db.commit()
        except Exception as e:
            print(f"[reminder-worker] loop failed: {e}")
        finally:
            db.close()

        time.sleep(settings.REMINDER_POLL_SECONDS)


@app.on_event("startup")
def start_reminder_worker() -> None:
    global _reminder_worker_started
    if _reminder_worker_started:
        return
    _reminder_worker_started = True
    thread = threading.Thread(target=reminder_worker_loop, daemon=True)
    thread.start()


def find_user_workspace_id(db: Session, user: User) -> Optional[int]:
    """
    Oldest workspace the user belongs to (any role).
    Do not use for creating projects/tasks — use find_owned_workspace_id instead,
    or the user may create data in someone else's workspace where they are only a member.
    """
    stmt = (
        select(Workspace.id)
        .join(WorkspaceMember, WorkspaceMember.workspace_id == Workspace.id)
        .where(WorkspaceMember.user_id == user.id)
        .order_by(Workspace.created_at.asc())
        .limit(1)
    )
    row = db.execute(stmt).first()
    return int(row[0]) if row else None


def find_owned_workspace_id(db: Session, user: User) -> Optional[int]:
    """
    Oldest workspace this user created and still owns.

    Requires Workspace.created_by_user_id == user so we never attach new projects/tasks to
    a team workspace where this user only has a stray owner row (data oddities) or was
    added before having their own space. Prefer this over find_user_workspace_id for creates.
    """
    stmt = (
        select(Workspace.id)
        .join(WorkspaceMember, WorkspaceMember.workspace_id == Workspace.id)
        .where(
            Workspace.created_by_user_id == user.id,
            WorkspaceMember.user_id == user.id,
            WorkspaceMember.role == "owner",
        )
        .order_by(Workspace.created_at.asc())
        .limit(1)
    )
    row = db.execute(stmt).first()
    return int(row[0]) if row else None


def find_user_workspace_ids(db: Session, user: User) -> list[int]:
    stmt = (
        select(WorkspaceMember.workspace_id)
        .where(WorkspaceMember.user_id == user.id)
        .order_by(WorkspaceMember.created_at.asc())
    )
    rows = db.execute(stmt).all()
    return [int(r[0]) for r in rows]


def get_workspace_membership(db: Session, *, workspace_id: int, user_id: int) -> Optional[WorkspaceMember]:
    return db.execute(
        select(WorkspaceMember).where(
            WorkspaceMember.workspace_id == workspace_id,
            WorkspaceMember.user_id == user_id,
        )
    ).scalar_one_or_none()


def is_project_member(db: Session, *, project_id: int, user: User) -> bool:
    """True when user has an accepted invite for this project (or is the creator)."""
    project = db.get(Project, project_id)
    if not project:
        return False
    if int(project.created_by_user_id) == int(user.id):
        return True
    email = (user.email or "").strip().lower()
    if not email:
        return False
    accepted = db.execute(
        select(ProjectInvite).where(
            ProjectInvite.project_id == project_id,
            ProjectInvite.email == email,
            ProjectInvite.status == "ACCEPTED",
        )
    ).scalar_one_or_none()
    return accepted is not None


def assert_assignee_in_workspace(db: Session, *, workspace_id: int, assignee_user_id: Optional[int]) -> None:
    """Avoid cross-workspace user id leaks and orphan assignments."""
    if assignee_user_id is None:
        return
    if get_workspace_membership(db, workspace_id=workspace_id, user_id=int(assignee_user_id)) is None:
        raise HTTPException(status_code=400, detail="Assignee must be a member of this workspace")


def user_can_edit_or_delete_project(
    *,
    membership: Optional[WorkspaceMember],
    project: Project,
    user_id: int,
) -> bool:
    """Workspace owner or the user who created the project (helps if workspace_id was wrong)."""
    if membership is None:
        return False
    if membership.role == "owner":
        return True
    return int(project.created_by_user_id) == int(user_id)


def visible_project_ids_for_user(db: Session, current_user: User) -> list[int]:
    """Project ids the user may access (creator, workspace owner, or accepted project invite)."""
    workspace_member_rows = list(
        db.execute(
            select(WorkspaceMember.workspace_id, WorkspaceMember.role).where(WorkspaceMember.user_id == current_user.id)
        ).all()
    )
    workspace_ids = [int(r[0]) for r in workspace_member_rows]
    if not workspace_ids:
        return []
    owner_workspace_ids = {int(r[0]) for r in workspace_member_rows if str(r[1]) == "owner"}
    email = (current_user.email or "").strip().lower()
    accepted_project_ids: set[int] = set()
    if email:
        accepted_project_ids = {
            int(pid)
            for (pid,) in db.execute(
                select(ProjectInvite.project_id).where(
                    ProjectInvite.email == email,
                    ProjectInvite.status == "ACCEPTED",
                )
            ).all()
        }
    projects_stmt = (
        select(Project)
        .where(Project.workspace_id.in_(workspace_ids))
        .order_by(Project.created_at.desc())
        .limit(500)
    )
    all_workspace_projects = list(db.execute(projects_stmt).scalars().all())
    projects = [
        p
        for p in all_workspace_projects
        if (
            int(p.created_by_user_id) == int(current_user.id)
            or int(p.workspace_id) in owner_workspace_ids
            or int(p.id) in accepted_project_ids
        )
    ]
    return [int(p.id) for p in projects]


def apply_pending_project_invites_for_user(db: Session, user: User) -> None:
    email = (user.email or "").strip().lower()
    if not email:
        return
    invites = list(
        db.execute(
            select(ProjectInvite).where(
                ProjectInvite.email == email,
                ProjectInvite.status == "PENDING",
            )
        ).scalars().all()
    )
    if not invites:
        return

    now = datetime.now(timezone.utc)
    for inv in invites:
        existing = db.execute(
            select(WorkspaceMember).where(
                WorkspaceMember.workspace_id == inv.workspace_id,
                WorkspaceMember.user_id == user.id,
            )
        ).scalar_one_or_none()
        if not existing:
            db.add(
                WorkspaceMember(
                    workspace_id=inv.workspace_id,
                    user_id=user.id,
                    role=inv.role,
                )
            )
        inv.status = "ACCEPTED"
        inv.accepted_at = now


@app.post("/api/auth/signup", response_model=TokenOut)
def signup(payload: AuthSignupIn) -> TokenOut:
    db = get_db()
    try:
        normalized_email = str(payload.email).strip().lower()
        existing = db.execute(select(User).where(User.email == normalized_email)).scalar_one_or_none()
        if existing:
            raise HTTPException(status_code=409, detail="Email already in use")

        user = User(
            full_name=payload.full_name.strip(),
            email=normalized_email,
            password_hash=hash_password(payload.password),
        )
        db.add(user)
        db.flush()
        apply_pending_project_invites_for_user(db, user)
        db.commit()
        db.refresh(user)

        token = create_access_token(user_id=user.id)
        return TokenOut(access_token=token)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Email already in use")
    finally:
        db.close()


@app.post("/api/auth/login", response_model=TokenOut)
def login(payload: AuthLoginIn) -> TokenOut:
    db = get_db()
    try:
        normalized_email = str(payload.email).strip().lower()
        user = db.execute(select(User).where(User.email == normalized_email)).scalar_one_or_none()
        if not user or not verify_password(payload.password, user.password_hash):
            raise HTTPException(status_code=401, detail="Invalid email or password")
        token = create_access_token(user_id=user.id)
        return TokenOut(access_token=token)
    finally:
        db.close()


@app.post("/api/auth/dev-login", response_model=TokenOut)
def dev_login(payload: DevLoginIn) -> TokenOut:
    """
    Dev/test helper: creates a user + workspace if missing, and returns a valid JWT.
    This allows quick testing of UI flows without handling auth.
    """
    db = get_db()
    try:
        email = str(payload.email or "dev@local.test").strip().lower()
        full_name = (payload.full_name or "Dev User").strip() or "Dev User"

        user = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
        if not user:
            user = User(
                full_name=full_name,
                email=email,
                password_hash=hash_password("devpassword123"),
            )
            db.add(user)
            db.flush()
            apply_pending_project_invites_for_user(db, user)
            db.commit()
            db.refresh(user)

        # Ensure an owned workspace exists (not a stranger's team where user is only member).
        workspace_id = find_owned_workspace_id(db, user)
        if workspace_id is None:
            workspace = Workspace(
                name="Dev Workspace",
                created_by_user_id=user.id,
                email_reminders_enabled=bool(payload.email_reminders_enabled),
            )
            db.add(workspace)
            db.flush()
            member = WorkspaceMember(workspace_id=workspace.id, user_id=user.id, role="owner")
            db.add(member)
            db.commit()

        token = create_access_token(user_id=user.id)
        return TokenOut(access_token=token)
    finally:
        db.close()


@app.get("/api/me", response_model=MeOut)
def me(current_user: User = Depends(get_current_user)) -> MeOut:
    return MeOut(
        id=int(current_user.id),
        full_name=current_user.full_name,
        email=current_user.email,
    )


@app.post("/api/onboarding/workspace")
def create_workspace(payload: WorkspaceCreateIn, current_user: User = Depends(get_current_user)) -> dict:
    db = get_db()
    try:
        name = payload.name.strip()
        if not name:
            raise HTTPException(status_code=400, detail="Workspace name is required")

        workspace = Workspace(
            name=name,
            created_by_user_id=current_user.id,
            email_reminders_enabled=payload.email_reminders_enabled,
        )
        db.add(workspace)
        db.flush()  # get workspace.id

        member = WorkspaceMember(workspace_id=workspace.id, user_id=current_user.id, role="owner")
        db.add(member)

        db.commit()
        return {"workspace_id": workspace.id, "name": workspace.name}
    finally:
        db.close()


@app.get("/api/dashboard", response_model=DashboardOut)
def dashboard(current_user: User = Depends(get_current_user)) -> DashboardOut:
    db = get_db()
    try:
        # Dashboard counters:
        # - own_tasks: active standalone tasks created by current user
        # - project_tasks: active tasks inside projects created by current user
        #   (exclude tasks from projects owned by other users)
        recent_stmt = (
            select(Task)
            .where(Task.created_by_user_id == current_user.id)
            .order_by(Task.created_at.desc())
            .limit(10)
        )
        recent_tasks = list(db.execute(recent_stmt).scalars().all())

        active_own_tasks_stmt = (
            select(Task)
            .where(
                Task.created_by_user_id == current_user.id,
                Task.project_id.is_(None),
                Task.status != "COMPLETED",
            )
            .limit(5000)
        )
        own_tasks = len(list(db.execute(active_own_tasks_stmt).scalars().all()))

        own_project_ids_stmt = select(Project.id).where(Project.created_by_user_id == current_user.id).limit(5000)
        own_project_ids = list(db.execute(own_project_ids_stmt).scalars().all())
        if own_project_ids:
            active_project_tasks_stmt = (
                select(Task)
                .where(
                    Task.project_id.in_(own_project_ids),
                    Task.status != "COMPLETED",
                )
                .limit(5000)
            )
            project_tasks = len(list(db.execute(active_project_tasks_stmt).scalars().all()))
        else:
            project_tasks = 0

        def to_task_out(t: Task) -> TaskOut:
            return TaskOut(
                id=t.id,
                title=t.title,
                description=t.description,
                status=t.status,
                due_at=t.due_at,
                project_id=t.project_id,
                assigned_user_id=t.assigned_user_id,
                assigned_user_name=None,
                email_reminder_enabled=bool(t.email_reminder_enabled),
                reminder_sent_at=t.reminder_sent_at,
            )

        return DashboardOut(
            own_tasks=own_tasks,
            project_tasks=project_tasks,
            recent=[to_task_out(t) for t in recent_tasks[:3]],
        )
    finally:
        db.close()


@app.get("/api/tasks", response_model=list[TaskOut])
def list_tasks(
    current_user: User = Depends(get_current_user),
    scope: Literal["your", "assistant"] = Query(
        "your",
        description='"your" = standalone tasks you created. "assistant" = those plus tasks in projects you can access.',
    ),
) -> list[TaskOut]:
    db = get_db()
    try:
        # "your": only standalone tasks created by the current user (Your Tasks page).
        # "assistant": include project tasks the user can see (AI / bulk actions).
        if scope == "your":
            where_clause = and_(
                Task.created_by_user_id == current_user.id,
                Task.project_id.is_(None),
            )
        else:
            visible_ids = visible_project_ids_for_user(db, current_user)
            standalone = and_(
                Task.created_by_user_id == current_user.id,
                Task.project_id.is_(None),
            )
            if visible_ids:
                where_clause = or_(standalone, Task.project_id.in_(visible_ids))
            else:
                where_clause = standalone
        tasks_stmt = (
            select(Task)
            .where(where_clause)
            # MySQL doesn't support `NULLS LAST` in ORDER BY.
            # Put non-null due_at first, then order by due_at and created time.
            .order_by(Task.due_at.is_(None), Task.due_at.asc(), Task.created_at.desc())
            .limit(2000 if scope == "assistant" else 1000)
        )
        tasks = list(db.execute(tasks_stmt).scalars().all())
        return [
            TaskOut(
                id=t.id,
                title=t.title,
                description=t.description,
                status=t.status,
                due_at=t.due_at,
                project_id=t.project_id,
                assigned_user_id=t.assigned_user_id,
                assigned_user_name=None,
                email_reminder_enabled=bool(t.email_reminder_enabled),
                reminder_sent_at=t.reminder_sent_at,
            )
            for t in tasks
        ]
    finally:
        db.close()


@app.post("/api/tasks", response_model=TaskOut)
def create_task(payload: TaskCreateIn, current_user: User = Depends(get_current_user)) -> TaskOut:
    db = get_db()
    try:
        workspace_id: Optional[int] = None
        if payload.project_id is not None:
            project = db.get(Project, payload.project_id)
            if not project:
                raise HTTPException(status_code=404, detail="Project not found")
            membership = get_workspace_membership(
                db,
                workspace_id=int(project.workspace_id),
                user_id=int(current_user.id),
            )
            if not membership:
                raise HTTPException(status_code=403, detail="Not allowed to add tasks to this project")
            workspace_id = int(project.workspace_id)
            assert_assignee_in_workspace(db, workspace_id=workspace_id, assignee_user_id=payload.assigned_user_id)
        else:
            if payload.assigned_user_id is not None and int(payload.assigned_user_id) != int(current_user.id):
                raise HTTPException(
                    status_code=400,
                    detail="Standalone tasks can only be assigned to yourself",
                )
            workspace_id = find_owned_workspace_id(db, current_user)
            if workspace_id is None:
                # UX hardening: if onboarding was skipped, create a default personal workspace
                # so task creation still works.
                workspace = Workspace(
                    name="My Personal Tasks",
                    created_by_user_id=current_user.id,
                    email_reminders_enabled=False,
                )
                db.add(workspace)
                db.flush()  # populate workspace.id
                db.add(
                    WorkspaceMember(
                        workspace_id=workspace.id,
                        user_id=current_user.id,
                        role="owner",
                    )
                )
                db.commit()
                workspace_id = int(workspace.id)
            assert_assignee_in_workspace(db, workspace_id=workspace_id, assignee_user_id=payload.assigned_user_id)

        workspace = db.get(Workspace, workspace_id)
        email_enabled_default = bool(getattr(workspace, "email_reminders_enabled", False)) if workspace else False
        email_enabled = payload.email_reminder_enabled if payload.email_reminder_enabled is not None else email_enabled_default

        task = Task(
            workspace_id=workspace_id,
            created_by_user_id=current_user.id,
            project_id=payload.project_id,
            assigned_user_id=payload.assigned_user_id,
            title=payload.title.strip(),
            description=(payload.description.strip() if isinstance(payload.description, str) and payload.description.strip() else None),
            category="",
            status="TODO",
            due_at=payload.due_at,
            email_reminder_enabled=bool(email_enabled),
        )
        db.add(task)
        db.commit()
        db.refresh(task)

        return TaskOut(
            id=task.id,
            title=task.title,
            description=task.description,
            status=task.status,
            due_at=task.due_at,
            project_id=task.project_id,
            assigned_user_id=task.assigned_user_id,
            assigned_user_name=None,
            email_reminder_enabled=bool(task.email_reminder_enabled),
            reminder_sent_at=task.reminder_sent_at,
        )
    finally:
        db.close()


@app.patch("/api/tasks/{task_id}", response_model=TaskOut)
def update_task(task_id: int, payload: TaskUpdateIn, current_user: User = Depends(get_current_user)) -> TaskOut:
    db = get_db()
    try:
        task = db.get(Task, task_id)
        if not task:
            raise HTTPException(status_code=404, detail="Task not found")
        workspace_id = int(task.workspace_id)

        membership = get_workspace_membership(
            db,
            workspace_id=workspace_id,
            user_id=int(current_user.id),
        )
        if not membership:
            raise HTTPException(status_code=404, detail="Task not found")

        # Permission rules:
        # - Project tasks:
        #   - workspace/project owner can edit/mark any task in that workspace
        #   - members can edit/mark only tasks they created
        # - Standalone tasks (Your Tasks):
        #   - only the task creator can edit/mark
        can_edit = False
        if task.project_id is not None:
            current_membership = db.execute(
                select(WorkspaceMember).where(
                    WorkspaceMember.workspace_id == task.workspace_id,
                    WorkspaceMember.user_id == current_user.id,
                )
            ).scalar_one_or_none()
            is_owner = bool(current_membership and current_membership.role == "owner")
            can_edit = is_owner or int(task.created_by_user_id) == int(current_user.id)
        else:
            can_edit = int(task.created_by_user_id) == int(current_user.id)

        if not can_edit:
            raise HTTPException(
                status_code=403,
                detail="You can only edit your own tasks unless you are the project owner",
            )

        if payload.title is not None:
            task.title = payload.title.strip()
        if payload.description is not None:
            task.description = payload.description.strip() if payload.description.strip() else None
        if payload.status is not None:
            task.status = payload.status
        if payload.due_at is not None:
            task.due_at = payload.due_at
        if payload.email_reminder_enabled is not None:
            task.email_reminder_enabled = bool(payload.email_reminder_enabled)

        db.commit()
        db.refresh(task)
        return TaskOut(
            id=task.id,
            title=task.title,
            description=task.description,
            status=task.status,
            due_at=task.due_at,
            project_id=task.project_id,
            assigned_user_id=task.assigned_user_id,
            assigned_user_name=None,
            email_reminder_enabled=bool(task.email_reminder_enabled),
            reminder_sent_at=task.reminder_sent_at,
        )
    finally:
        db.close()


@app.delete("/api/tasks/{task_id}")
def delete_task(task_id: int, current_user: User = Depends(get_current_user)) -> dict:
    db = get_db()
    try:
        task = db.get(Task, task_id)
        if not task:
            raise HTTPException(status_code=404, detail="Task not found")
        workspace_id = int(task.workspace_id)
        membership = get_workspace_membership(
            db,
            workspace_id=workspace_id,
            user_id=int(current_user.id),
        )
        if not membership:
            raise HTTPException(status_code=404, detail="Task not found")

        # Delete permissions:
        # - standalone task: creator only
        # - project task: creator OR workspace/project owner
        is_owner = membership.role == "owner"
        is_creator = int(task.created_by_user_id) == int(current_user.id)
        if task.project_id is None:
            if not is_creator:
                raise HTTPException(status_code=403, detail="Only the task owner can delete this task")
        else:
            if not (is_creator or is_owner):
                raise HTTPException(
                    status_code=403,
                    detail="Only the task owner or project owner can delete this project task",
                )

        db.delete(task)
        db.commit()
        return {"ok": True}
    finally:
        db.close()


@app.post("/api/projects", response_model=ProjectOut)
def create_project(payload: ProjectCreateIn, current_user: User = Depends(get_current_user)) -> ProjectOut:
    db = get_db()
    try:
        workspace_id = find_owned_workspace_id(db, current_user)
        if workspace_id is None:
            # UX hardening: create a default personal workspace if onboarding was skipped.
            workspace = Workspace(
                name="My Personal Tasks",
                created_by_user_id=current_user.id,
                email_reminders_enabled=False,
            )
            db.add(workspace)
            db.flush()
            db.add(
                WorkspaceMember(
                    workspace_id=workspace.id,
                    user_id=current_user.id,
                    role="owner",
                )
            )
            db.commit()
            workspace_id = int(workspace.id)

        project = Project(
            workspace_id=workspace_id,
            created_by_user_id=current_user.id,
            title=payload.title.strip(),
            description=payload.description,
            project_type=payload.project_type,
        )
        db.add(project)
        db.commit()
        db.refresh(project)

        # New projects start with no tasks.
        return ProjectOut(
            id=project.id,
            title=project.title,
            description=project.description,
            project_type=project.project_type,
            status="PLANNING",
            progress=0,
            tasks=0,
        )
    finally:
        db.close()


@app.patch("/api/projects/{project_id}", response_model=ProjectOut)
def update_project(project_id: int, payload: ProjectUpdateIn, current_user: User = Depends(get_current_user)) -> ProjectOut:
    db = get_db()
    try:
        project = db.get(Project, project_id)
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")
        workspace_id = int(project.workspace_id)

        membership = db.execute(
            select(WorkspaceMember).where(
                WorkspaceMember.workspace_id == workspace_id,
                WorkspaceMember.user_id == current_user.id,
            )
        ).scalar_one_or_none()
        if not membership:
            raise HTTPException(status_code=404, detail="Project not found")
        if not user_can_edit_or_delete_project(membership=membership, project=project, user_id=int(current_user.id)):
            raise HTTPException(status_code=403, detail="Only project owners can edit projects")

        if payload.title is not None:
            project.title = payload.title.strip()
        if payload.description is not None:
            project.description = payload.description
        if payload.project_type is not None:
            project.project_type = payload.project_type

        db.commit()
        db.refresh(project)
        tasks_total = db.execute(select(Task).where(Task.workspace_id == workspace_id, Task.project_id == project.id)).scalars().all()
        total = len(tasks_total)
        completed = sum(1 for t in tasks_total if t.status == "COMPLETED")
        progress = int((completed / total) * 100) if total > 0 else 0
        status = "PLANNING" if total == 0 else "ACTIVE"
        return ProjectOut(
            id=project.id,
            title=project.title,
            description=project.description,
            project_type=project.project_type,
            status=status,
            progress=progress,
            tasks=total,
        )
    finally:
        db.close()


@app.post("/api/projects/{project_id}/members")
def add_project_member(project_id: int, payload: ProjectAddMemberIn, current_user: User = Depends(get_current_user)) -> dict:
    db = get_db()
    try:
        project = db.get(Project, project_id)
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")

        workspace_id = int(project.workspace_id)
        # Must be a member of this project's workspace (not only "primary" workspace).
        current_membership = get_workspace_membership(
            db,
            workspace_id=workspace_id,
            user_id=int(current_user.id),
        )
        if not current_membership:
            raise HTTPException(status_code=404, detail="Project not found")
        if current_membership.role != "owner":
            raise HTTPException(status_code=403, detail="Only project owners can add members")

        invite_email = str(payload.email).strip().lower()
        user = db.execute(select(User).where(User.email == invite_email)).scalar_one_or_none()
        project_link = f"{settings.FRONTEND_URL.rstrip('/')}/projects/{project.id}"

        if user:
            existing = db.execute(
                select(WorkspaceMember).where(
                    WorkspaceMember.workspace_id == workspace_id,
                    WorkspaceMember.user_id == user.id,
                )
            ).scalar_one_or_none()
            if not existing:
                db.add(
                    WorkspaceMember(
                        workspace_id=workspace_id,
                        user_id=user.id,
                        role=payload.role,
                    )
                )
            # Track explicit per-project membership for existing users too.
            invite = db.execute(
                select(ProjectInvite).where(
                    ProjectInvite.project_id == project.id,
                    ProjectInvite.email == invite_email,
                )
            ).scalar_one_or_none()
            if invite is None:
                invite = ProjectInvite(
                    project_id=project.id,
                    workspace_id=workspace_id,
                    invited_by_user_id=current_user.id,
                    email=invite_email,
                    role=payload.role,
                    invite_token=secrets.token_urlsafe(32),
                    status="ACCEPTED",
                    accepted_at=datetime.now(timezone.utc),
                )
                db.add(invite)
            else:
                invite.role = payload.role
                invite.status = "ACCEPTED"
                invite.accepted_at = datetime.now(timezone.utc)
            db.commit()
            email_sent = True
            email_error: Optional[str] = None
            try:
                send_reminder_email(
                    to_email=invite_email,
                    subject=f"You were added to project: {project.title}",
                    body=(
                        f"Hi,\n\nYou were added to the shared project '{project.title}' in MyTask AI.\n"
                        f"Open it here:\n{project_link}\n\n"
                        "If you're not logged in, sign in first."
                    ),
                )
            except Exception as e:
                email_sent = False
                email_error = str(e)
            return {
                "ok": True,
                "invited_existing_user": True,
                "project_link": project_link,
                "email_sent": email_sent,
                "email_error": email_error,
                "member": {"user_id": int(user.id), "name": user.full_name, "role": payload.role},
            }

        invite = db.execute(
            select(ProjectInvite).where(
                ProjectInvite.project_id == project.id,
                ProjectInvite.email == invite_email,
            )
        ).scalar_one_or_none()
        if invite is None:
            invite = ProjectInvite(
                project_id=project.id,
                workspace_id=workspace_id,
                invited_by_user_id=current_user.id,
                email=invite_email,
                role=payload.role,
                invite_token=secrets.token_urlsafe(32),
                status="PENDING",
            )
            db.add(invite)
        else:
            invite.role = payload.role
            invite.status = "PENDING"
            invite.accepted_at = None
            if not invite.invite_token:
                invite.invite_token = secrets.token_urlsafe(32)
        db.commit()

        signup_link = f"{settings.FRONTEND_URL.rstrip('/')}/signup"
        email_sent = True
        email_error: Optional[str] = None
        try:
            send_reminder_email(
                to_email=invite_email,
                subject=f"Invitation to join project: {project.title}",
                body=(
                    f"Hi,\n\nYou were invited to join the shared project '{project.title}' in MyTask AI.\n"
                    f"Create your account first using this email address ({invite_email}), then sign in:\n{signup_link}\n\n"
                    f"After sign up, you'll see the project here:\n{project_link}"
                ),
            )
        except Exception as e:
            email_sent = False
            email_error = str(e)
        return {
            "ok": True,
            "invited_existing_user": False,
            "invite_requires_signup": True,
            "project_link": project_link,
            "email_sent": email_sent,
            "email_error": email_error,
        }
    finally:
        db.close()


@app.delete("/api/projects/{project_id}")
def delete_project(project_id: int, current_user: User = Depends(get_current_user)) -> dict:
    db = get_db()
    try:
        project = db.get(Project, project_id)
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")
        workspace_id = int(project.workspace_id)

        membership = db.execute(
            select(WorkspaceMember).where(
                WorkspaceMember.workspace_id == workspace_id,
                WorkspaceMember.user_id == current_user.id,
            )
        ).scalar_one_or_none()
        if not membership:
            raise HTTPException(status_code=404, detail="Project not found")
        if not user_can_edit_or_delete_project(membership=membership, project=project, user_id=int(current_user.id)):
            raise HTTPException(status_code=403, detail="Only project owners can delete projects")

        # Keep orphaned tasks by detaching them from the deleted project.
        tasks_stmt = select(Task).where(Task.workspace_id == workspace_id, Task.project_id == project_id)
        for t in db.execute(tasks_stmt).scalars().all():
            t.project_id = None

        db.delete(project)
        db.commit()
        return {"ok": True}
    finally:
        db.close()


@app.post("/api/projects/{project_id}/leave")
def leave_project(project_id: int, current_user: User = Depends(get_current_user)) -> dict:
    db = get_db()
    try:
        project = db.get(Project, project_id)
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")
        workspace_id = int(project.workspace_id)
        membership = get_workspace_membership(db, workspace_id=workspace_id, user_id=int(current_user.id))
        if not membership:
            raise HTTPException(status_code=404, detail="Project not found")
        if membership.role == "owner" or int(project.created_by_user_id) == int(current_user.id):
            raise HTTPException(status_code=403, detail="Only project members can leave this project")

        email = (current_user.email or "").strip().lower()
        if not email:
            raise HTTPException(status_code=400, detail="No email found for current user")

        invite = db.execute(
            select(ProjectInvite).where(
                ProjectInvite.project_id == project_id,
                ProjectInvite.email == email,
                ProjectInvite.status == "ACCEPTED",
            )
        ).scalar_one_or_none()
        if not invite:
            raise HTTPException(status_code=404, detail="You are not a member of this project")

        db.delete(invite)
        db.commit()
        return {"ok": True}
    finally:
        db.close()


@app.get("/api/projects", response_model=list[ProjectOut])
def list_projects(current_user: User = Depends(get_current_user)) -> list[ProjectOut]:
    db = get_db()
    try:
        visible_ids = visible_project_ids_for_user(db, current_user)
        if not visible_ids:
            return []
        projects_stmt = (
            select(Project)
            .where(Project.id.in_(visible_ids))
            .order_by(Project.created_at.desc())
            .limit(50)
        )
        projects = list(db.execute(projects_stmt).scalars().all())

        out: list[ProjectOut] = []
        for p in projects:
            tasks_total = db.execute(select(Task).where(Task.workspace_id == p.workspace_id, Task.project_id == p.id)).scalars().all()
            total = len(tasks_total)
            completed = sum(1 for t in tasks_total if t.status == "COMPLETED")
            progress = int((completed / total) * 100) if total > 0 else 0
            status = "PLANNING" if total == 0 else "ACTIVE"

            out.append(
                ProjectOut(
                    id=p.id,
                    title=p.title,
                    description=p.description,
                    project_type=p.project_type,
                    status=status,
                    progress=progress,
                    tasks=total,
                )
            )
        return out
    finally:
        db.close()


@app.get("/api/projects/{project_id}", response_model=ProjectDetailOut)
def project_detail(project_id: int, current_user: User = Depends(get_current_user)) -> ProjectDetailOut:
    db = get_db()
    try:
        project = db.get(Project, project_id)
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")

        membership = db.execute(
            select(WorkspaceMember).where(
                WorkspaceMember.workspace_id == project.workspace_id,
                WorkspaceMember.user_id == current_user.id,
            )
        ).scalar_one_or_none()
        if not membership:
            raise HTTPException(status_code=404, detail="Project not found")
        can_access = (
            membership.role == "owner"
            or int(project.created_by_user_id) == int(current_user.id)
            or is_project_member(db, project_id=int(project.id), user=current_user)
        )
        if not can_access:
            raise HTTPException(status_code=404, detail="Project not found")
        workspace_id = int(project.workspace_id)

        # Project members should be project-specific, not the whole workspace.
        # Start with the creator (owner), then include explicitly accepted project invites.
        members_out: list[dict] = []
        seen_member_user_ids: set[int] = set()
        creator = db.get(User, int(project.created_by_user_id))
        if creator:
            creator_id = int(creator.id)
            seen_member_user_ids.add(creator_id)
            members_out.append({"user_id": creator_id, "name": str(creator.full_name), "role": "owner"})

        accepted_invites = list(
            db.execute(
                select(ProjectInvite).where(
                    ProjectInvite.project_id == project_id,
                    ProjectInvite.status == "ACCEPTED",
                )
            ).scalars().all()
        )
        if accepted_invites:
            invite_emails = {str(inv.email).strip().lower() for inv in accepted_invites}
            invited_users = list(db.execute(select(User).where(User.email.in_(invite_emails))).scalars().all())
            user_by_email = {str(u.email).strip().lower(): u for u in invited_users}
            for inv in accepted_invites:
                u = user_by_email.get(str(inv.email).strip().lower())
                if not u:
                    continue
                uid = int(u.id)
                if uid in seen_member_user_ids:
                    continue
                seen_member_user_ids.add(uid)
                members_out.append({"user_id": uid, "name": str(u.full_name), "role": str(inv.role)})

        tasks_stmt = select(Task).where(Task.workspace_id == workspace_id, Task.project_id == project_id).order_by(Task.created_at.desc()).limit(100)
        tasks = list(db.execute(tasks_stmt).scalars().all())

        assigned_name_by_user_id: dict[int, str] = {}
        assigned_ids = {t.assigned_user_id for t in tasks if t.assigned_user_id is not None}
        created_by_ids = {t.created_by_user_id for t in tasks}
        all_user_ids = set(assigned_ids) | set(created_by_ids)
        if all_user_ids:
            users_stmt = select(User.id, User.full_name).where(User.id.in_(all_user_ids))
            for row in db.execute(users_stmt).all():
                assigned_name_by_user_id[int(row[0])] = str(row[1])

        return ProjectDetailOut(
            project=ProjectOut(
                id=project.id,
                title=project.title,
                description=project.description,
                project_type=project.project_type,
                status=None,
                progress=None,
                tasks=len(tasks),
            ),
            members=members_out,
            tasks=[
                TaskOut(
                    id=t.id,
                    title=t.title,
                    description=t.description,
                    status=t.status,
                    due_at=t.due_at,
                    project_id=t.project_id,
                    assigned_user_id=t.assigned_user_id,
                    assigned_user_name=assigned_name_by_user_id.get(int(t.assigned_user_id)) if t.assigned_user_id is not None else None,
                    created_by_user_name=assigned_name_by_user_id.get(int(t.created_by_user_id)),
                )
                for t in tasks
            ],
            is_owner=user_can_edit_or_delete_project(
                membership=membership,
                project=project,
                user_id=int(current_user.id),
            ),
            is_workspace_owner=(membership.role == "owner"),
        )
    finally:
        db.close()


@app.get("/api/health")
def health() -> dict:
    return {"ok": True}


class AiChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)


class AiChatOut(BaseModel):
    reply: str
    suggested_task_title: Optional[str]=None
    suggested_due_at: Optional[datetime]=None
    suggested_action: Optional[
        Literal[
            "TASK",
            "PROJECT_SHARED",
            "PROJECT_SOLO",
            "TASK_COMPLETE",
            "TASK_DELETE",
            "TASK_RENAME",
            "PROJECT_RENAME",
            "PROJECT_DELETE",
        ]
    ] = None
    suggested_project_title: Optional[str] = None
    suggested_target_title: Optional[str] = None
    suggested_new_title: Optional[str] = None


def ai_fallback(message: str) -> AiChatOut:
    # Simple heuristic fallback when OPENAI_API_KEY is not configured.
    lower = message.lower()
    now_utc = datetime.now(timezone.utc)

    # Minimal real-time parser for relative due times in fallback mode.
    due_at: Optional[datetime] = None
    target_day = now_utc
    if "tomorrow" in lower:
        target_day = now_utc + timedelta(days=1)
    elif "today" in lower:
        target_day = now_utc

    time_match = re.search(r"\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b", lower)
    if "today" in lower or "tomorrow" in lower or time_match:
        hour = now_utc.hour
        minute = now_utc.minute
        if time_match:
            hour = int(time_match.group(1))
            minute = int(time_match.group(2) or "0")
            am_pm = time_match.group(3)
            if am_pm == "pm" and hour != 12:
                hour += 12
            if am_pm == "am" and hour == 12:
                hour = 0
        due_at = target_day.replace(hour=hour, minute=minute, second=0, microsecond=0)

    is_project = "project" in lower
    is_shared = any(k in lower for k in ["shared", "team", "collab", "collaborate"])
    is_solo = any(k in lower for k in ["solo", "personal project", "my project"])

    if is_project:
        action: Literal["PROJECT_SHARED", "PROJECT_SOLO"] = "PROJECT_SHARED" if is_shared and not is_solo else "PROJECT_SOLO"
        return AiChatOut(
            reply="I can create that project for you. Confirm the action below to save it.",
            suggested_action=action,
            suggested_project_title=message.strip(),
            suggested_task_title=None,
            suggested_due_at=due_at,
        )

    if "mark" in lower and "complete" in lower and "task" in lower:
        return AiChatOut(
            reply="I can mark that task as completed. Confirm to apply.",
            suggested_action="TASK_COMPLETE",
            suggested_target_title=message.strip(),
        )
    if ("delete" in lower or "remove" in lower) and "task" in lower:
        return AiChatOut(
            reply="I can delete that task. Confirm to apply.",
            suggested_action="TASK_DELETE",
            suggested_target_title=message.strip(),
        )
    if "rename" in lower or "change name" in lower:
        tpos = lower.find("task")
        ppos = lower.find("project")
        if tpos != -1 and (ppos == -1 or tpos < ppos):
            return AiChatOut(
                reply="I can rename that task. Confirm to apply.",
                suggested_action="TASK_RENAME",
                suggested_target_title=message.strip(),
            )
    if ("rename" in lower or "change name" in lower) and "project" in lower:
        return AiChatOut(
            reply="I can rename that project. Confirm to apply.",
            suggested_action="PROJECT_RENAME",
            suggested_target_title=message.strip(),
        )
    if ("delete" in lower or "remove" in lower) and "project" in lower:
        return AiChatOut(
            reply="I can delete that project. Confirm to apply.",
            suggested_action="PROJECT_DELETE",
            suggested_target_title=message.strip(),
        )

    return AiChatOut(
        reply="Got it! I can turn that into a task. Confirm below to save it.",
        suggested_action="TASK",
        suggested_task_title=message.strip(),
        suggested_due_at=due_at,
    )


@app.post("/api/ai/chat", response_model=AiChatOut)
def ai_chat(payload: AiChatIn, _user: User = Depends(get_current_user)) -> AiChatOut:
    if not settings.OPENAI_API_KEY:
        return ai_fallback(payload.message)

    now_utc = datetime.now(timezone.utc)
    system_prompt = (
        "You are MyTask AI, a productivity assistant. "
        f"Current UTC datetime is {now_utc.isoformat()}. "
        "Always interpret relative dates/times (today, tomorrow, next week, this Friday, etc.) from this current datetime. "
        "Parse the user's message and decide whether they want a task or a project. "
        "Use TASK for todos/reminders/actions, PROJECT_SHARED for team/shared projects, PROJECT_SOLO for personal/solo projects. "
        "Use TASK_COMPLETE when user asks to mark/complete a task, TASK_DELETE when user asks to delete a task, "
        "TASK_RENAME when user asks to rename/re-title a task (set suggested_target_title to the current task name and suggested_new_title to the new name when possible), "
        "PROJECT_RENAME when user asks to rename a project, PROJECT_DELETE when user asks to delete a project. "
        "Return ONLY valid JSON matching this schema: "
        "{\"reply\": string, "
        "\"suggested_action\": one of [\"TASK\",\"PROJECT_SHARED\",\"PROJECT_SOLO\",\"TASK_COMPLETE\",\"TASK_DELETE\",\"TASK_RENAME\",\"PROJECT_RENAME\",\"PROJECT_DELETE\"]|null, "
        "\"suggested_task_title\": string|null, "
        "\"suggested_project_title\": string|null, "
        "\"suggested_target_title\": string|null, "
        "\"suggested_new_title\": string|null, "
        "\"suggested_due_at\": ISO-8601 string|null}. "
        "The reply must be user-friendly and ask for confirmation before saving."
    )

    user_prompt = payload.message

    try:
        import json
        import urllib.request

        url = "https://api.openai.com/v1/chat/completions"
        body = json.dumps(
            {
                "model": settings.OPENAI_MODEL,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                "temperature": 0.2,
            }
        ).encode("utf-8")

        req = urllib.request.Request(
            url,
            data=body,
            headers={
                "Authorization": f"Bearer {settings.OPENAI_API_KEY}",
                "Content-Type": "application/json",
            },
            method="POST",
        )

        with urllib.request.urlopen(req, timeout=30) as resp:
            resp_data = json.loads(resp.read().decode("utf-8"))

        content = (
            (resp_data.get("choices") or [{}])[0]
            .get("message", {})
            .get("content", "")
        )

        # Parse JSON from model output.
        data = json.loads(content)

        reply = str(data.get("reply") or "Got it!")

        suggested_task_title = data.get("suggested_task_title")
        if suggested_task_title is not None:
            suggested_task_title = str(suggested_task_title)

        suggested_project_title = data.get("suggested_project_title")
        if suggested_project_title is not None:
            suggested_project_title = str(suggested_project_title)

        suggested_action = data.get("suggested_action")
        if suggested_action not in (
            "TASK",
            "PROJECT_SHARED",
            "PROJECT_SOLO",
            "TASK_COMPLETE",
            "TASK_DELETE",
            "TASK_RENAME",
            "PROJECT_RENAME",
            "PROJECT_DELETE",
        ):
            suggested_action = None

        suggested_target_title = data.get("suggested_target_title")
        if suggested_target_title is not None:
            suggested_target_title = str(suggested_target_title)

        suggested_new_title = data.get("suggested_new_title")
        if suggested_new_title is not None:
            suggested_new_title = str(suggested_new_title)

        suggested_due_at = data.get("suggested_due_at")
        due_dt: Optional[datetime] = None
        if isinstance(suggested_due_at, str) and suggested_due_at.strip():
            try:
                due_dt = datetime.fromisoformat(suggested_due_at.replace("Z", "+00:00"))
            except ValueError:
                due_dt = None

        return AiChatOut(
            reply=reply,
            suggested_action=suggested_action,
            suggested_task_title=suggested_task_title,
            suggested_project_title=suggested_project_title,
            suggested_target_title=suggested_target_title,
            suggested_new_title=suggested_new_title,
            suggested_due_at=due_dt,
        )
    except Exception:
        return ai_fallback(payload.message)

