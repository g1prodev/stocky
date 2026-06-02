import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Shield, ShieldAlert, ShieldCheck, Pause, Play, Loader2, CheckCircle2 } from 'lucide-react';

interface UserData {
  user_id: string;
  status: 'pending' | 'verified' | 'paused';
  is_admin: boolean;
  owner_name?: string;
  shop_name?: string;
  phone?: string;
  city?: string;
}

const Admin = () => {
  const [users, setUsers] = useState<UserData[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    fetchUsers();
  }, []);

  const fetchUsers = async () => {
    setLoading(true);
    try {
      // 1. Check if I am admin
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      
      const { data: myStatus } = await supabase
        .from('user_status')
        .select('is_admin')
        .eq('user_id', user.id)
        .single();
        
      if (!myStatus?.is_admin) {
        setIsAdmin(false);
        setLoading(false);
        return;
      }
      setIsAdmin(true);

      // 2. Fetch all user statuses
      const { data: statuses, error: statusError } = await supabase
        .from('user_status')
        .select('*');
        
      if (statusError) throw statusError;

      // 3. Fetch all profiles
      const { data: profiles, error: profileError } = await supabase
        .from('profiles')
        .select('id, owner_name, shop_name, phone, city');

      if (profileError) throw profileError;

      // 4. Combine
      const combined = statuses.map(s => {
        const p = profiles.find(pr => pr.id === s.user_id);
        return {
          ...s,
          ...p
        };
      });

      setUsers(combined);
    } catch (err) {
      console.error("Failed to fetch admin data", err);
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateStatus = async (userId: string, newStatus: 'pending' | 'verified' | 'paused') => {
    setActionLoading(userId);
    try {
      const { error } = await supabase
        .from('user_status')
        .update({ status: newStatus })
        .eq('user_id', userId);

      if (error) throw error;

      setUsers(users.map(u => u.user_id === userId ? { ...u, status: newStatus } : u));
    } catch (err) {
      console.error("Failed to update status", err);
      alert("Failed to update user status.");
    } finally {
      setActionLoading(null);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-brand-primary-start" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="p-8 text-center text-red-500 font-bold bg-red-50 rounded-2xl">
        <ShieldAlert className="h-12 w-12 mx-auto mb-4 opacity-50" />
        You do not have permission to view this page.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-brand-primary-start/10 text-brand-primary-start rounded-xl">
            <Shield className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-gray-900">Admin Control Panel</h1>
            <p className="text-sm text-gray-500 font-medium">Manage user access and verification</p>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-gray-600 font-bold border-b border-gray-100">
              <tr>
                <th className="px-6 py-4">User Details</th>
                <th className="px-6 py-4">Contact / Location</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4">Role</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {users.map((user) => (
                <tr key={user.user_id} className="hover:bg-gray-50/50 transition-colors">
                  <td className="px-6 py-4">
                    <p className="font-bold text-gray-900">{user.owner_name || 'Unknown'}</p>
                    <p className="text-xs text-gray-500">{user.shop_name || 'No shop'}</p>
                    <p className="text-[10px] text-gray-400 font-mono mt-1" title={user.user_id}>
                      {user.user_id.substring(0, 8)}...
                    </p>
                  </td>
                  <td className="px-6 py-4">
                    <p className="text-gray-700">{user.phone || 'N/A'}</p>
                    <p className="text-xs text-gray-500">{user.city || 'N/A'}</p>
                  </td>
                  <td className="px-6 py-4">
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${
                      user.status === 'verified' ? 'bg-green-100 text-green-700' : 
                      user.status === 'paused' ? 'bg-red-100 text-red-700' : 
                      'bg-orange-100 text-orange-700'
                    }`}>
                      {user.status === 'verified' && <CheckCircle2 className="w-3.5 h-3.5" />}
                      {user.status === 'paused' && <Pause className="w-3.5 h-3.5" />}
                      {user.status === 'pending' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span className="capitalize">{user.status}</span>
                    </span>
                  </td>
                  <td className="px-6 py-4">
                     <span className={`text-xs font-bold ${user.is_admin ? 'text-purple-600 bg-purple-50 px-2 py-1 rounded-md' : 'text-gray-500'}`}>
                        {user.is_admin ? 'Admin' : 'User'}
                     </span>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      {user.status === 'pending' && !user.is_admin && (
                        <button
                          onClick={() => handleUpdateStatus(user.user_id, 'verified')}
                          disabled={actionLoading === user.user_id}
                          className="flex items-center gap-1 px-3 py-1.5 bg-green-50 text-green-700 hover:bg-green-100 rounded-lg text-xs font-bold transition-colors disabled:opacity-50"
                        >
                          <ShieldCheck className="w-4 h-4" /> Verify
                        </button>
                      )}
                      
                      {user.status === 'verified' && !user.is_admin && (
                        <button
                          onClick={() => handleUpdateStatus(user.user_id, 'paused')}
                          disabled={actionLoading === user.user_id}
                          className="flex items-center gap-1 px-3 py-1.5 bg-red-50 text-red-700 hover:bg-red-100 rounded-lg text-xs font-bold transition-colors disabled:opacity-50"
                        >
                          <Pause className="w-4 h-4" /> Pause
                        </button>
                      )}
                      
                      {user.status === 'paused' && !user.is_admin && (
                        <button
                          onClick={() => handleUpdateStatus(user.user_id, 'verified')}
                          disabled={actionLoading === user.user_id}
                          className="flex items-center gap-1 px-3 py-1.5 bg-green-50 text-green-700 hover:bg-green-100 rounded-lg text-xs font-bold transition-colors disabled:opacity-50"
                        >
                          <Play className="w-4 h-4" /> Unpause
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              
              {users.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-gray-500">
                    No users found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default Admin;
