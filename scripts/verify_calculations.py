import os
import pandas as pd
from postgrest import SyncPostgrestClient
from dotenv import load_dotenv

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

if not SUPABASE_URL or not SUPABASE_KEY:
    print("Error: Missing env vars")
    exit(1)

REST_URL = f"{SUPABASE_URL}/rest/v1"
client = SyncPostgrestClient(REST_URL, headers={"apikey": SUPABASE_KEY, "Authorization": f"Bearer {SUPABASE_KEY}"})

def verify_calculations():
    print("Fetching all flats...")
    resp = client.from_("flats").select("*").execute()
    flats = resp.data or []
    print(f"Checking {len(flats)} flats...")

    errors = []
    correct_count = 0

    for flat in flats:
        f_no = flat.get("flat_number", "Unknown")
        opening = float(flat.get("legacy_opening_balance") or 0)
        due = float(flat.get("maintenance_due") or 0)
        paid = float(flat.get("amount_paid") or 0)
        stored_payable = float(flat.get("total_payable") or 0)

        # Expected formula: Payable = Opening + Due - Paid
        expected_payable = opening + due - paid

        # Allow small float diff
        if abs(stored_payable - expected_payable) > 1.0:
            errors.append({
                "flat": f_no,
                "expected": expected_payable,
                "stored": stored_payable,
                "diff": stored_payable - expected_payable,
                "details": f"Op:{opening} + Due:{due} - Pd:{paid}"
            })
        else:
            correct_count += 1

    print("-" * 40)
    print(f"Verification Complete.")
    print(f"Correct: {correct_count}")
    print(f"Errors: {len(errors)}")
    
    if errors:
        print("\nDiscrepancies found:")
        for e in errors:
            print(f"Flat {e['flat']}: Stored {e['stored']} != Calc {e['expected']} (Diff: {e['diff']})")
            print(f"  -> {e['details']}")
    else:
        print("\nAll calculations match perfectly! ✅")

if __name__ == "__main__":
    verify_calculations()
