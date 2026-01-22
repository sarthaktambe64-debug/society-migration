import os
import datetime
from dateutil.relativedelta import relativedelta
from postgrest import SyncPostgrestClient
from dotenv import load_dotenv

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
SOCIETY_ID = os.getenv("SOCIETY_ID")

if not SUPABASE_URL or not SUPABASE_KEY:
    print("Error: Missing env vars")
    exit(1)

REST_URL = f"{SUPABASE_URL}/rest/v1"
client = SyncPostgrestClient(REST_URL, headers={"apikey": SUPABASE_KEY, "Authorization": f"Bearer {SUPABASE_KEY}"})

def get_society_rates():
    resp = client.from_("societies").select("*").eq("id", SOCIETY_ID).single().execute()
    data = resp.data
    return data["monthly_rate_1bhk"], data["monthly_rate_2bhk"]

def compute_monthly_amount(flat_type, rate_1bhk, rate_2bhk, occupancy_status):
    base_amount = 0.0
    if not flat_type:
        return 0.0
    s = str(flat_type).strip().upper()
    if "1BHK" in s or "1 BHK" in s:
        base_amount = float(rate_1bhk or 0)
    elif "2BHK" in s or "2 BHK" in s:
        base_amount = float(rate_2bhk or 0)
    
    # Tenant Surcharge: 10%
    if str(occupancy_status).strip().capitalize().startswith("Tenant"):
        base_amount = base_amount * 1.10
        
    return base_amount

def get_previous_cycle(current_month_date):
    # Find the most recent cycle before this one
    # This matches string comparison if ISO format is standard
    cutoff = current_month_date.isoformat()
    resp = (client.from_("billing_cycles")
            .select("*")
            .eq("society_id", SOCIETY_ID)
            .lt("billing_month", cutoff)
            .order("billing_month", desc=True)
            .limit(1)
            .execute())
    data = resp.data
    if data:
        return data[0]
    return None

def get_invoice_map(cycle_id):
    # Retrieve all invoices + payments for that cycle to calculate closing balance
    # Supabase join: invoices(..., payments(...))
    # Using python to aggregate for simplicity with simple postgrest client
    
    # 1. Get Invoices
    inv_resp = client.from_("invoices").select("*").eq("billing_cycle_id", cycle_id).execute()
    invoices = inv_resp.data or []
    
    # 2. Get Payments for these invoices
    inv_ids = [inv["id"] for inv in invoices]
    if not inv_ids:
        return {}

    # Batch fetch payments? Postgrest-py 'in' filter
    # For large datasets, batching is needed. For 27 flats, one query is fine.
    pay_resp = client.from_("payments").select("invoice_id, amount_paid").in_("invoice_id", inv_ids).execute()
    payments = pay_resp.data or []
    
    pay_map = {} # invoice_id -> total_paid
    for p in payments:
        iid = p["invoice_id"]
        pay_map[iid] = pay_map.get(iid, 0.0) + float(p["amount_paid"] or 0)
        
    result_map = {} # flat_id -> closing_balance
    for inv in invoices:
        fid = inv["flat_id"]
        opening = float(inv.get("opening_balance") or 0)
        due = float(inv.get("amount_due") or 0)
        paid = pay_map.get(inv["id"], 0.0)
        
        closing = opening + due - paid
        result_map[fid] = closing
        
    return result_map

def generate_next_month():
    # 1. Determine Next Month
    # For demo, let's assume we are generating for Feb 2026.
    # In production, this would be input or calculated from today.
    NEXT_BILLING_DATE = datetime.date(2026, 2, 1) # First of Feb
    DUE_DATE = datetime.date(2026, 2, 15)
    
    print(f"Generating billing cycle for: {NEXT_BILLING_DATE}")
    
    # 2. Get Rates
    rate_1bhk, rate_2bhk = get_society_rates()
    
    # 3. Create Cycle
    existing = client.from_("billing_cycles").select("*").eq("society_id", SOCIETY_ID).eq("billing_month", NEXT_BILLING_DATE.isoformat()).execute()
    if existing.data:
        print("Cycle already exists.")
        cycle_id = existing.data[0]["id"]
    else:
        new_cycle = client.from_("billing_cycles").insert({
            "society_id": SOCIETY_ID,
            "billing_month": NEXT_BILLING_DATE.isoformat(),
            "due_date": DUE_DATE.isoformat(),
            "status": "Active"
        }).execute()
        cycle_id = new_cycle.data[0]["id"]
        print("Created new cycle:", cycle_id)
        
    # 4. Get Previous Balance (Rollover)
    prev_cycle = get_previous_cycle(NEXT_BILLING_DATE)
    closing_balances = {}
    if prev_cycle:
        print(f"Found previous cycle: {prev_cycle['billing_month']}")
        closing_balances = get_invoice_map(prev_cycle["id"])
    else:
        print("No previous cycle found. Fetching legacy_balance_remaining from flats table directly if first run?")
        # Fallback: if no previous cycle, maybe use flat's legacy_opening? 
        # But wait, migrating script put legacy into invoice opening.
        # If we have NO invoices yet, we assume 0 or check flats.
        pass

    # 5. Generate Invoices
    flats = client.from_("flats").select("*").eq("society_id", SOCIETY_ID).eq("is_active", True).execute().data
    
    rows_to_insert = []
    
    # Check dupes
    current_invs = client.from_("invoices").select("flat_id").eq("billing_cycle_id", cycle_id).execute().data
    existing_flat_ids = {i["flat_id"] for i in current_invs}
    
    for flat in flats:
        if flat["id"] in existing_flat_ids:
            continue
            
        # Opening Balance Logic:
        # If we found a previous closing balance, use it.
        # If NOT, and this is the absolute first numeric calculation?
        # Assuming this script runs AFTER the first migration cycle (Jan 2026),
        # so previous cycle should exist.
        # If a flat was missing in prev cycle, default to 0.
        
        opening_bal = closing_balances.get(flat["id"], 0.0)
        
        # Calculate new due
        due = compute_monthly_amount(
            flat.get("flat_type"), 
            rate_1bhk, 
            rate_2bhk, 
            flat.get("occupancy_status")
        )
        
        rows_to_insert.append({
            "billing_cycle_id": cycle_id,
            "flat_id": flat["id"],
            "amount_due": due,
            "status": "Pending",
            "opening_balance": opening_bal
        })
        
    if rows_to_insert:
        print(f"Inserting {len(rows_to_insert)} invoices...")
        client.from_("invoices").insert(rows_to_insert).execute()
        print("Done.")
    else:
        print("No new invoices needed.")

if __name__ == "__main__":
    generate_next_month()
