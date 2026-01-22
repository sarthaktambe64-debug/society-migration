// hooks/useAdminGuard.ts
'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../lib/supabaseClient';

export function useAdminGuard() {
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const check = async () => {
      const { data: { session } } = await supabase.auth.getSession();

      if (!session) {
        router.replace('/login');
        return;
      }

      const { data: userRow, error } = await supabase
        .from('users')
        .select('role')
        .eq('auth_user_id', session.user.id)
        .single();

      if (error || userRow?.role !== 'admin') {
        if (error) {
          console.error("Admin Guard Error (RLS or Network):", error.message);
        } else if (userRow?.role !== 'admin') {
          console.warn("Admin Guard Failed: User is not an admin. Role:", userRow?.role);
        }
        router.replace('/status'); // or '/login'
        return;
      }

      setIsAdmin(true);
      setLoading(false);
    };

    check();
  }, [router]);

  return { loading, isAdmin };
}
