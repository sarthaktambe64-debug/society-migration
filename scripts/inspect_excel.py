import pandas as pd

MAINT_FILE = "FY-26-Maintenace.xlsx"

try:
    df = pd.read_excel(MAINT_FILE, sheet_name="Flats Summary")
    header_row = 0
    df.columns = df.iloc[header_row]
    df = df.iloc[header_row + 1:]
    print("Columns found:", df.columns.tolist())
    print("First few rows:", df.head().to_dict())
except Exception as e:
    print(e)
