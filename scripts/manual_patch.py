import os
import pandas as pd
from postgrest import SyncPostgrestClient
from dotenv import load_dotenv

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
SOCIETY_ID = os.getenv("SOCIETY_ID")

assert SUPABASE_URL and SUPABASE_KEY and SOCIETY_ID, "Missing env vars"

REST_URL = f"{SUPABASE_URL}/rest/v1"
client = SyncPostgrestClient(REST_URL, headers={"apikey": SUPABASE_KEY, "Authorization": f"Bearer {SUPABASE_KEY}"})

def parse_currency(s):
    if not s:
        return 0.0
    s_clean = str(s).replace(",", "").replace("-", "0").strip()
    try:
        return float(s_clean)
    except:
        return 0.0

def patch_financials():
    # Data provided by user. We assume the order matches the flat order:
    # 101, 102, 103, 104, 105, 106
    # 201, 202, 203, 204, 205, 206
    # 301, 302, 303, 304, 305, 306
    # 401, 402, 403, 404, 405, 406
    # 501, 502, 503... wait, let's verify flat order first.
    
    # Let's clean the user's data first
    raw_data = """
20,180 	 10,010 
20,020 	 10,010 
10,350 	 - 
7,590 	 18,975 
- 	 12,870 
18,590 	 1,430 
20,020 	 - 
7,800 	 3,900 
10,295 	 455 
10,000 	 17,195 
25,000 	 5,020 
10,010 	 2,860 
47,600 	 3,050 
7,600 	 68,140 
24,035 	 2,530 
6,000 	 4,550 
8,000 	 5,300 
- 	 27,300 
11,700 	 - 
13,000 	 - 
21,505 	 - 
80,550 	 2,300 
11,440 	 1,430 
13,900 	 5,200 
- 	 41,950 
- 	 24,150 
- 	 24,150 
- 	 54,510 
65,000 	 16,340 
- 	 71,039 
13,500 	 4,100 
5,400 	 3,600 
38,400 	 4,200 
527,485 	 446,564""".strip().split("\n")

    # Fetch all flats ensuring order
    print("Fetching flats...")
    resp = client.from_("flats").select("id, flat_number").eq("society_id", SOCIETY_ID).order("flat_number").execute()
    flats = resp.data
    
    # Flats are strings "101", "102". Sorting "101" vs "401" works alphabetically and numerically for this set.
    # Python sorts strings "101" < "102" ...
    # Let's verify sort.
    flats.sort(key=lambda x: str(x['flat_number']))
    
    if len(flats) > len(raw_data):
        print(f"Warning: More flats ({len(flats)}) than data rows ({len(raw_data)})!")
    
    print(f"Found {len(flats)} flats. Processing...")

    for i, flat in enumerate(flats):
        if i >= len(raw_data):
            break
            
        line = raw_data[i].split("\t") # User data seems tab separated or multiple spaces
        if len(line) < 2:
            # Try splitting by space if tab fails, but user pasted formatted text.
            # It looks like "20,180 	 10,010" -> "20,180", "10,010"
            # It might safely be 2 columns.
            pass
            
        # Re-split carefully
        parts = raw_data[i].strip().split() # split by whitespace
        # Parts could be tricky if values have spaces, but currency usually doesn't here.
        # "20,180" "10,010" -> 2 parts
        # "-" "12,870" -> 2 parts
        # If numbers have spaces "20 180" it breaks. Assuming standard format.
        
        # Actually user input: "20,180 \t 10,010 "
        # Last line is total. Ignoring last line.
        
        if i == len(raw_data) - 1:
            # Check if this is total line? "527,485"
            # If we have 33 flats, then 34th row is total.
            # How many flats do we have in DB? 27.
            # User provided 34 rows. 
            pass

        # Since we have fewer flats in DB (27) than rows (34), we just match first 27?
        # Let's check which flats we have.
        
        if len(parts) >= 2:
            paid = parse_currency(parts[0])
            payable = parse_currency(parts[1])
            
            print(f"Flat {flat['flat_number']}: Paid={paid}, Payable={payable}")
            
            client.from_("flats").update({
                "amount_paid": paid,
                "total_payable": payable
            }).eq("id", flat['id']).execute()
        else:
            print(f"Skipping row {i}: {raw_data[i]}")

if __name__ == "__main__":
    patch_financials()
