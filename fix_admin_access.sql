-- 1. Enable RLS on users table (security best practice)
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

-- 2. Allow users to read their own profile (Critical for Admin Guard)
CREATE POLICY "Users can read own profile" 
ON users FOR SELECT 
USING (auth.uid() = auth_user_id);

-- 3. Allow admins to read all user profiles (Optional but good for admin dashboard)
CREATE POLICY "Admins can read all profiles" 
ON users FOR SELECT 
USING (
  EXISTS (
    SELECT 1 FROM users AS u
    WHERE u.auth_user_id = auth.uid() AND u.role = 'admin'
  )
);

-- 4. Ensure your user has the admin role
-- REPLACE 'your_email' with the email you used to signup
-- Example: UPDATE users SET role = 'admin' WHERE email = 'sarthaktambe64@gmail.com';
