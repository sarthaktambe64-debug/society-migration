// pages/admin/flats.tsx
'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../../lib/supabaseClient';
import { useAdminGuard } from '../../hooks/useAdminGuard';

type Flat = {
    id: string;
    flat_number: string;
    owner_name: string;
    flat_type: string;
    occupancy_status: string;
    owner_phone: string;
    legacy_balance_remaining: number;
};

export default function FlatsPage() {
    const router = useRouter();
    const { loading: guardLoading, isAdmin } = useAdminGuard();
    const [flats, setFlats] = useState<Flat[]>([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (isAdmin) {
            setLoading(true);
            fetchFlats().then(setFlats).finally(() => setLoading(false));
        }
    }, [isAdmin]);

    const fetchFlats = async () => {
        const { data, error } = await supabase
            .from('flats')
            .select('*')
            .order('flat_number', { ascending: true });

        if (error) {
            console.error(error);
            return [];
        }
        return (data as Flat[]) || [];
    };

    const handleLogout = async () => {
        await supabase.auth.signOut();
        router.push('/login');
    };

    if (guardLoading) return <div style={{ padding: 16 }}>Checking access...</div>;
    if (!isAdmin) return null;

    return (
        <div style={{ padding: 16, maxWidth: 1000, margin: '0 auto' }}>
            <header
                style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 16,
                }}
            >
                <div>
                    <h1 style={{ margin: 0 }}>Aditi Ambar Society</h1>
                    <h2 style={{ margin: 0 }}>Flat Configurations</h2>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                    <button onClick={() => router.push('/admin/maintenance')}>Back to Dashboard</button>
                    <button onClick={() => router.push('/change-password')}>Change Password</button>
                    <button onClick={handleLogout}>Logout</button>
                </div>
            </header>

            {loading && <p>Loading flats...</p>}

            {!loading && (
                <table className="flats-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                        <tr style={{ background: '#f3f4f6', textAlign: 'left' }}>
                            <th style={{ padding: 8, border: '1px solid #ddd' }}>Flat No</th>
                            <th style={{ padding: 8, border: '1px solid #ddd' }}>Owner</th>
                            <th style={{ padding: 8, border: '1px solid #ddd' }}>Phone</th>
                            <th style={{ padding: 8, border: '1px solid #ddd' }}>Type</th>
                            <th style={{ padding: 8, border: '1px solid #ddd' }}>Occupancy</th>
                            <th style={{ padding: 8, border: '1px solid #ddd' }}>Legacy Bal</th>
                        </tr>
                    </thead>
                    <tbody>
                        {flats.map((flat) => (
                            <tr key={flat.id}>
                                <td style={{ padding: 8, border: '1px solid #ddd' }}>{flat.flat_number}</td>
                                <td style={{ padding: 8, border: '1px solid #ddd' }}>{flat.owner_name}</td>
                                <td style={{ padding: 8, border: '1px solid #ddd' }}>{flat.owner_phone || '-'}</td>
                                <td style={{ padding: 8, border: '1px solid #ddd' }}>{flat.flat_type}</td>
                                <td style={{ padding: 8, border: '1px solid #ddd' }}>
                                    <span style={{
                                        padding: '2px 6px',
                                        borderRadius: 4,
                                        background: flat.occupancy_status?.toLowerCase().includes('tenant') ? '#fehoc' : '#e0f2fe',
                                        color: flat.occupancy_status?.toLowerCase().includes('tenant') ? '#92400e' : '#0369a1'
                                    }}>
                                        {flat.occupancy_status}
                                    </span>
                                </td>
                                <td style={{ padding: 8, border: '1px solid #ddd' }}>₹ {flat.legacy_balance_remaining}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
        </div>
    );
}
