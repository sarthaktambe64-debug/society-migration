import os
from datetime import date
from supabase import create_client, Client
from dotenv import load_dotenv

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
SOCIETY_ID = os.getenv("SOCIETY_ID")

assert SUPABASE_URL and SUPABASE_KEY and SOCIETY_ID, "Missing env vars"

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

# CONFIG: set your first billing month and due date here
BILLING_MONTH = date(2025, 1, 12)   # Dec 2025
DUE_DATE = date(2025, 1, 12)       # adjust if needed

def get_society_rates():
    # Fetch your society row to get 1BHK/2BHK rates
    resp = (
        supabase.table("societies")
        .select("*")
        .eq("id", SOCIETY_ID)
        .single()
        .execute()
    )
    data = resp.data or []
    assert data, "Society not found"
    return data["monthly_rate_1bhk"], data["monthly_rate_2bhk"]

def compute_monthly_amount(flat_type: str, rate_1bhk: float, rate_2bhk: float, occupancy_status: str = "Owner") -> float:
    base_amount = 0.0
    if not flat_type:
        base_amount = 0.0
    else:
        s = flat_type.upper()
        if "1BHK" in s or "1 BHK" in s:
            base_amount = float(rate_1bhk or 0)
        elif "2BHK" in s or "2 BHK" in s:
            base_amount = float(rate_2bhk or 0)
        # You can adjust logic for Shops here (e.g., fixed rate or 0)
        elif "SHOP" in s:
            # For now, treat as 0 or define a custom shop rate later
            base_amount = 0.0
    
    # Apply Tenant Surcharge (10% extra)
    # The requirement: "If Occupancy = Tenants, base_amount = base_amount * 10%" 
    # Interpreted as Adding 10% Non-Occupancy Charge (Total = 110%)
    if occupancy_status == "Tenant":
        base_amount = base_amount * 1.10
        
    return base_amount

def create_billing_cycle():
    # Check if cycle already exists
    resp = (
        supabase.table("billing_cycles")
        .select("*")
        .eq("society_id", SOCIETY_ID)
        .eq("billing_month", BILLING_MONTH.isoformat())
        .execute()
    )
    existing = resp.data or []
    if existing:
        print("Billing cycle for", BILLING_MONTH, "already exists. Reusing.")
        return existing[0]["id"]

    # Create new cycle
    insert_resp = (
        supabase.table("billing_cycles")
        .insert({
            "society_id": SOCIETY_ID,
            "billing_month": BILLING_MONTH.isoformat(),
            "due_date": DUE_DATE.isoformat(),
            "status": "Active",
            "notes": "First cycle migrated from Excel"
        })
        .execute()
    )
    data = insert_resp.data or []
    assert data, "Failed to create billing cycle"
    cycle_id = data[0]["id"]
    print("Created billing cycle with id:", cycle_id)
    return cycle_id

def generate_invoices_for_cycle(cycle_id: str):
    # Get rates
    rate_1bhk, rate_2bhk = get_society_rates()
    print("Using rates:", rate_1bhk, rate_2bhk)

    # Fetch all active flats in this society
    flats_resp = (
        supabase.table("flats")
        .select("*")
        .eq("society_id", SOCIETY_ID)
        .eq("is_active", True)
        .execute()
    )
    flats = flats_resp.data or []
    print(f"Found {len(flats)} active flats")

    # Check existing invoices to avoid duplicates
    inv_resp = (
        supabase.table("invoices")
        .select("flat_id")
        .eq("billing_cycle_id", cycle_id)
        .execute()
    )
    existing_invoices = {row["flat_id"] for row in (inv_resp.data or [])}
    print(f"Existing invoices in this cycle: {len(existing_invoices)}")

    rows_to_insert = []
    for flat in flats:
        flat_id = flat["id"]
        if flat_id in existing_invoices:
            continue  # already has invoice

        flat_type = flat.get("flat_type") or ""
        occupancy_status = flat.get("occupancy_status") or "Owner"
        legacy_balance_remaining = float(flat.get("legacy_balance_remaining") or 0.0)

        amount_due = compute_monthly_amount(flat_type, rate_1bhk, rate_2bhk, occupancy_status)

        payload = {
            "billing_cycle_id": cycle_id,
            "flat_id": flat_id,
            "amount_due": amount_due,
            "status": "Pending",
            "opening_balance": legacy_balance_remaining,
            # closing_balance will be calculated later when payments are applied
        }
        rows_to_insert.append(payload)

    print(f"Prepared {len(rows_to_insert)} invoices to insert for cycle {cycle_id}")

    if not rows_to_insert:
        print("No new invoices to insert.")
        return

    batch_size = 50
    for i in range(0, len(rows_to_insert), batch_size):
        batch = rows_to_insert[i:i + batch_size]
        print(f"Inserting invoice batch {i} - {i + len(batch)}")
        resp = supabase.table("invoices").insert(batch).execute()
        print(resp)

def main():
    cycle_id = create_billing_cycle()
    generate_invoices_for_cycle(cycle_id)

if __name__ == "__main__":
    main()
