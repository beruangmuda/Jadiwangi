import io
import math
import os
import re
import secrets
import hashlib
import hmac
import uuid
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Annotated
from html import escape
from urllib.parse import quote
from zoneinfo import ZoneInfo

import bcrypt
import httpx
import pandas as pd
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI, File, Header, HTTPException, UploadFile, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from pymongo.errors import DuplicateKeyError
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

mongo_url = os.environ["MONGO_URL"]
db_name = os.environ["DB_NAME"]
admin_email = os.environ["ADMIN_EMAIL"]
admin_password = os.environ["ADMIN_PASSWORD"]
legacy_admin_email = os.environ["LEGACY_ADMIN_EMAIL"]
jwt_secret = os.environ["JWT_SECRET_KEY"]
email_key = os.environ["EMERGENT_EMAIL_KEY"]
email_from_name = os.environ["EMAIL_FROM_NAME"]
email_reply_to = os.environ.get("EMAIL_REPLY_TO")
app_frontend_url = os.environ["APP_FRONTEND_URL"].rstrip("/")

client = AsyncIOMotorClient(mongo_url)
db = client[db_name]
app = FastAPI(title="Jadiwangi Customer Dashboard")
api_router = APIRouter(prefix="/api")
security = HTTPBearer()
TOKEN_EXPIRY_HOURS = 12
EMAIL_BASE_URL = "https://integrations.emergentagent.com"


class LoginInput(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    manager_name: str


class Customer(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    name: str
    phone: str
    last_transaction: str
    days_inactive: int
    transaction_count: int
    lifetime_value: float
    favorite_service: str
    status: str
    contact_status: str = "Belum dihubungi"
    usual_day: str = "Belum cukup data"
    usual_time: str = "Waktu belum tercatat"
    promo_suggestion: str = "Promo Kangen 10%"
    outlet: str = "Tidak tercatat"
    last_contacted_at: str | None = None
    can_draft_whatsapp: bool = True
    days_until_next_draft: int = 0


class DashboardData(BaseModel):
    customers: list[Customer]
    total_customers: int
    active_customers: int
    dormant_customers: int
    at_risk_value: float
    source_name: str
    updated_at: str
    upload_history: list[dict] = []


class ContactUpdate(BaseModel):
    contact_status: str = "Sudah dihubungi"


class AccountResponse(BaseModel):
    email: EmailStr
    manager_name: str


class EmailUpdate(BaseModel):
    email: EmailStr


class PasswordUpdate(BaseModel):
    new_password: str = Field(min_length=8, max_length=128)


class ResetRequest(BaseModel):
    email: EmailStr


class ResetPassword(BaseModel):
    token: str = Field(min_length=20, max_length=255)
    new_password: str = Field(min_length=8, max_length=128)


class AppTransaction(BaseModel):
    event_id: str = Field(min_length=8, max_length=128)
    transaction_id: str = Field(min_length=1, max_length=128)
    customer_name: str = Field(min_length=1, max_length=200)
    phone: str = Field(min_length=5, max_length=40)
    transaction_at: datetime
    total: float = Field(gt=0)
    service: str = Field(min_length=1, max_length=120)
    outlet: str = Field(min_length=1, max_length=120)

    @field_validator("transaction_at")
    @classmethod
    def transaction_time_must_include_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None:
            raise ValueError("transaction_at harus menyertakan zona waktu")
        return value

    @field_validator("phone")
    @classmethod
    def phone_must_normalize_to_identity(cls, value: str) -> str:
        if len(re.sub(r"\D", "", value)) < 9:
            raise ValueError("Nomor WhatsApp tidak valid")
        return value


class WebhookKeyResponse(BaseModel):
    webhook_key: str
    endpoint_path: str = "/api/integrations/jadiwangi-app/transactions"


def create_token(email: str) -> str:
    expires = datetime.now(timezone.utc) + timedelta(hours=TOKEN_EXPIRY_HOURS)
    return jwt.encode({"sub": email, "exp": expires}, jwt_secret, algorithm="HS256")


def password_hash(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def password_matches(password: str, hashed: str) -> bool:
    return bcrypt.checkpw(password.encode("utf-8"), hashed.encode("utf-8"))


async def manager_account() -> dict:
    account = await db.manager_accounts.find_one({"account_id": "primary"}, {"_id": 0})
    if account:
        return account
    account = {
        "account_id": "primary",
        "email": admin_email.lower(),
        "password_hash": password_hash(admin_password),
        "manager_name": "Pengelola Jadiwangi",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.manager_accounts.insert_one(account.copy())
    return account


async def webhook_config() -> dict | None:
    return await db.integration_settings.find_one({"integration": "jadiwangi_app"}, {"_id": 0})


def growth_periods(now: datetime) -> dict[str, tuple[datetime, datetime, datetime, datetime]]:
    jakarta = ZoneInfo("Asia/Jakarta")
    local = now.astimezone(jakarta)
    day = local.replace(hour=0, minute=0, second=0, microsecond=0)
    week = day - timedelta(days=day.weekday())
    month = day.replace(day=1)
    next_month = (month.replace(year=month.year + 1, month=1) if month.month == 12 else month.replace(month=month.month + 1))
    previous_month = (month - timedelta(days=1)).replace(day=1)
    year = day.replace(month=1, day=1)
    def prior_year(value: datetime) -> datetime:
        try:
            return value.replace(year=value.year - 1)
        except ValueError:
            return value.replace(year=value.year - 1, day=28)
    return {
        "daily": (day, day + timedelta(days=1), day - timedelta(days=1), day),
        "weekly": (week, week + timedelta(days=7), week - timedelta(days=7), week),
        "monthly": (month, next_month, previous_month, month),
        "yearly": (year, year.replace(year=year.year + 1), year.replace(year=year.year - 1), year),
        "ytd": (year, local, year.replace(year=year.year - 1), prior_year(local)),
    }


def period_metrics(rows: list[dict], first_seen: dict[str, datetime], start: datetime, end: datetime) -> dict:
    current = [row for row in rows if start <= row["transaction_at"] < end]
    customers = {row["customer_key"] for row in current}
    return {"new_customers": sum(1 for key in customers if first_seen[key] >= start), "returning_customers": sum(1 for key in customers if first_seen[key] < start), "transaction_count": len(current), "revenue": round(sum(row["total"] for row in current), 2)}


def shift_month(value: datetime, months_back: int) -> datetime:
    month_index = value.year * 12 + value.month - 1 - months_back
    year, month = divmod(month_index, 12)
    return value.replace(year=year, month=month + 1, day=1, hour=0, minute=0, second=0, microsecond=0)


def churn_history(rows: list[dict], now: datetime) -> list[dict]:
    jakarta = ZoneInfo("Asia/Jakarta")
    month_start = now.astimezone(jakarta).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    history = []
    for offset in range(11, -1, -1):
        current_start = shift_month(month_start, offset)
        previous_start = shift_month(current_start, 1)
        active_previous = {row["customer_key"] for row in rows if previous_start <= row["transaction_at"] < current_start}
        active_current = {row["customer_key"] for row in rows if current_start <= row["transaction_at"] < shift_month(current_start, -1)}
        churned = active_previous - active_current
        rate = None if not active_previous else round(len(churned) / len(active_previous) * 100, 1)
        history.append({"month": current_start.strftime("%Y-%m"), "label": current_start.strftime("%b %y"), "rate": rate, "churned_customers": len(churned), "base_customers": len(active_previous)})
    return history


def assert_safe_email(subject: str, html: str) -> None:
    if any(tag in html.lower() for tag in ("<form", "<input", "<textarea", "<select")):
        raise ValueError("Email tidak boleh memuat form atau input.")
    links = re.findall(r'(?:href|src)=["\']([^"\']+)', html, flags=re.I)
    for link in links:
        if not link.startswith("https://"):
            raise ValueError("Tautan email wajib HTTPS.")
    if any(phrase in f"{subject} {html}".lower() for phrase in ("reply with your password", "send your password", "cvv", "seed phrase")):
        raise ValueError("Konten email tidak aman.")


async def send_email(*, recipient: str, subject: str, html: str) -> str | None:
    assert_safe_email(subject, html)
    payload = {"to": [recipient], "subject": subject, "html": html, "from_name": email_from_name}
    if email_reply_to:
        payload["contact_email"] = email_reply_to
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.post(f"{EMAIL_BASE_URL}/api/v1/email/send", headers={"X-Email-Key": email_key}, json=payload)
        response.raise_for_status()
        return response.json().get("id")
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code in (402, 403, 409):
            raise HTTPException(status_code=503, detail="Email sementara tidak tersedia.") from exc
        raise HTTPException(status_code=502, detail="Tautan reset belum dapat dikirim.") from exc
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="Tautan reset belum dapat dikirim.") from exc


async def manager_required(
    credentials: Annotated[HTTPAuthorizationCredentials, Depends(security)],
) -> str:
    try:
        payload = jwt.decode(credentials.credentials, jwt_secret, algorithms=["HS256"])
        account = await manager_account()
        if payload.get("sub") != account["email"]:
            raise JWTError("Akun tidak sesuai")
        return payload["sub"]
    except JWTError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sesi tidak valid atau sudah berakhir.") from exc


def normalize_phone(value: object) -> str:
    digits = re.sub(r"\D", "", str(value or ""))
    if digits.startswith("620"):
        digits = digits[3:]
    if digits.startswith("0"):
        return "62" + digits[1:]
    if digits.startswith("8"):
        return "62" + digits
    return digits


def normalize_columns(frame: pd.DataFrame) -> dict[str, str]:
    normalized = {re.sub(r"[^a-z0-9]", "", str(column).lower()): column for column in frame.columns}
    aliases = {
        "name": ["nama", "namapelanggan", "customer", "customername", "pelanggan"],
        "phone": ["nohp", "nomorhp", "nomorhpwhatsapp", "nomorwhatsapp", "nohpwa", "whatsapp", "phone", "telepon", "nomorwa", "hp"],
        "date": ["tanggal", "tanggaltransaksi", "tanggalterakhir", "tanggalterakhircuci", "date", "transactiondate", "tgldibuat", "tanggaldibuat", "tglmasuk"],
        "value": ["total", "totalnilai", "totalnilaitransaksi", "tagihan", "nilai", "nominal", "omzet", "ltv", "harga", "dibayar"],
        "service": ["layanan", "namalayanan", "service", "jenislaundry", "produk", "tipeservice"],
        "outlet": ["outlet", "cabang", "lokasi", "lokasioutlet", "cabangoutlet"],
    }
    resolved = {}
    for key, options in aliases.items():
        resolved[key] = next((normalized[option] for option in options if option in normalized), None)
    if not resolved["name"] or not resolved["phone"] or not resolved["date"]:
        raise HTTPException(
            status_code=422,
            detail="Kolom wajib tidak ditemukan. Pastikan ada Nama Pelanggan, Nomor HP/WhatsApp, dan Tanggal Transaksi.",
        )
    return resolved


def locate_table(raw: pd.DataFrame) -> pd.DataFrame:
    """Find the header row in report-style exports and carry metadata outlet into rows."""
    outlet = None
    for index in range(min(len(raw), 30)):
        cells = [str(cell).strip() for cell in raw.iloc[index].tolist() if not pd.isna(cell)]
        if cells and re.sub(r"[^a-z]", "", cells[0].lower()) in {"namaoutlet", "outlet", "cabang"} and len(cells) > 1:
            outlet = cells[1]
            continue
        frame = raw.iloc[index + 1:].reset_index(drop=True)
        frame.columns = [str(cell).strip() if not pd.isna(cell) else f"kolom_{pos}" for pos, cell in enumerate(raw.iloc[index].tolist())]
        try:
            mapping = normalize_columns(frame)
        except HTTPException:
            continue
        if outlet and not mapping["outlet"]:
            frame["Outlet"] = outlet
        return frame
    normalize_columns(raw)
    return raw


def customer_status(days_inactive: int) -> str:
    if days_inactive > 60:
        return "Kritis"
    if days_inactive >= 30:
        return "Waspada"
    if days_inactive >= 15:
        return "Mulai pasif"
    return "Aktif"


WEEKDAYS_ID = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]


def recommended_promo(service: str, count: int, value: float, days_inactive: int) -> str:
    service_name = service.lower()
    if count >= 12 or value >= 1_000_000:
        return "Promo VIP 20% Cuci Komplit"
    if any(keyword in service_name for keyword in ["bed", "selimut", "gorden", "karpet"]):
        return "Voucher Bed Cover 15%"
    if "express" in service_name:
        return "Gratis Antar-Jemput"
    if days_inactive >= 90:
        return "Voucher Kembali Rp15.000"
    return "Promo Kangen Diskon 10%"


def make_customer(
    customer_id: str,
    name: str,
    phone: str,
    latest: datetime,
    count: int,
    value: float,
    service: str,
    usual_day: str = "Belum cukup data",
    usual_time: str = "Waktu belum tercatat",
    outlet: str = "Tidak tercatat",
) -> dict:
    days = max(0, (datetime.now(timezone.utc).date() - latest.date()).days)
    return {
        "id": customer_id,
        "name": name,
        "phone": phone,
        "last_transaction": latest.date().isoformat(),
        "days_inactive": days,
        "transaction_count": count,
        "lifetime_value": round(value, 2),
        "favorite_service": service or "Laundry reguler",
        "status": customer_status(days),
        "contact_status": "Belum dihubungi",
        "usual_day": usual_day,
        "usual_time": usual_time,
        "promo_suggestion": recommended_promo(service or "Laundry reguler", count, value, days),
        "outlet": outlet or "Tidak tercatat",
        "last_contacted_at": None,
    }


def aggregate_transactions(frame: pd.DataFrame) -> list[dict]:
    mapping = normalize_columns(frame)
    grouped: dict[tuple[str, str], list[dict]] = defaultdict(list)
    for _, row in frame.iterrows():
        name = str(row.get(mapping["name"], "")).strip()
        phone = normalize_phone(row.get(mapping["phone"], ""))
        raw_date = str(row.get(mapping["date"], "")).strip()
        date = pd.to_datetime(raw_date, errors="coerce", dayfirst=not bool(re.match(r"^\d{4}[-/]\d{1,2}[-/]\d{1,2}", raw_date)))
        if not name or not phone or pd.isna(date):
            if name and name.lower() != "nan":
                frame.attrs["invalid_rows"] = frame.attrs.get("invalid_rows", 0) + 1
            continue
        raw_value = row.get(mapping["value"], 0) if mapping["value"] else 0
        value = raw_value if isinstance(raw_value, (int, float)) else pd.to_numeric(str(raw_value).replace("Rp", "").replace(".", "").replace(",", "."), errors="coerce")
        service = str(row.get(mapping["service"], "Laundry reguler")).strip() if mapping["service"] else "Laundry reguler"
        outlet = str(row.get(mapping["outlet"], "Tidak tercatat")).strip() if mapping["outlet"] else "Tidak tercatat"
        timestamp = date.to_pydatetime()
        timestamp = timestamp.replace(tzinfo=timezone.utc) if timestamp.tzinfo is None else timestamp.astimezone(timezone.utc)
        time_label = f"{timestamp.hour:02d}.{timestamp.minute:02d}" if (timestamp.hour or timestamp.minute or timestamp.second) else "Waktu belum tercatat"
        grouped[(name, phone)].append({
            "date": timestamp,
            "value": 0 if pd.isna(value) else float(value),
            "service": service,
            "day": WEEKDAYS_ID[timestamp.weekday()],
            "time": time_label,
            "outlet": outlet,
        })

    customers = []
    for index, ((name, phone), rows) in enumerate(grouped.items(), start=1):
        latest = max(item["date"] for item in rows)
        favorite = Counter(item["service"] for item in rows if item["service"]).most_common(1)
        usual_day = Counter(item["day"] for item in rows).most_common(1)[0][0]
        known_times = [item["time"] for item in rows if item["time"] != "Waktu belum tercatat"]
        usual_time = Counter(known_times).most_common(1)[0][0] if known_times else "Waktu belum tercatat"
        usual_outlet = Counter(item["outlet"] for item in rows if item["outlet"]).most_common(1)
        customers.append(make_customer(
            f"CUST-{index:03d}", name, phone, latest, len(rows), sum(item["value"] for item in rows),
            favorite[0][0] if favorite else "Laundry reguler", usual_day, usual_time, usual_outlet[0][0] if usual_outlet else "Tidak tercatat",
        ))
    if not customers:
        raise HTTPException(status_code=422, detail="Tidak ada transaksi valid yang dapat dibaca dari file ini.")
    return customers


def sample_customers() -> list[dict]:
    today = datetime.now(timezone.utc)
    rows = [
        ("Ibu Ratna Sari", "081288921102", 138, 14, 845000, "Cuci Setrika Reguler", "Sabtu", "09.30", "Pulomas"),
        ("Pak Hendra Wijaya", "085691223450", 122, 9, 620000, "Cuci Kering Lipat Express", "Jumat", "18.00", "Ujungberung"),
        ("dr. Maya Anggraini", "087781290311", 114, 22, 1450000, "Dry Clean & Jas Spesial", "Rabu", "17.30", "Kalimulya"),
        ("Budi Santoso", "081399451209", 100, 18, 910000, "Paket Bulanan Kiloan", "Minggu", "10.00", "Pulomas"),
        ("Ibu Fenny Kusuma", "081804291823", 87, 7, 480000, "Bed Cover & Selimut", "Sabtu", "11.00", "Kalimulya"),
        ("Reza Rahardian", "085718290034", 71, 11, 730000, "Cuci Sepatu & Setrika Uap", "Kamis", "19.00", "Ujungberung"),
        ("Ibu Linda Maryani", "081219842231", 57, 15, 1120000, "Cuci Komplit", "Minggu", "09.00", "Pulomas"),
        ("Agus Prayitno", "081599823412", 47, 6, 340000, "Cuci Lipat Hemat", "Selasa", "18.30", "Ujungberung"),
        ("Siti Nurhaliza", "087812904832", 39, 13, 890000, "Cuci Boneka & Gorden", "Sabtu", "13.00", "Kalimulya"),
        ("Kevin Pratama", "081387654321", 33, 8, 520000, "Cuci Kiloan Express", "Jumat", "17.00", "Pulomas"),
        ("Nadia Putri", "081311222333", 10, 4, 215000, "Cuci Setrika Reguler", "Minggu", "10.30", "Ujungberung"),
    ]
    return [make_customer(f"CUST-{index:03d}", name, normalize_phone(phone), today - timedelta(days=days), count, value, service, usual_day, usual_time, outlet) for index, (name, phone, days, count, value, service, usual_day, usual_time, outlet) in enumerate(rows, start=1)]


async def save_customers(customers: list[dict], source_name: str, upload_count: int = 0, upload_history: list[dict] | None = None) -> None:
    await db.customer_sets.replace_one({"owner": admin_email}, {
        "owner": admin_email,
        "customers": customers,
        "source_name": source_name,
        "upload_count": upload_count,
        "upload_history": (upload_history or [])[:12],
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }, upsert=True)


async def get_dataset() -> dict:
    document = await db.customer_sets.find_one({"owner": admin_email}, {"_id": 0})
    if document:
        return document
    return {"customers": [], "source_name": "Belum ada data transaksi", "upload_count": 0, "updated_at": datetime.now(timezone.utc).isoformat()}


def enrich_contact_window(customer: dict) -> dict:
    result = customer.copy()
    contacted_at = result.get("last_contacted_at")
    if not contacted_at:
        result.update({"can_draft_whatsapp": True, "days_until_next_draft": 0})
        return result
    try:
        last_contact = datetime.fromisoformat(contacted_at)
        last_contact = last_contact.replace(tzinfo=timezone.utc) if last_contact.tzinfo is None else last_contact.astimezone(timezone.utc)
        remaining = (last_contact + timedelta(days=7)) - datetime.now(timezone.utc)
        if remaining.total_seconds() > 0:
            result.update({"can_draft_whatsapp": False, "days_until_next_draft": max(1, math.ceil(remaining.total_seconds() / 86_400))})
            return result
    except (TypeError, ValueError):
        pass
    result.update({"can_draft_whatsapp": True, "days_until_next_draft": 0})
    return result


def dashboard_response(dataset: dict, threshold: int) -> DashboardData:
    customers = [Customer(**enrich_contact_window(row)) for row in dataset.get("customers", [])]
    dormant = [item for item in customers if item.days_inactive >= threshold]
    sorted_customers = sorted(dormant, key=lambda item: (-item.days_inactive, -item.lifetime_value))[:10]
    return DashboardData(
        customers=sorted_customers,
        total_customers=len(customers),
        active_customers=len([item for item in customers if item.days_inactive < 15]),
        dormant_customers=len(dormant),
        at_risk_value=sum(item.lifetime_value for item in dormant),
        source_name=dataset.get("source_name", "Data transaksi"),
        updated_at=dataset.get("updated_at", datetime.now(timezone.utc).isoformat()),
        upload_history=dataset.get("upload_history", []),
    )


@api_router.get("/")
async def root():
    return {"message": "Jadiwangi dashboard aktif"}


@api_router.post("/auth/login", response_model=TokenResponse)
async def login(input_data: LoginInput):
    account = await manager_account()
    accepted_emails = {account["email"], legacy_admin_email.lower()}
    if input_data.email.lower() not in accepted_emails or not password_matches(input_data.password, account["password_hash"]):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Email atau kata sandi tidak sesuai.")
    return TokenResponse(access_token=create_token(account["email"]), manager_name=account["manager_name"])


@api_router.get("/account", response_model=AccountResponse)
async def get_account(_: str = Depends(manager_required)):
    account = await manager_account()
    return AccountResponse(email=account["email"], manager_name=account["manager_name"])


@api_router.patch("/account/email", response_model=AccountResponse)
async def update_account_email(payload: EmailUpdate, _: str = Depends(manager_required)):
    account = await manager_account()
    new_email = payload.email.lower()
    await db.manager_accounts.update_one({"account_id": "primary"}, {"$set": {"email": new_email, "updated_at": datetime.now(timezone.utc).isoformat()}})
    return AccountResponse(email=new_email, manager_name=account["manager_name"])


@api_router.patch("/account/password")
async def update_account_password(payload: PasswordUpdate, _: str = Depends(manager_required)):
    await db.manager_accounts.update_one({"account_id": "primary"}, {"$set": {"password_hash": password_hash(payload.new_password), "updated_at": datetime.now(timezone.utc).isoformat()}})
    return {"message": "Kata sandi berhasil diubah."}


@api_router.post("/auth/request-password-reset")
async def request_password_reset(payload: ResetRequest):
    account = await manager_account()
    response = {"message": "Jika email terdaftar, tautan atur ulang telah dikirim."}
    if payload.email.lower() != account["email"]:
        return response
    recent = await db.password_resets.find_one({"account_id": "primary", "created_at": {"$gte": (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat()}}, {"_id": 0})
    if recent:
        return response
    raw_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    await db.password_resets.insert_one({"account_id": "primary", "token_hash": token_hash, "expires_at": (datetime.now(timezone.utc) + timedelta(minutes=30)).isoformat(), "created_at": datetime.now(timezone.utc).isoformat(), "used_at": None})
    reset_url = f"{app_frontend_url}/reset-password?token={quote(raw_token)}"
    html = f'<table role="presentation" width="100%"><tr><td style="padding:24px;font-family:Arial,sans-serif;color:#16223c"><h2>Atur ulang kata sandi Backroom</h2><p>Kami menerima permintaan untuk mengatur ulang kata sandi Backroom Anda.</p><p><a href="{reset_url}" style="display:inline-block;padding:12px 18px;background:#1e3a8a;color:#ffffff;text-decoration:none">Atur ulang kata sandi</a></p><p>Tautan ini berlaku selama 30 menit dan hanya dapat digunakan satu kali.</p><p style="font-size:12px;color:#64748b">Dikirim oleh {escape(email_from_name)}. Kami tidak pernah meminta kata sandi melalui email.</p></td></tr></table>'
    await send_email(recipient=account["email"], subject="Atur ulang kata sandi Backroom Jadiwangi", html=html)
    return response


@api_router.post("/auth/reset-password")
async def reset_password(payload: ResetPassword):
    token_hash = hashlib.sha256(payload.token.encode("utf-8")).hexdigest()
    reset = await db.password_resets.find_one({"account_id": "primary", "token_hash": token_hash, "used_at": None}, {"_id": 0})
    if not reset or datetime.fromisoformat(reset["expires_at"]) <= datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Tautan reset tidak valid atau sudah kedaluwarsa.")
    await db.manager_accounts.update_one({"account_id": "primary"}, {"$set": {"password_hash": password_hash(payload.new_password), "updated_at": datetime.now(timezone.utc).isoformat()}})
    await db.password_resets.update_one({"token_hash": token_hash}, {"$set": {"used_at": datetime.now(timezone.utc).isoformat()}})
    return {"message": "Kata sandi berhasil diperbarui. Silakan masuk kembali."}


@api_router.post("/integrations/jadiwangi-app/key", response_model=WebhookKeyResponse)
async def create_jadiwangi_app_key(_: str = Depends(manager_required)):
    raw_key = f"jw_{secrets.token_urlsafe(32)}"
    await db.integration_settings.update_one(
        {"integration": "jadiwangi_app"},
        {"$set": {"key_hash": hashlib.sha256(raw_key.encode("utf-8")).hexdigest(), "integration": "jadiwangi_app", "rotated_at": datetime.now(timezone.utc).isoformat()}},
        upsert=True,
    )
    return WebhookKeyResponse(webhook_key=raw_key)


@api_router.post("/integrations/jadiwangi-app/transactions", status_code=202)
async def receive_jadiwangi_transaction(payload: AppTransaction, x_jadiwangi_key: Annotated[str, Header()]):
    config = await webhook_config()
    provided_hash = hashlib.sha256(x_jadiwangi_key.encode("utf-8")).hexdigest()
    if not config or not hmac.compare_digest(provided_hash, config.get("key_hash", "")):
        raise HTTPException(status_code=401, detail="Kunci integrasi tidak valid.")
    existing = await db.app_transactions.find_one({"$or": [{"event_id": payload.event_id}, {"transaction_id": payload.transaction_id}]}, {"_id": 0})
    if existing:
        return {"status": "duplicate", "transaction_id": payload.transaction_id}
    transaction_at = payload.transaction_at
    record = payload.model_dump()
    record.update({"customer_key": normalize_phone(payload.phone), "transaction_at": transaction_at.astimezone(timezone.utc), "received_at": datetime.now(timezone.utc)})
    try:
        await db.app_transactions.insert_one(record)
    except DuplicateKeyError:
        return {"status": "duplicate", "transaction_id": payload.transaction_id}
    return {"status": "accepted", "transaction_id": payload.transaction_id}


@api_router.get("/growth")
async def get_growth(_: str = Depends(manager_required)):
    raw_rows = await db.app_transactions.find({}, {"_id": 0}).to_list(None)
    rows = []
    for row in raw_rows:
        moment = row.get("transaction_at")
        if isinstance(moment, str):
            moment = datetime.fromisoformat(moment)
        moment = moment.replace(tzinfo=timezone.utc) if moment.tzinfo is None else moment
        rows.append({"transaction_at": moment.astimezone(ZoneInfo("Asia/Jakarta")), "customer_key": row["customer_key"], "total": float(row["total"])})
    first_seen = {}
    for row in rows:
        key = row["customer_key"]
        first_seen[key] = min(first_seen.get(key, row["transaction_at"]), row["transaction_at"])
    result = {}
    for name, (start, end, previous_start, previous_end) in growth_periods(datetime.now(timezone.utc)).items():
        current, previous = period_metrics(rows, first_seen, start, end), period_metrics(rows, first_seen, previous_start, previous_end)
        result[name] = {"current": current, "growth_pct": {key: None if previous[key] == 0 else round((current[key] - previous[key]) / previous[key] * 100, 1) for key in current}}
    result["churn_history"] = churn_history(rows, datetime.now(timezone.utc))
    return result


@api_router.get("/dashboard", response_model=DashboardData)
async def get_dashboard(threshold: int = 30, _: str = Depends(manager_required)):
    if threshold < 1 or threshold > 730:
        raise HTTPException(status_code=422, detail="Ambang hari harus antara 1 hingga 730.")
    return dashboard_response(await get_dataset(), threshold)


@api_router.post("/dashboard/sample", response_model=DashboardData)
async def load_sample(_: str = Depends(manager_required)):
    customers = sample_customers()
    await save_customers(customers, "Data contoh Jadiwangi", 0)
    return dashboard_response(await get_dataset(), 30)


@api_router.post("/dashboard/upload", response_model=DashboardData)
async def upload_transactions(file: UploadFile = File(...), _: str = Depends(manager_required)):
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in {".csv", ".xlsx", ".xls"}:
        raise HTTPException(status_code=422, detail="Format file belum didukung. Gunakan CSV, XLS, atau XLSX.")
    content = await file.read()
    try:
        raw = pd.read_csv(io.BytesIO(content), header=None, dtype=object) if suffix == ".csv" else pd.read_excel(io.BytesIO(content), header=None)
    except Exception as exc:
        raise HTTPException(status_code=422, detail="File tidak dapat dibaca. Periksa format dan isi file.") from exc
    frame = locate_table(raw)
    incoming_customers = aggregate_transactions(frame)
    dataset = await get_dataset()
    stored_customers = [] if dataset.get("source_name") == "Data contoh Jadiwangi" else dataset.get("customers", [])
    existing_by_phone = {customer.get("phone"): customer for customer in stored_customers if customer.get("phone")}
    merged_customers = stored_customers.copy()
    counts = {"new_customers": 0, "updated_customers": 0, "skipped_customers": 0}
    for incoming in incoming_customers:
        existing = existing_by_phone.get(incoming["phone"])
        if existing:
            if incoming["last_transaction"] >= existing.get("last_transaction", ""):
                incoming["id"] = existing["id"]
                incoming["contact_status"] = existing.get("contact_status", "Belum dihubungi")
                incoming["last_contacted_at"] = existing.get("last_contacted_at")
                merged_customers[merged_customers.index(existing)] = incoming
                counts["updated_customers"] += 1
            else:
                counts["skipped_customers"] += 1
        else:
            incoming["id"] = f"CUST-{uuid.uuid4().hex[:8].upper()}"
            merged_customers.append(incoming)
            existing_by_phone[incoming["phone"]] = incoming
            counts["new_customers"] += 1
    summary = {
        "file_name": file.filename or "File transaksi",
        "uploaded_at": datetime.now(timezone.utc).isoformat(),
        **counts,
        "invalid_rows": int(frame.attrs.get("invalid_rows", 0)),
    }
    history = [summary] + ([] if dataset.get("source_name") == "Data contoh Jadiwangi" else dataset.get("upload_history", []))
    new_upload_count = int(dataset.get("upload_count", 0)) + 1
    await save_customers(merged_customers, f"Database gabungan • {new_upload_count} file", new_upload_count, history)
    return dashboard_response(await get_dataset(), 30)


@api_router.patch("/customers/{customer_id}/contact", response_model=Customer)
async def mark_contacted(customer_id: str, payload: ContactUpdate, _: str = Depends(manager_required)):
    dataset = await get_dataset()
    updated = None
    for customer in dataset["customers"]:
        if customer["id"] == customer_id:
            customer["contact_status"] = payload.contact_status
            customer["last_contacted_at"] = datetime.now(timezone.utc).isoformat()
            updated = enrich_contact_window(customer)
            break
    if not updated:
        raise HTTPException(status_code=404, detail="Pelanggan tidak ditemukan.")
    await save_customers(dataset["customers"], dataset.get("source_name", "Data transaksi"), int(dataset.get("upload_count", 0)), dataset.get("upload_history", []))
    return Customer(**updated)


app.include_router(api_router)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()


@app.on_event("startup")
async def create_transaction_indexes():
    await db.app_transactions.create_index("event_id", unique=True)
    await db.app_transactions.create_index("transaction_id", unique=True)
    await db.app_transactions.create_index([("customer_key", 1), ("transaction_at", 1)])