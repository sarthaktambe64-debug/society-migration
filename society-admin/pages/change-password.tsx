// pages/change-password.tsx
'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../lib/supabaseClient';
import { useAdminGuard } from '../hooks/useAdminGuard';

export default function ChangePasswordPage() {
  const router = useRouter();
  const { loading: guardLoading, isAdmin } = useAdminGuard();

  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!guardLoading && !isAdmin) {
      router.replace('/login');
    }
  }, [guardLoading, isAdmin, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);

    if (newPassword.length < 6) {
      setErr('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirm) {
      setErr('Passwords do not match.');
      return;
    }

    setSubmitting(true);

    // Update current user's password
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });

    setSubmitting(false);

    if (error) {
      setErr(error.message);
    } else {
      setMsg('Password updated successfully.');
      setNewPassword('');
      setConfirm('');
    }
  };

  if (guardLoading) {
    return <div style={{ padding: 16 }}>Checking access...</div>;
  }
  if (!isAdmin) {
    return null;
  }

  return (
    <div style={{ padding: 16, maxWidth: 420, margin: '40px auto' }}>
      <h2>Change password</h2>
      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: 8 }}>
          <label>New password</label>
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            style={{ width: '100%' }}
          />
        </div>
        <div style={{ marginBottom: 8 }}>
          <label>Confirm new password</label>
          <input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            style={{ width: '100%' }}
          />
        </div>
        {err && <p style={{ color: 'red' }}>{err}</p>}
        {msg && <p style={{ color: 'green' }}>{msg}</p>}
        <button type="submit" disabled={submitting}>
          {submitting ? 'Updating...' : 'Update password'}
        </button>
      </form>
    </div>
  );
}
