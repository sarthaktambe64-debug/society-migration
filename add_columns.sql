-- Run this in Supabase SQL Editor to store the new Excel details

ALTER TABLE flats 
ADD COLUMN IF NOT EXISTS maintenance_due decimal default 0,
ADD COLUMN IF NOT EXISTS amount_paid decimal default 0,
ADD COLUMN IF NOT EXISTS total_payable decimal default 0;

-- Optional: Comment on columns
COMMENT ON COLUMN flats.maintenance_due IS 'Maint Apr 25 to Nov 25 from Excel';
COMMENT ON COLUMN flats.amount_paid IS 'Amt Paid in Current FY 26 from Excel';
COMMENT ON COLUMN flats.total_payable IS 'Total Payable to Society from Excel';
