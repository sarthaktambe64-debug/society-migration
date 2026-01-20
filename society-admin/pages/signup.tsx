// pages/signup.tsx
'use client';

import { useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../lib/supabaseClient';
import Link from "next/link";
import { signupSchema, validateInput } from '../lib/validation';

export default function SignupPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [secretCode, setSecretCode] = useState(''); // simple protection so random people cannot sign up
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // SECURITY: The signup code should NEVER be NEXT_PUBLIC_ in production.
  // It's exposed to client anyway for comparison, but ideally this check
  // should happen on a backend API route.
  const allowedCode = process.env.NEXT_PUBLIC_ADMIN_SIGNUP_CODE;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // --- Input Validation ---
    // OWASP: Validate all inputs before processing
    const validation = validateInput(signupSchema, { email, password, secretCode });
    if (!validation.success) {
      setError(validation.error);
      return;
    }

    if (!allowedCode || validation.data.secretCode !== allowedCode) {
      setError('Invalid admin signup code.');
      return;
    }

    setLoading(true);

    // 1) Create auth user
    const { data: signUpData, error: signUpError } =
      await supabase.auth.signUp({
        email: validation.data.email,
        password: validation.data.password,
      });

    if (signUpError || !signUpData.user) {
      setLoading(false);
      setError(signUpError?.message || 'Signup failed');
      return;
    }

    const authUserId = signUpData.user.id;

    // 2) Insert into users table with role=admin
    const { error: userError } = await supabase.from('users').insert({
      auth_user_id: authUserId,
      email: validation.data.email,
      role: 'admin',
      flat_id: null,
    });

    setLoading(false);

    if (userError) {
      setError(userError.message);
      return;
    }

    // Redirect to admin login
    router.push('/login');
  };

  return (
    <div style={{ padding: 16, maxWidth: 420, margin: '40px auto' }}>
      <h2>Create admin account</h2>
      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: 8 }}>
          <label>Admin signup code</label>
          <input
            type="password"
            value={secretCode}
            onChange={(e) => setSecretCode(e.target.value)}
            style={{ width: '100%' }}
          />
        </div>
        <div style={{ marginBottom: 8 }}>
          <label>Email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{ width: '100%' }}
          />
        </div>
        <div style={{ marginBottom: 8 }}>
          <label>Password (min 6 chars)</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{ width: '100%' }}
          />
        </div>
        {error && <p style={{ color: 'red' }}>{error}</p>}
        <button type="submit" disabled={loading}>
          {loading ? 'Creating...' : 'Create admin'}
        </button>
      </form>
      <p style={{ marginTop: 12, fontSize: 14 }}>
        Already have an account? <Link href="/login">Login</Link>
      </p>
    </div>
  );
}