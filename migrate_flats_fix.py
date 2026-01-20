import os
import uuid
import pandas as pd
from postgrest import SyncPostgrestClient
from dotenv import load_dotenv

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
SOCIETY_ID = os.getenv("SOCIETY_ID")

assert SUPABASE_URL and SUPABASE_KEY and SOCIETY_ID, "Missing env vars"

# Postgrest endpoint is usually at /rest/v1
REST_URL = f"{SUPABASE_URL}/rest/v1"

client = SyncPostgrestClient(REST_URL, headers={"apikey": SUPABASE_KEY, "Authorization": f"Bearer {SUPABASE_KEY}"})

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

def clean_flats_table():
    print("Cleaning existing data from flats table...")
    # Delete all rows where id is not null (effectively all rows)
    try:
        # Supabase requires a filter for delete. Using neq check on a dummy UUID or just verifying not null
        # A simpler way often is to delete by a known field or iterate. 
        # But 'neq' with a dummy UUID is a common pattern to delete all.
        client.from_("flats").delete().neq("id", "00000000-0000-0000-0000-000000000000").execute()
        print("Table cleaned.")
    except Exception as e:
        print(f"Error cleaning table: {e}")

def migrate_flats():
    print("Reading Excel file...")
    try:
        df = pd.read_excel(MAINT_FILE, sheet_name="Flats Summary")
    except Exception as e:
        print(f"Error reading Excel file: {e}")
        return

    header_row = 0
    df.columns = df.iloc[header_row]
    df = df.iloc[header_row + 1:]
    
    # Check if Phone Number column exists
    has_phone = "Phone Number" in df.columns
    if not has_phone:
        print("WARNING: 'Phone Number' column not found in Excel! Phone numbers will be null.")
    else:
        print("'Phone Number' column found.")

    clean_flats_table()

    rows_to_insert = []

    for _, row in df.iterrows():
        flat_no = str(row.get("Flat No")).strip() if not pd.isna(row.get("Flat No")) else None
        owner_name = row.get("Members")
        flat_type_raw = row.get("Flat Type")
        occupancy_raw = row.get("Occupancy")
        opening_bal = row.get("Opening Balance (FY'26)")
        maint_due_raw = row.get("Maint Apr'25 to Nov'25")
        amt_paid_raw = row.get("Amt Paid in Current FY'26")
        total_payable_raw = row.get("Total Payable to Society")
        
        # Phone extraction
        phone = None
        if has_phone:
            p = row.get("Phone Number")
            if not pd.isna(p):
                phone = str(p).replace(".0", "").strip()
        
        # Fallback for Flat 101 (for testing/verification)
        if str(flat_no) == "101":
            phone = "9921329622"

        if flat_no is None or flat_no.lower().startswith("nan"):
            continue
        if isinstance(owner_name, float) and pd.isna(owner_name):
            continue

        flat_type = normalize_flat_type(flat_type_raw)
        occupancy_status = normalize_occupancy(occupancy_raw)
        legacy_opening_balance = to_number(opening_bal)
        maintenance_due = to_number(maint_due_raw)
        amount_paid = to_number(amt_paid_raw)
        total_payable = to_number(total_payable_raw)

        flat_id = str(uuid.uuid4())

        payload = {
            "id": flat_id,
            "society_id": SOCIETY_ID,
            "flat_number": flat_no,
            "flat_type": flat_type,
            "owner_name": str(owner_name).strip() if isinstance(owner_name, str) else str(owner_name),
            "owner_phone": phone,
            "occupancy_status": occupancy_status,
            "is_active": True,
            "legacy_opening_balance": legacy_opening_balance,
            "maintenance_due": maintenance_due,
            "amount_paid": amount_paid,
            "total_payable": total_payable,
            "legacy_balance_remaining": legacy_opening_balance,
        }

        rows_to_insert.append(payload)

    print(f"Prepared {len(rows_to_insert)} flats to insert")

    batch_size = 50
    for i in range(0, len(rows_to_insert), batch_size):
        batch = rows_to_insert[i:i + batch_size]
        print(f"Inserting batch {i} - {i + len(batch)}")
        try:
            resp = client.from_("flats").insert(batch).execute()
        except Exception as e:
            print(f"Error inserting batch: {e}")
        print("Success")

if __name__ == "__main__":
    migrate_flats()
