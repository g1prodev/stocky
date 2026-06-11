import { useState, useEffect } from 'react';
import { 
  AlertTriangle, 
  History, 
  ArrowRightLeft,
  X,
  Trash2,
  Search
} from 'lucide-react';
import { format, addDays } from 'date-fns';
import { supabase } from '../lib/supabase';
import { type Medicine, type Return } from '../types';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import ConfirmationModal from '../components/ConfirmationModal';

const Returns = () => {
  const [activeTab, setActiveTab] = useState<'alerts' | 'history'>('alerts');
  const [allStockMedicines, setAllStockMedicines] = useState<Medicine[]>([]);
  const [returnHistory, setReturnHistory] = useState<Return[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);

  // Return Modal State
  const [isReturnModalOpen, setIsReturnModalOpen] = useState(false);
  const [selectedMedicine, setSelectedMedicine] = useState<Medicine | null>(null);
  const [returnPackets, setReturnPackets] = useState<string>('');
  const [returnLoose, setReturnLoose] = useState<string>('');
  const [returnRate, setReturnRate] = useState<string>('');
  const [returnReason, setReturnReason] = useState<string>('Expired');

  // Delete Modal State
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [returnToDelete, setReturnToDelete] = useState<string | null>(null);

  const [thresholdDays, setThresholdDays] = useState(60);
  const [message, setMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    if (activeTab === 'alerts') {
      fetchExpiringMedicines();
    } else {
      fetchReturnHistory();
    }
  }, [activeTab]);

  const fetchExpiringMedicines = async () => {
    setLoading(true);
    try {
      // 1. Fetch user preference
      const { data: authData } = await supabase.auth.getUser();
      const { data: profile } = authData?.user ? await supabase
        .from('profiles')
        .select('expiry_threshold_days')
        .eq('id', authData.user.id)
        .single() : { data: null };
      
      const threshold = profile?.expiry_threshold_days || 60;
      setThresholdDays(threshold);



      // Fetch medicines
      const { data, error } = await supabase
        .from('medicines')
        .select('*')
        .order('expiry_date', { ascending: true });

      if (error) throw error;
      
      // Filter out items with 0 stock on client side to show items that actually have stock to return
      const stockItems = (data || []).filter(m => m.stock_packets > 0 || m.stock_loose > 0);
      setAllStockMedicines(stockItems);
    } catch (error) {
      // console.error('Error fetching expiring medicines:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchReturnHistory = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('returns')
        .select('*')
        .order('return_date', { ascending: false });

      if (error) throw error;
      setReturnHistory(data || []);
    } catch (error) {
      // console.error('Error fetching return history:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteClick = (returnId: string) => {
    setReturnToDelete(returnId);
    setIsDeleteModalOpen(true);
  };

  const confirmDelete = async () => {
    if (!returnToDelete) return;
    try {
        // 1. Get the return details
        const { data: returnData, error: fetchError } = await supabase
            .from('returns')
            .select('medicine_id, quantity_returned_packets, quantity_returned_loose')
            .eq('id', returnToDelete)
            .single();
        
        if (fetchError) throw fetchError;
        if (!returnData) throw new Error('Return record not found');

        // 2. Get current stock for that medicine
        const { data: medData, error: medError } = await supabase
            .from('medicines')
            .select('stock_packets, stock_loose')
            .eq('id', returnData.medicine_id)
            .single();

        // If medicine exists, update stock. If it was deleted, we just delete the log.
        if (medData && !medError) {
            const newPackets = medData.stock_packets + returnData.quantity_returned_packets;
            const newLoose = medData.stock_loose + returnData.quantity_returned_loose;

            const { error: updateError } = await supabase
                .from('medicines')
                .update({ 
                    stock_packets: newPackets,
                    stock_loose: newLoose
                })
                .eq('id', returnData.medicine_id);
            
            if (updateError) throw updateError;
        }

        // 3. Delete the return log
        const { error: deleteError } = await supabase.from('returns').delete().eq('id', returnToDelete);
        if (deleteError) throw deleteError;
        
        setReturnHistory(prev => prev.filter(item => item.id !== returnToDelete));
        setMessage({ type: 'success', text: 'Return reversed and stock restored successfully.' });
        setTimeout(() => setMessage(null), 3000);
        
        // Refresh expiring medicines list to show updated stock if applicable
        if (activeTab === 'alerts') fetchExpiringMedicines();

    } catch (error: any) {
        // console.error(error);
        setMessage({ type: 'error', text: 'Failed to delete return log: ' + error.message });
    } finally {
        setIsDeleteModalOpen(false);
        setReturnToDelete(null);
    }
  };

  const openReturnModal = (medicine: Medicine) => {
    setSelectedMedicine(medicine);
    setReturnPackets('');
    setReturnLoose('');
    setReturnRate(medicine.purchase_price ? medicine.purchase_price.toString() : '');
    setReturnReason('Expired');
    setModalError(null);
    setIsReturnModalOpen(true);
  };

    const handleReturnSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedMedicine) return;

        const packets = parseInt(returnPackets || '0');
        const loose = parseInt(returnLoose || '0');
        const rate = parseFloat(returnRate || '0');

        if (packets === 0 && loose === 0) {
            setModalError('Please enter a quantity to return.');
            return;
        }

        const unitsPerPacket = selectedMedicine.units_per_packet || 10;
        const totalStockUnits = (selectedMedicine.stock_packets * unitsPerPacket) + selectedMedicine.stock_loose;
        const totalReturnUnits = (packets * unitsPerPacket) + loose;

        if (totalReturnUnits > totalStockUnits) {
            setModalError('Cannot return more than total current stock.');
            return;
        }

        const totalRefund = totalReturnUnits * rate;

        try {
            // 0. GET CURRENT USER
            const { data: { user } } = await supabase.auth.getUser();

            if (!user) {
                setModalError("You must be logged in to process returns.");
                return;
            }

            // 1. Calculate new stock
            const newTotalUnits = totalStockUnits - totalReturnUnits;
            const newPackets = Math.floor(newTotalUnits / unitsPerPacket);
            const newLoose = newTotalUnits % unitsPerPacket;

            // 2. Update stock in DB
            const { error: updateError } = await supabase
                .from('medicines')
                .update({ stock_packets: newPackets, stock_loose: newLoose })
                .eq('id', selectedMedicine.id);
                
            if (updateError) throw updateError;

            // 3. Insert return log
            const { error: insertError } = await supabase
                .from('returns')
                .insert({
                    user_id: user.id,
                    medicine_id: selectedMedicine.id,
                    medicine_name: selectedMedicine.name,
                    batch_no: selectedMedicine.batch_no,
                    quantity_returned_packets: packets,
                    quantity_returned_loose: loose,
                    return_rate: rate,
                    purchase_price: selectedMedicine.purchase_price,
                    total_refund_amount: totalRefund,
                    reason: returnReason,
                    status: 'Returned'
                });

            if (insertError) throw insertError;

            // 4. Update local state
            setIsReturnModalOpen(false);
            fetchExpiringMedicines();
            setMessage({ type: 'success', text: `Return processed successfully. Refund: ₹${totalRefund.toFixed(2)}` });
            setTimeout(() => setMessage(null), 3000);

        } catch (error: any) {
            setModalError('Failed to process return: ' + error.message);
        }
    };

  const filteredMedicinesRaw = allStockMedicines.filter(med => {
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      return med.name.toLowerCase().includes(term) || 
             (med.composition && med.composition.toLowerCase().includes(term)) ||
             med.batch_no.toLowerCase().includes(term);
    } else {
      const expiryDateLimit = addDays(new Date(), thresholdDays).toISOString();
      return med.expiry_date <= expiryDateLimit;
    }
  });

  const getSearchScore = (med: Medicine, term: string): number => {
    const t = term.toLowerCase().trim();
    if (!t) return 0;
    const name = (med.name || '').toLowerCase();
    const composition = (med.composition || '').toLowerCase();
    const batch = (med.batch_no || '').toLowerCase();

    if (name.startsWith(t)) return 1;
    if (name.includes(t)) return 2;
    if (composition.startsWith(t)) return 3;
    if (composition.includes(t)) return 4;
    if (batch.startsWith(t)) return 5;
    if (batch.includes(t)) return 6;
    return 7;
  };

  const filteredMedicines = searchTerm.trim()
    ? [...filteredMedicinesRaw].sort((a, b) => {
        const scoreA = getSearchScore(a, searchTerm);
        const scoreB = getSearchScore(b, searchTerm);
        if (scoreA !== scoreB) {
          return scoreA - scoreB;
        }
        return (a.name || '').localeCompare(b.name || '');
      })
    : filteredMedicinesRaw;

  const filteredHistoryRaw = returnHistory.filter(log => {
    const term = searchTerm.toLowerCase();
    return log.medicine_name.toLowerCase().includes(term) || 
           log.batch_no.toLowerCase().includes(term);
  });

  const getReturnSearchScore = (log: Return, term: string): number => {
    const t = term.toLowerCase().trim();
    if (!t) return 0;
    const name = (log.medicine_name || '').toLowerCase();
    const batch = (log.batch_no || '').toLowerCase();

    if (name.startsWith(t)) return 1;
    if (name.includes(t)) return 2;
    if (batch.startsWith(t)) return 3;
    if (batch.includes(t)) return 4;
    return 5;
  };

  const filteredHistory = searchTerm.trim()
    ? [...filteredHistoryRaw].sort((a, b) => {
        const scoreA = getReturnSearchScore(a, searchTerm);
        const scoreB = getReturnSearchScore(b, searchTerm);
        if (scoreA !== scoreB) {
          return scoreA - scoreB;
        }
        return new Date(b.return_date).getTime() - new Date(a.return_date).getTime();
      })
    : filteredHistoryRaw;

  return (
    <div className="space-y-8 pb-20 font-sans max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-800">Returns Management</h1>
          <p className="text-sm text-gray-500 mt-1 font-medium">Manage expired stock and view return logs</p>
        </div>
        
        {/* Tabs */}
        <div className="bg-white p-1.5 rounded-2xl shadow-sm border border-gray-100 flex items-center">
          <button
            onClick={() => setActiveTab('alerts')}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold transition-all ${
              activeTab === 'alerts' 
                ? 'bg-brand-primary-start text-white shadow-md' 
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <AlertTriangle className="h-4 w-4" />
            Expiring in {thresholdDays} Days
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold transition-all ${
              activeTab === 'history' 
                ? 'bg-brand-primary-start text-white shadow-md' 
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <History className="h-4 w-4" />
            Return History
          </button>
        </div>
      </div>

       {message && (
        <div className={`p-4 rounded-xl flex items-center justify-between shadow-sm animate-in fade-in slide-in-from-top-2 duration-300 ${
            message.type === 'success' ? 'bg-green-50 text-green-700 border border-green-100' : 'bg-red-50 text-red-700 border border-red-100'
        }`}>
            <span className="font-medium">{message.text}</span>
            <button onClick={() => setMessage(null)} className="hover:opacity-75"><X className="h-4 w-4" /></button>
        </div>
      )}

      <div className="w-full sm:max-w-md">
        <Input
          icon={Search}
          placeholder={activeTab === 'alerts' ? "Search all stock to return..." : "Search return history..."}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="bg-white"
        />
      </div>

      {activeTab === 'alerts' && (
        <Card className="overflow-hidden border-none animate-in fade-in slide-in-from-bottom-4 duration-500">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="hidden md:table-header-group bg-gray-50 text-gray-600 font-medium border-b border-gray-100">
                <tr>
                  <th className="px-6 py-4 rounded-tl-2xl">Medicine Name</th>
                  <th className="px-6 py-4">Batch No</th>
                  <th className="px-6 py-4">Expiry Date</th>
                  <th className="px-6 py-4">Current Stock</th>
                  <th className="px-6 py-4 text-right rounded-tr-2xl">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 block md:table-row-group">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-gray-500 block md:table-cell">
                      <div className="flex items-center justify-center gap-2">
                        <div className="animate-spin rounded-full h-5 w-5 border-2 border-brand-primary-start border-t-transparent"></div>
                        <span className="font-medium">Checking expiry dates...</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredMedicines.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-gray-400 font-medium bg-gray-50/30 block md:table-cell">
                      {searchTerm ? 'No medicines found matching your search.' : `No medicines expiring within ${thresholdDays} days. Search to return other medicines.`}
                    </td>
                  </tr>
                ) : (
                  filteredMedicines.map((med) => (
                    <tr key={med.id} className="block md:table-row hover:bg-brand-bg/50 transition-colors group border-b border-gray-100 md:border-none last:border-0">
                      <td className="block md:table-cell px-4 py-3 md:px-6 md:py-5 font-medium text-gray-900 flex justify-between md:block items-center">
                        <span className="md:hidden font-semibold text-gray-500">Medicine:</span>
                        <div className="text-right md:text-left">
                          {med.name}
                          <span className="block text-xs text-gray-400 font-normal mt-0.5 group-hover:text-brand-primary-start transition-colors">
                            {med.composition}
                          </span>
                        </div>
                      </td>
                      <td className="block md:table-cell px-4 py-3 md:px-6 md:py-5 font-mono text-gray-600 text-xs md:text-center flex justify-between md:block items-center">
                        <span className="md:hidden font-semibold text-gray-500">Batch:</span>
                        <span className="bg-gray-100 px-2 py-1 rounded-md">{med.batch_no}</span>
                      </td>
                      <td className="block md:table-cell px-4 py-3 md:px-6 md:py-5 font-medium text-red-500 flex justify-between md:block items-center">
                        <span className="md:hidden font-semibold text-gray-500">Expires:</span>
                        <div>
                          {format(new Date(med.expiry_date), 'dd MMM yyyy')}
                          <span className="ml-2 text-[10px] uppercase tracking-wider bg-red-100 text-red-600 px-2 py-0.5 rounded-full font-bold">
                            {med.expiry_date > new Date().toISOString() ? 'Expiring' : 'Expired'}
                          </span>
                        </div>
                      </td>
                      <td className="block md:table-cell px-4 py-3 md:px-6 md:py-5 text-gray-600 font-medium flex justify-between md:block items-center">
                        <span className="md:hidden font-semibold text-gray-500">Stock:</span>
                        <span>{med.stock_packets} <span className="text-gray-400 text-xs font-normal">Packs</span> + {med.stock_loose} <span className="text-gray-400 text-xs font-normal">Loose</span></span>
                      </td>
                      <td className="block md:table-cell px-4 py-3 md:px-6 md:py-5 text-right flex justify-between md:block items-center">
                        <span className="md:hidden font-semibold text-gray-500">Action:</span>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openReturnModal(med)}
                          className="text-red-500 hover:bg-red-50 hover:text-red-600"
                        >
                          <ArrowRightLeft className="h-4 w-4 mr-2" />
                          Return
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {activeTab === 'history' && (
        <Card className="overflow-hidden border-none animate-in fade-in slide-in-from-bottom-4 duration-500">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="hidden md:table-header-group bg-gray-50 text-gray-600 font-medium border-b border-gray-100">
                <tr>
                  <th className="px-6 py-4 rounded-tl-2xl">Date</th>
                  <th className="px-6 py-4">Medicine Name</th>
                  <th className="px-6 py-4">Batch</th>
                  <th className="px-6 py-4">Quantity Returned</th>
                  <th className="px-6 py-4">Reason</th>
                  <th className="px-6 py-4 rounded-tr-2xl text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 block md:table-row-group">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-gray-500 block md:table-cell">
                      <div className="flex items-center justify-center gap-2">
                        <div className="animate-spin rounded-full h-5 w-5 border-2 border-brand-primary-start border-t-transparent"></div>
                        <span className="font-medium">Loading logs...</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredHistory.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-gray-400 font-medium bg-gray-50/30 block md:table-cell">
                      No return history found.
                    </td>
                  </tr>
                ) : (
                  filteredHistory.map((log) => (
                    <tr key={log.id} className="block md:table-row hover:bg-brand-bg/50 transition-colors border-b border-gray-100 md:border-none last:border-0">
                      <td className="block md:table-cell px-4 py-3 md:px-6 md:py-5 text-gray-500 font-medium flex justify-between md:block items-center">
                        <span className="md:hidden font-semibold text-gray-500">Date:</span>
                        {format(new Date(log.return_date), 'dd MMM yyyy')}
                      </td>
                      <td className="block md:table-cell px-4 py-3 md:px-6 md:py-5 font-bold text-gray-800 flex justify-between md:block items-center">
                         <span className="md:hidden font-semibold text-gray-500">Medicine:</span>
                        {log.medicine_name}
                      </td>
                      <td className="block md:table-cell px-4 py-3 md:px-6 md:py-5 font-mono text-gray-400 text-xs flex justify-between md:block items-center">
                        <span className="md:hidden font-semibold text-gray-500">Batch:</span>
                        {log.batch_no}
                      </td>
                      <td className="block md:table-cell px-4 py-3 md:px-6 md:py-5 text-gray-700 flex justify-between md:block items-center">
                        <span className="md:hidden font-semibold text-gray-500">Qty Returned:</span>
                        <span>{log.quantity_returned_packets} <span className="text-gray-400 text-xs">Packs</span> + {log.quantity_returned_loose} <span className="text-gray-400 text-xs">Loose</span></span>
                      </td>
                      <td className="block md:table-cell px-4 py-3 md:px-6 md:py-5 flex justify-between md:block items-center">
                        <span className="md:hidden font-semibold text-gray-500">Reason:</span>
                        <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-gray-100 text-gray-600 uppercase tracking-wide">
                          {log.reason}
                        </span>
                      </td>
                      <td className="block md:table-cell px-4 py-3 md:px-6 md:py-5 text-right flex justify-between md:block items-center">
                        <span className="md:hidden font-semibold text-gray-500">Action:</span>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDeleteClick(log.id)}
                          className="h-8 w-8 text-gray-400 hover:text-red-500 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Confirmation Modal */}
      <ConfirmationModal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        onConfirm={confirmDelete}
        title="Delete Return Log?"
        message="Are you sure you want to delete this return record? This action cannot be undone."
        confirmText="Delete"
        isDestructive={true}
      />

      {isReturnModalOpen && selectedMedicine && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden ring-1 ring-gray-200">
            <div className="flex items-center justify-between px-8 py-5 border-b border-gray-100 bg-gray-50/80">
              <h3 className="text-xl font-bold text-gray-800">Return Stock</h3>
              <button 
                onClick={() => setIsReturnModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 transition-colors p-1 hover:bg-gray-200/50 rounded-full"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            
            <form onSubmit={handleReturnSubmit} className="p-8 space-y-6">
              {modalError && (
                <div className="p-4 bg-red-50 text-red-600 text-sm font-medium rounded-2xl flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  {modalError}
                </div>
              )}
              <div className="bg-brand-bg p-5 rounded-2xl border border-brand-primary-start/10">
                 <p className="text-base font-bold text-gray-900">{selectedMedicine.name}</p>
                 <div className="flex flex-wrap gap-3 text-xs text-gray-500 mt-2 font-medium">
                    <span className="bg-white px-2 py-1 rounded-md shadow-sm">Batch: {selectedMedicine.batch_no}</span>
                    <span className="bg-white px-2 py-1 rounded-md shadow-sm text-red-500">Expires: {format(new Date(selectedMedicine.expiry_date), 'dd MMM yyyy')}</span>
                    <span className="bg-white px-2 py-1 rounded-md shadow-sm text-blue-600">MRP: ₹{selectedMedicine.mrp}</span>
                    <span className="bg-white px-2 py-1 rounded-md shadow-sm text-green-600">PP: ₹{selectedMedicine.purchase_price}</span>
                 </div>
              </div>

              <div className="grid grid-cols-2 gap-5">
                <Input
                    label="Packets"
                    type="number"
                    min="0"
                    value={returnPackets}
                    onChange={(e) => setReturnPackets(e.target.value)}
                    placeholder="Enter packets"
                />
                
                <Input
                    label="Loose Units"
                    type="number"
                    min="0"
                    value={returnLoose}
                    onChange={(e) => setReturnLoose(e.target.value)}
                    placeholder="Enter loose units"
                />

                 <div className="col-span-2">
                  <Input
                    label="Return Rate (Per Unit)"
                    type="number"
                    min="0"
                    step="0.01"
                    value={returnRate}
                    onChange={(e) => setReturnRate(e.target.value)}
                    placeholder="Enter rate per unit"
                  />
                  {returnRate && (
                      <div className="flex justify-end mt-2">
                          <p className="text-sm font-bold text-green-600 bg-green-50 px-3 py-1 rounded-full">
                              Refund: ₹
                              {(
                                  ((parseInt(returnPackets || '0') * selectedMedicine.units_per_packet) + parseInt(returnLoose || '0')) * parseFloat(returnRate)
                              ).toFixed(2)}
                          </p>
                      </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 ml-1 mb-2">
                  Reason
                </label>
                <div className="relative">
                    <select
                    value={returnReason}
                    onChange={(e) => setReturnReason(e.target.value)}
                    className="w-full appearance-none bg-input-bg border-none rounded-2xl p-4 text-gray-700 focus:ring-2 focus:ring-brand-primary-start/50 outline-none transition-all"
                    >
                    <option value="Expired">Expired</option>
                    <option value="Damaged">Damaged</option>
                    <option value="Recalled">Recalled</option>
                    <option value="Other">Other</option>
                    </select>
                     <div className="absolute inset-y-0 right-0 flex items-center px-4 pointer-events-none text-gray-500">
                        <svg className="w-4 h-4 fill-current" viewBox="0 0 20 20"><path d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" fillRule="evenodd"></path></svg>
                    </div>
                </div>
              </div>

              <div className="flex items-center gap-4 pt-4">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setIsReturnModalOpen(false)}
                  className="flex-1"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  className="flex-1 bg-red-500 hover:bg-red-600 text-white shadow-lg shadow-red-100"
                >
                  Confirm Return
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Returns;
