import os
import uuid
import pandas as pd
from supabase import create_client, Client
from dotenv import load_dotenv

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
SOCIETY_ID = os.getenv("SOCIETY_ID")

assert SUPABASE_URL and SUPABASE_KEY and SOCIETY_ID, "Missing env vars"

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

MAINT_FILE = "FY-26-Maintenace.xlsx"

def normalize_flat_type(flat_type_raw: str) -> str:
    if not isinstance(flat_type_raw, str):
        return "Unknown"
    s = flat_type_raw.strip().upper()
    if "1" in s:
        return "1BHK"
    if "2" in s:
        return "2BHK"
    if "SHOP" in s:
        return "Shop"
    return s

def normalize_occupancy(occ_raw: str) -> str:
    if not isinstance(occ_raw, str):
        return "Owner"
    s = occ_raw.strip().capitalize()
    if s.startswith("Ten"):
        return "Tenant"
    if s.startswith("Own"):
        return "Owner"
    return "Owner"

def to_number(x):
    try:
        if pd.isna(x):
            return 0.0
        return float(x)
    except Exception:
        return 0.0

def migrate_flats():
    df = pd.read_excel(MAINT_FILE, sheet_name="Flats Summary")

    header_row = 0
    df.columns = df.iloc[header_row]
    df = df.iloc[header_row + 1:]

    rows_to_insert = []

    for _, row in df.iterrows():
        flat_no = str(row.get("Flat No")).strip() if not pd.isna(row.get("Flat No")) else None
        owner_name = row.get("Members")
        flat_type_raw = row.get("Flat Type")
        occupancy_raw = row.get("Occupancy")
        opening_bal = row.get("Opening Balance as of (01-Apr-24)")

        if flat_no is None or flat_no.lower().startswith("nan"):
            continue
        if isinstance(owner_name, float) and pd.isna(owner_name):
            continue

        flat_type = normalize_flat_type(flat_type_raw)
        occupancy_status = normalize_occupancy(occupancy_raw)
        legacy_opening_balance = to_number(opening_bal)

        flat_id = str(uuid.uuid4())

        payload = {
            "id": flat_id,
            "society_id": SOCIETY_ID,
            "flat_number": flat_no,
            "flat_type": flat_type,
            "owner_name": str(owner_name).strip() if isinstance(owner_name, str) else str(owner_name),
            "occupancy_status": occupancy_status,
            "is_active": True,
            "legacy_opening_balance": legacy_opening_balance,
            "legacy_balance_remaining": legacy_opening_balance,
        }

        rows_to_insert.append(payload)

    print(f"Prepared {len(rows_to_insert)} flats to insert")

    batch_size = 50
    for i in range(0, len(rows_to_insert), batch_size):
        batch = rows_to_insert[i:i + batch_size]
        print(f"Inserting batch {i} - {i + len(batch)}")
        resp = supabase.table("flats").insert(batch).execute()
        print(resp)

if __name__ == "__main__":
    migrate_flats()
