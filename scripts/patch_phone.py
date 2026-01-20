import os
from postgrest import SyncPostgrestClient
from dotenv import load_dotenv

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

assert SUPABASE_URL and SUPABASE_KEY, "Missing env vars"

REST_URL = f"{SUPABASE_URL}/rest/v1"
client = SyncPostgrestClient(REST_URL, headers={"apikey": SUPABASE_KEY, "Authorization": f"Bearer {SUPABASE_KEY}"})

def update_flat_phone():
    # Update Flat 101 with the phone number user tried
    flat_no = "101"
    phone = "9921329622"
    
    print(f"Updating Flat {flat_no} with phone {phone}...")
    
    # First find the flat
    resp = client.from_("flats").select("*").eq("flat_number", flat_no).execute()
    data = resp.data
    
    if not data:
        print("Flat 101 not found!")
        return

    flat_id = data[0]['id']
    print(f"Found flat id: {flat_id}")
    
    # Update
    update_resp = client.from_("flats").update({"owner_phone": phone}).eq("id", flat_id).execute()
    print("Update result:", update_resp.data)

if __name__ == "__main__":
    update_flat_phone()
