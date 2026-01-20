// pages/login.tsx
'use client';

import { useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { useRouter } from "next/router";
import { loginSchema, validateInput } from "../lib/validation";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    // --- Input Validation ---
    // OWASP: Validate inputs client-side for better UX,
    // and server-side (Supabase) for security.
    const validation = validateInput(loginSchema, { email, password });
    if (!validation.success) {
      setError(validation.error);
      setLoading(false);
      return;
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: validation.data.email, // Use validated/sanitized email
      password: validation.data.password,
    });
    setLoading(false);
    if (error || !data.session) {
      setError(error?.message || "Login failed");
      return;
    }
    router.push("/admin/maintenance");
  };

  return (
    <div style={{ padding: 16, maxWidth: 400, margin: "40px auto" }}>
      <h2>Society Portal Login</h2>
      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: 8 }}>
          <label>Email</label>
          <input
            value={email}
            onChange={e => setEmail(e.target.value)}
            style={{ width: "100%" }}
          />
        </div>
        <div style={{ marginBottom: 8 }}>
          <label>Password</label>
          <input
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            style={{ width: "100%" }}
          />
        </div>
        {error && <p style={{ color: "red" }}>{error}</p>}
        <button type="submit" disabled={loading}>
          {loading ? "Signing in..." : "Login"}
        </button>
      </form>

      <p style={{ marginTop: 12, fontSize: 14 }}>
        First time here?{" "}
        <a href="/signup">Create admin account</a>
      </p>
    </div>
  );
}
