import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Shield, ShieldAlert, ShieldCheck, Pause, Play, Loader2, CheckCircle2, Calendar, CreditCard, X, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { format } from 'date-fns';
import toast from 'react-hot-toast';

interface UserData {
  user_id: string;
  status: 'pending' | 'verified' | 'paused';
  is_admin: boolean;
  owner_name?: string;
  email?: string;
  shop_name?: string;
  phone?: string;
  city?: string;
  created_at?: string;
  has_paid_current_month?: boolean;
}

interface SubscriptionPayment {
  id: string;
  billing_month: number;
  billing_year: number;
  amount: number;
  payment_mode: string;
  reference_id?: string;
  notes?: string;
  created_at?: string;
}

const Admin = () => {
  const [users, setUsers] = useState<UserData[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  // Ledger Modal State
  const [ledgerModalOpen, setLedgerModalOpen] = useState(false);
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);
  const [ledgerYear, setLedgerYear] = useState(new Date().getFullYear());
  const [ledgerPayments, setLedgerPayments] = useState<SubscriptionPayment[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(false);

  // Payment Form State (inside Ledger Modal)
  const [paymentFormOpen, setPaymentFormOpen] = useState(false);
  const [paymentMonth, setPaymentMonth] = useState<number | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState('UPI');
  const [transactionId, setTransactionId] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [viewingPayment, setViewingPayment] = useState<SubscriptionPayment | null>(null);

  // Filter State
  const [filterMode, setFilterMode] = useState<'all' | 'dues'>('all');
  const [searchQuery, setSearchQuery] = useState('');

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
        .select('id, owner_name, shop_name, phone, city, created_at, email');

      if (profileError) throw profileError;

      // 3.5 Fetch current month payments
      const currentMonth = new Date().getMonth() + 1;
      const currentYear = new Date().getFullYear();
      const { data: currentPayments, error: paymentsError } = await supabase
        .from('subscription_payments')
        .select('shop_id')
        .eq('billing_month', currentMonth)
        .eq('billing_year', currentYear);

      if (paymentsError) throw paymentsError;

      // 4. Combine
      const combined = statuses.map(s => {
        const p = profiles.find(pr => pr.id === s.user_id);
        const hasPaidCurrentMonth = currentPayments?.some(cp => cp.shop_id === s.user_id);
        return {
          ...s,
          ...p,
          has_paid_current_month: hasPaidCurrentMonth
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
      toast.error("Failed to update user status.");
    } finally {
      setActionLoading(null);
    }
  };

  const openLedger = async (shopId: string) => {
    setSelectedShopId(shopId);
    const currentYear = new Date().getFullYear();
    setLedgerYear(currentYear);
    setLedgerModalOpen(true);
    setPaymentFormOpen(false);
    setViewingPayment(null);
    fetchLedger(shopId, currentYear);
  };

  const fetchLedger = async (shopId: string, year: number) => {
    setLedgerLoading(true);
    try {
      const { data, error } = await supabase
        .from('subscription_payments')
        .select('*')
        .eq('shop_id', shopId)
        .eq('billing_year', year);
      
      if (error) throw error;
      setLedgerPayments(data || []);
    } catch (err) {
      console.error(err);
      toast.error("Failed to load ledger");
    } finally {
      setLedgerLoading(false);
    }
  };

  const changeLedgerYear = (delta: number) => {
    if (!selectedShopId) return;
    const newYear = ledgerYear + delta;
    setLedgerYear(newYear);
    fetchLedger(selectedShopId, newYear);
    setPaymentFormOpen(false);
    setViewingPayment(null);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedShopId || !paymentMonth) return;
    setActionLoading('payment');
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not logged in");

      const newPayment = {
         shop_id: selectedShopId,
         billing_month: paymentMonth,
         billing_year: ledgerYear,
         amount: Number(paymentAmount),
         payment_mode: paymentMode,
         reference_id: transactionId,
         notes: paymentNotes,
         recorded_by: user.id
      };

      const { error: insertError } = await supabase.from('subscription_payments').insert(newPayment);
      if (insertError) throw insertError;

      // Update local state
      setLedgerPayments([...ledgerPayments, newPayment as any]);
      
      setPaymentFormOpen(false);
      setPaymentAmount('');
      setTransactionId('');
      setPaymentNotes('');
      toast.success("Payment recorded successfully!");
    } catch (err) {
      console.error(err);
      toast.error("Failed to record payment");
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
      <div className="flex items-center justify-between mb-4">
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

      <div className="flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center mb-6">
        <div className="flex gap-2">
          <button 
            onClick={() => setFilterMode('all')} 
            className={`px-4 py-2 rounded-xl text-sm font-bold transition-colors ${filterMode === 'all' ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
          >
            All Users
          </button>
          <button 
            onClick={() => setFilterMode('dues')} 
            className={`px-4 py-2 rounded-xl text-sm font-bold transition-colors ${filterMode === 'dues' ? 'bg-red-600 text-white' : 'bg-red-50 text-red-600 hover:bg-red-100'}`}
          >
            Users with Dues
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input 
            type="text"
            placeholder="Search by name, email, shop or phone..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-white border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-brand-primary-start/20 outline-none transition-all"
          />
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-gray-600 font-bold border-b border-gray-100">
              <tr>
                <th className="px-6 py-4">User Details</th>
                <th className="px-6 py-4">Contact / Location</th>
                <th className="px-6 py-4">Status & Role</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {users.filter(u => {
                // Filter by dues
                const matchesFilter = filterMode === 'all' ? true : !u.is_admin && !u.has_paid_current_month;
                if (!matchesFilter) return false;
                
                // Filter by search
                if (searchQuery.trim() === '') return true;
                const query = searchQuery.toLowerCase();
                const nameMatch = u.owner_name?.toLowerCase().includes(query) || false;
                const emailMatch = u.email?.toLowerCase().includes(query) || false;
                const shopMatch = u.shop_name?.toLowerCase().includes(query) || false;
                const phoneMatch = u.phone?.includes(query) || false;
                
                return nameMatch || emailMatch || shopMatch || phoneMatch;
              }).map((user) => (
                <tr key={user.user_id} className="hover:bg-gray-50/50 transition-colors">
                  <td className="px-6 py-4">
                    <p className="font-bold text-gray-900">{user.owner_name || 'Unknown'}</p>
                    <p className="text-xs text-gray-500">{user.email || 'No email'}</p>
                    <p className="text-[10px] text-gray-400 font-mono mt-1" title={user.user_id}>
                      {user.shop_name || 'No shop'}
                    </p>
                  </td>
                  <td className="px-6 py-4">
                    <p className="text-gray-700">{user.phone || 'N/A'}</p>
                    <p className="text-xs text-gray-500">{user.city || 'N/A'}</p>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex flex-col gap-2 items-start">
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
                      <span className={`text-xs font-bold ${user.is_admin ? 'text-purple-600 bg-purple-50 px-2 py-1 rounded-md' : 'text-gray-500'}`}>
                          {user.is_admin ? 'Admin' : 'User'}
                      </span>
                    </div>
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

                      {!user.is_admin && (
                        <button
                          onClick={() => openLedger(user.user_id)}
                          className="flex items-center gap-1 px-3 py-1.5 bg-brand-primary-start/10 text-brand-primary-start hover:bg-brand-primary-start/20 rounded-lg text-xs font-bold transition-colors"
                        >
                          <Calendar className="w-4 h-4" /> Ledger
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

      {/* Ledger Modal */}
      {ledgerModalOpen && (
        <div className="fixed inset-0 bg-gray-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full overflow-hidden animate-fade-in-up flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between p-6 border-b border-gray-100 shrink-0">
              <h3 className="text-xl font-bold text-gray-900">Subscription Ledger</h3>
              <button 
                onClick={() => setLedgerModalOpen(false)}
                className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-6 overflow-y-auto flex-1">
               {/* Year Selector */}
               <div className="flex items-center justify-between mb-6 bg-gray-50 p-2 rounded-xl">
                  <button onClick={() => changeLedgerYear(-1)} className="p-2 hover:bg-white rounded-lg transition-colors"><ChevronLeft className="w-5 h-5" /></button>
                  <span className="text-lg font-black">{ledgerYear}</span>
                  <button onClick={() => changeLedgerYear(1)} className="p-2 hover:bg-white rounded-lg transition-colors"><ChevronRight className="w-5 h-5" /></button>
               </div>

               {ledgerLoading ? (
                 <div className="flex justify-center p-8"><Loader2 className="w-8 h-8 animate-spin text-brand-primary-start" /></div>
               ) : (
                 <div className="grid grid-cols-3 sm:grid-cols-4 gap-4">
                   {Array.from({length: 12}).map((_, i) => {
                     const monthNum = i + 1;
                     const monthName = format(new Date(2000, i, 1), 'MMM');
                     const payment = ledgerPayments.find(p => p.billing_month === monthNum);
                     const isPaid = !!payment;

                     return (
                       <button
                         key={monthNum}
                         onClick={() => {
                           if (!isPaid) {
                             setPaymentMonth(monthNum);
                             setPaymentFormOpen(true);
                             setViewingPayment(null);
                           } else {
                             setViewingPayment(payment || null);
                             setPaymentFormOpen(false);
                           }
                         }}
                         className={`p-4 rounded-2xl border text-center transition-all ${
                           isPaid 
                             ? viewingPayment?.billing_month === monthNum
                                ? 'bg-green-100 border-green-300 text-green-800 ring-2 ring-green-500/20'
                                : 'bg-green-50 border-green-200 text-green-700 hover:bg-green-100'
                             : paymentMonth === monthNum && paymentFormOpen
                               ? 'bg-brand-primary-start/10 border-brand-primary-start text-brand-primary-start ring-2 ring-brand-primary-start/20'
                               : 'bg-white border-gray-200 text-gray-500 hover:border-gray-300 hover:bg-gray-50 hover:text-gray-900'
                         }`}
                       >
                         <div className="font-bold text-lg mb-1">{monthName}</div>
                         <div className={`text-xs font-bold px-2 py-0.5 rounded-full inline-block ${isPaid ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'}`}>
                           {isPaid ? 'Paid' : 'Unpaid'}
                         </div>
                       </button>
                     );
                   })}
                 </div>
               )}

               {paymentFormOpen && paymentMonth && (
                  <form onSubmit={handleRecordPayment} className="mt-8 pt-6 border-t border-gray-100 space-y-4 animate-fade-in-up">
                    <h4 className="font-bold text-gray-900 flex items-center gap-2 mb-4">
                       <CreditCard className="w-4 h-4 text-brand-primary-start" />
                       Record Payment for {format(new Date(2000, paymentMonth - 1, 1), 'MMMM')} {ledgerYear}
                    </h4>
                    
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-bold text-gray-700 mb-1.5">Amount Paid</label>
                        <input type="number" required value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 focus:ring-2 focus:ring-brand-primary-start/20 outline-none" placeholder="0.00" />
                      </div>
                      <div>
                        <label className="block text-sm font-bold text-gray-700 mb-1.5">Payment Mode</label>
                        <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)} className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 focus:ring-2 focus:ring-brand-primary-start/20 outline-none">
                          <option value="UPI">UPI</option>
                          <option value="Cash">Cash</option>
                          <option value="Bank Transfer">Bank Transfer</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm font-bold text-gray-700 mb-1.5">Transaction ID</label>
                        <input type="text" value={transactionId} onChange={(e) => setTransactionId(e.target.value)} className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 focus:ring-2 focus:ring-brand-primary-start/20 outline-none" placeholder="Optional" />
                      </div>
                      <div>
                        <label className="block text-sm font-bold text-gray-700 mb-1.5">Notes</label>
                        <input type="text" value={paymentNotes} onChange={(e) => setPaymentNotes(e.target.value)} className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 focus:ring-2 focus:ring-brand-primary-start/20 outline-none" placeholder="Optional notes..." />
                      </div>
                    </div>
                    
                    <div className="pt-4 flex justify-end gap-3">
                      <button type="button" onClick={() => setPaymentFormOpen(false)} className="px-5 py-2.5 text-gray-600 font-bold hover:bg-gray-100 rounded-xl transition-colors">Cancel</button>
                      <button type="submit" disabled={actionLoading === 'payment'} className="px-5 py-2.5 bg-brand-primary-start text-white rounded-xl font-bold hover:bg-brand-primary-end flex items-center gap-2 shadow-sm transition-all disabled:opacity-50">
                        {actionLoading === 'payment' ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save Payment'}
                      </button>
                    </div>
                  </form>
               )}

               {viewingPayment && (
                  <div className="mt-8 pt-6 border-t border-gray-100 animate-fade-in-up">
                    <h4 className="font-bold text-gray-900 flex items-center gap-2 mb-4">
                       <CheckCircle2 className="w-5 h-5 text-green-500" />
                       Payment Details for {format(new Date(2000, viewingPayment.billing_month - 1, 1), 'MMMM')} {viewingPayment.billing_year}
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 bg-gray-50 rounded-2xl">
                      <div>
                         <p className="text-xs text-gray-500 font-bold mb-1">Amount</p>
                         <p className="font-black text-gray-900 text-lg">₹{viewingPayment.amount}</p>
                      </div>
                      <div>
                         <p className="text-xs text-gray-500 font-bold mb-1">Mode</p>
                         <p className="font-bold text-gray-900">{viewingPayment.payment_mode}</p>
                      </div>
                      <div>
                         <p className="text-xs text-gray-500 font-bold mb-1">Txn ID</p>
                         <p className="font-bold text-gray-900">{viewingPayment.reference_id || 'N/A'}</p>
                      </div>
                      <div>
                         <p className="text-xs text-gray-500 font-bold mb-1">Date Recorded</p>
                         <p className="font-bold text-gray-900">{viewingPayment.created_at ? format(new Date(viewingPayment.created_at), 'dd MMM yyyy') : 'N/A'}</p>
                      </div>
                      {viewingPayment.notes && (
                         <div className="col-span-full mt-2 pt-3 border-t border-gray-200">
                           <p className="text-xs text-gray-500 font-bold mb-1">Notes</p>
                           <p className="text-gray-900 text-sm">{viewingPayment.notes}</p>
                         </div>
                      )}
                    </div>
                  </div>
               )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Admin;
