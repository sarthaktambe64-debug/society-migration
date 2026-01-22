import os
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

def check_billing():
    resp = client.from_("billing_cycles").select("id, billing_month").limit(1).execute()
    if resp.data:
        print(f"Billing cycle exists: {resp.data[0]}")
    else:
        print("No billing cycles found!")

if __name__ == "__main__":
    check_billing()
