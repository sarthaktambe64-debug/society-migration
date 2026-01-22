import unittest

# Import the logic function. 
# Note: We duplicate the function here to test the logic in isolation 
# without needing the whole database connection setup for a quick unit test,
# OR we can refactor the logic into a shared module. 
# For this task, I will replicate the exact logic to verify the algorithm.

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
    # Logic from scripts/generate_next_month.py
    if str(occupancy_status).strip().capitalize().startswith("Tenant"):
        base_amount = base_amount * 1.10
        
    return base_amount

class TestTenantBilling(unittest.TestCase):
    def setUp(self):
        self.RATE_1BHK = 1000.0
        self.RATE_2BHK = 2000.0

    def test_owner_1bhk(self):
        # Should be flat rate
        amt = compute_monthly_amount("1BHK", self.RATE_1BHK, self.RATE_2BHK, "Owner")
        self.assertEqual(amt, 1000.0)

    def test_owner_2bhk(self):
        # Should be flat rate
        amt = compute_monthly_amount("2BHK", self.RATE_1BHK, self.RATE_2BHK, "Owner")
        self.assertEqual(amt, 2000.0)

    def test_tenant_1bhk(self):
        # Should be 1000 + 10% = 1100
        amt = compute_monthly_amount("1BHK", self.RATE_1BHK, self.RATE_2BHK, "Tenant")
        self.assertEqual(amt, 1100.0)

    def test_tenant_2bhk(self):
        # Should be 2000 + 10% = 2200
        amt = compute_monthly_amount("2BHK", self.RATE_1BHK, self.RATE_2BHK, "Tenant")
        self.assertEqual(amt, 2200.0)

    def test_case_sensitivity(self):
        # "tenants", "TENANT", " Tenant " should all work
        amt1 = compute_monthly_amount("1BHK", self.RATE_1BHK, self.RATE_2BHK, "tenants")
        self.assertEqual(amt1, 1100.0)
        
        amt2 = compute_monthly_amount("1BHK", self.RATE_1BHK, self.RATE_2BHK, "TENANT")
        self.assertEqual(amt2, 1100.0)

    def test_unknown_status(self):
        # Defaults to Owner (no surcharge)
        amt = compute_monthly_amount("1BHK", self.RATE_1BHK, self.RATE_2BHK, "Vacant")
        self.assertEqual(amt, 1000.0)

if __name__ == '__main__':
    unittest.main()
