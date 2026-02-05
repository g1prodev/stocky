import { useEffect, useState } from 'react';
import { X, Calendar, User, Phone, Stethoscope, FileText } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '../lib/supabase';
import { type Bill, type BillItem } from '../types';

interface BillDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  billId: string | null;
}

const BillDetailsModal = ({ isOpen, onClose, billId }: BillDetailsModalProps) => {
  const [bill, setBill] = useState<Bill | null>(null);
  const [items, setItems] = useState<BillItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const fetchBillDetails = async () => {
      if (!billId || !isOpen) return;

      setLoading(true);
      try {
        // Fetch bill details
        const { data: billData, error: billError } = await supabase
          .from('bills')
          .select('*')
          .eq('id', billId)
          .single();

        if (billError) throw billError;
        setBill(billData);

        // Fetch bill items
        const { data: itemsData, error: itemsError } = await supabase
          .from('bill_items')
          .select('*')
          .eq('bill_id', billId);

        if (itemsError) throw itemsError;
        setItems(itemsData || []);
      } catch (error) {
        // console.error('Error fetching bill details:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchBillDetails();
  }, [billId, isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary-start/10 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl shadow-soft w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh] border border-white/50">
        {/* Header */}
        <div className="flex items-start justify-between px-4 py-4 md:px-6 md:py-6 border-b border-gray-100 bg-white gap-4">
          <div className="flex items-start gap-3 md:gap-4">
            <div className="bg-brand-primary-start/10 p-2 md:p-3 rounded-2xl shrink-0 mt-1">
              <FileText className="h-5 w-5 md:h-6 md:w-6 text-brand-primary-start" />
            </div>
            <div>
              <h2 className="text-lg md:text-xl font-bold text-gray-800 leading-tight">Bill Details</h2>
              <div className="flex flex-wrap gap-2 items-center mt-1">
                 {bill && <p className="text-xs md:text-sm text-gray-500 font-medium font-mono">#{bill.invoice_number || bill.id.slice(0, 8)}</p>}
                 {bill?.seller_dl_number && (
                   <span className="text-[10px] font-bold text-brand-primary-start bg-brand-primary-start/5 px-2 py-0.5 rounded-full border border-brand-primary-start/10">
                     DL: {bill.seller_dl_number}
                   </span>
                 )}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 md:p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-full transition-colors shrink-0 -mr-2 md:mr-0"
          >
            <X className="h-5 w-5 md:h-6 md:w-6" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 md:p-8 custom-scrollbar">
          {loading ? (
            <div className="flex items-center justify-center h-40">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-primary-start"></div>
            </div>
          ) : bill ? (
            <div className="space-y-8">
              {/* Meta Info */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6 bg-brand-bg/30 p-5 rounded-2xl border border-brand-primary-start/5">
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-brand-primary-start font-medium">
                    <User className="h-4 w-4" />
                    <span className="text-xs uppercase tracking-wider">Customer</span>
                  </div>
                  <div className="pl-6">
                    <p className="font-bold text-gray-800 text-lg">{bill.customer_name}</p>
                    {bill.customer_phone && (
                      <div className="flex items-center gap-2 mt-1 text-sm text-gray-500 font-medium">
                        <Phone className="h-3 w-3" />
                        <span>{bill.customer_phone}</span>
                      </div>
                    )}
                  </div>
                </div>
                
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-brand-primary-start font-medium">
                    <Calendar className="h-4 w-4" />
                    <span className="text-xs uppercase tracking-wider">Date & Time</span>
                  </div>
                  <div className="pl-6">
                    <p className="font-bold text-gray-800">
                      {format(new Date(bill.created_at), 'dd MMMM yyyy')}
                    </p>
                    <p className="text-sm text-gray-500 font-medium">
                      {format(new Date(bill.created_at), 'hh:mm a')}
                    </p>
                  </div>
                </div>

                {bill.doctor_name && (
                  <div className="col-span-1 md:col-span-2 space-y-2 pt-4 border-t border-brand-primary-start/10 mt-2">
                    <div className="flex items-center gap-2 text-brand-primary-start font-medium">
                      <Stethoscope className="h-4 w-4" />
                      <span className="text-xs uppercase tracking-wider">Ref. Doctor</span>
                    </div>
                    <p className="font-bold text-gray-800 pl-6">{bill.doctor_name}</p>
                  </div>
                )}
              </div>

              {/* Items Table */}
              <div>
                <h3 className="text-sm font-bold text-gray-400 mb-4 uppercase tracking-wider flex items-center gap-2">
                  <span className="h-px bg-gray-200 flex-1"></span>
                  Items Purchased
                  <span className="h-px bg-gray-200 flex-1"></span>
                </h3>
                <div className="border border-gray-100 rounded-2xl overflow-hidden shadow-sm">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="hidden md:table-header-group bg-gray-50/80 text-gray-500 font-bold border-b border-gray-100">
                        <tr>
                          <th className="px-5 py-4 whitespace-nowrap">Medicine</th>
                          <th className="px-5 py-4 text-right whitespace-nowrap">Qty</th>
                          <th className="px-5 py-4 text-right whitespace-nowrap">Price</th>
                          <th className="px-5 py-4 text-right whitespace-nowrap">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50 bg-white block md:table-row-group">
                        {items.map((item) => (
                          <tr key={item.id} className="block md:table-row hover:bg-brand-bg/30 transition-colors border-b border-gray-50 md:border-none last:border-0">
                            <td className="block md:table-cell px-5 py-3 md:py-4 font-semibold text-gray-800 flex justify-between md:block items-center">
                                <span className="md:hidden text-gray-500 font-medium">Medicine:</span>
                                {item.medicine_name}
                            </td>
                            <td className="block md:table-cell px-5 py-3 md:py-4 text-right text-gray-600 font-medium flex justify-between md:block items-center">
                                <span className="md:hidden text-gray-500 font-medium">Qty:</span>
                                {item.quantity}
                            </td>
                            <td className="block md:table-cell px-5 py-3 md:py-4 text-right text-gray-600 flex justify-between md:block items-center">
                                <span className="md:hidden text-gray-500 font-medium">Price:</span>
                                ₹{item.selling_price}
                            </td>
                            <td className="block md:table-cell px-5 py-3 md:py-4 text-right font-bold text-gray-800 flex justify-between md:block items-center bg-gray-50/50 md:bg-transparent rounded-lg md:rounded-none m-2 md:m-0 p-3 md:p-4">
                               <span className="md:hidden text-gray-600 font-bold">Item Total:</span>
                              ₹{(item.quantity * item.selling_price).toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-brand-bg/20 border-t border-gray-100 block md:table-footer-group">
                        <tr className="block md:table-row flex justify-between items-center px-5 py-4 md:p-0">
                          <td colSpan={3} className="block md:table-cell md:px-5 md:py-4 text-left md:text-right font-bold text-gray-600 uppercase text-xs tracking-wider">Grand Total</td>
                          <td className="block md:table-cell md:px-5 md:py-4 text-right font-black text-brand-primary-start text-xl">
                            ₹{bill.total_amount.toFixed(2)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center py-12 text-gray-500">
              Bill not found.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default BillDetailsModal;
