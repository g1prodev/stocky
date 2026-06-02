import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import { LogOut } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

const UserStatusWrapper = ({ children }: { children: ReactNode }) => {
  const [status, setStatus] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        
        if (!user) {
          setLoading(false);
          return;
        }

        const { data, error } = await supabase
          .from('user_status')
          .select('status, is_admin')
          .eq('user_id', user.id)
          .single();

        if (error) {
          console.error("Error fetching user status:", error);
          // If no row exists, they might be an old user without a row, or there was a delay
          // To prevent complete lockouts on errors, we might default to showing the error or trying again
        } else if (data) {
          setStatus(data.status);
          setIsAdmin(data.is_admin);
        }
      } catch (err) {
        console.error("Failed to fetch user status", err);
      } finally {
        setLoading(false);
      }
    };

    fetchStatus();
  }, []);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate('/login');
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-brand-bg">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-primary-start"></div>
      </div>
    );
  }

  // If they are an admin, or their status is verified, let them in.
  if (isAdmin || status === 'verified') {
    return <>{children}</>;
  }

  // Otherwise, they are pending, paused, or missing from the table (block access)
  return (
    <div className="min-h-screen bg-brand-bg flex flex-col items-center justify-center p-4">
      <div className="bg-white p-8 rounded-2xl shadow-xl max-w-md w-full text-center">
        <h2 className="text-2xl font-black text-gray-900 mb-4">Access Restricted</h2>
        
        {status === 'pending' ? (
          <p className="text-gray-600 mb-6 leading-relaxed">
            Your account is currently pending verification.
          </p>
        ) : status === 'paused' ? (
          <p className="text-gray-600 mb-6 leading-relaxed">
            Your account services have been paused.
          </p>
        ) : (
          <p className="text-gray-600 mb-6 leading-relaxed">
            Your account status could not be verified.
          </p>
        )}

        <div className="bg-red-50 text-red-600 p-4 rounded-xl font-bold mb-8 border border-red-100">
          Please contact on 7070809358
        </div>
        
        <button
          onClick={handleLogout}
          className="flex items-center justify-center w-full gap-2 px-4 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-bold transition-colors"
        >
          <LogOut className="h-5 w-5" />
          Logout
        </button>
      </div>
    </div>
  );
};

export default UserStatusWrapper;
