import { useEffect, useState, Fragment } from 'react';
import { X, Calendar, User, Phone, Stethoscope, FileText, Store } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '../lib/supabase';
import { type Bill, type BillItem, type Profile } from '../types';

interface BillDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  billId: string | null;
}

const BillDetailsModal = ({ isOpen, onClose, billId }: BillDetailsModalProps) => {
  const [bill, setBill] = useState<Bill | null>(null);
  const [items, setItems] = useState<BillItem[]>([]);
  const [shopDetails, setShopDetails] = useState<Profile | null>(null);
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

        // Fetch shop details
        const { data: profileData } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', billData.user_id)
          .single();
        if (profileData) {
          setShopDetails(profileData);
        }

        // Fetch bill items
        const { data: itemsData, error: itemsError } = await supabase
          .from('bill_items')
          .select('*, medicines(tabs_per_strip)')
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

  const calculateHsnSummary = () => {
    const summary: {
      [hsn: string]: {
        taxableValue: number;
        gstRate: number;
        gstAmount: number;
        cgstAmount: number;
        sgstAmount: number;
      }
    } = {};

    items.forEach((item: any) => {
      const hsn = item.hsn_code || 'N/A';
      const rate = item.gst_rate || 12;
      const total = (item.quantity / (item.medicines?.tabs_per_strip || 10)) * item.selling_price;
      const tax = item.gst_amount || 0;
      const base = total - tax;

      if (!summary[hsn]) {
        summary[hsn] = {
          taxableValue: 0,
          gstRate: rate,
          gstAmount: 0,
          cgstAmount: 0,
          sgstAmount: 0
        };
      }

      summary[hsn].taxableValue += base;
      summary[hsn].gstAmount += tax;
      summary[hsn].cgstAmount += tax / 2;
      summary[hsn].sgstAmount += tax / 2;
    });

    return Object.entries(summary).map(([hsn, data]) => ({
      hsn,
      ...data
    }));
  };

  const getGstRateBreakdownFromItems = () => {
    const groups: {
      [rate: number]: {
        taxable: number;
        gst: number;
        cgst: number;
        sgst: number;
      }
    } = {};

    items.forEach((item: any) => {
      const rate = item.gst_rate !== undefined && item.gst_rate !== null ? item.gst_rate : 12;
      const tax = item.gst_amount || 0;
      const total = (item.quantity / (item.medicines?.tabs_per_strip || 10)) * item.selling_price;
      const taxable = total - tax;

      if (!groups[rate]) {
        groups[rate] = { taxable: 0, gst: 0, cgst: 0, sgst: 0 };
      }
      groups[rate].taxable += taxable;
      groups[rate].gst += tax;
      groups[rate].cgst += tax / 2;
      groups[rate].sgst += tax / 2;
    });

    return Object.entries(groups).map(([rateStr, data]) => ({
      rate: Number(rateStr),
      ...data
    })).sort((a, b) => a.rate - b.rate);
  };

  const formatQuantity = (item: BillItem) => {
    // Fallback to plain quantity for legacy records
    if (item.pack === undefined && item.strip === undefined && item.tabs === undefined) {
      return item.quantity;
    }
    const parts = [];
    if (item.pack && item.pack > 0) parts.push(`${item.pack}P`);
    if (item.strip && item.strip > 0) parts.push(`${item.strip}S`);
    if (item.tabs && item.tabs > 0) parts.push(`${item.tabs}T`);
    
    // For completely zero cases (shouldn't happen, but just in case)
    if (parts.length === 0) return '0';
    return parts.join(' ');
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary-start/10 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          .print-area, .print-area * {
            visibility: visible;
          }
          .print-area {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            border: none !important;
            box-shadow: none !important;
            max-height: none !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>
      <div className="bg-white rounded-3xl shadow-soft w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh] border border-white/50 print-area">
        {/* Header */}
        <div className="flex items-start justify-between px-4 py-4 md:px-6 md:py-6 border-b border-gray-100 bg-white gap-4 no-print">
          <div className="flex items-start gap-3 md:gap-4">
            <div className="bg-brand-primary-start/10 p-2 md:p-3 rounded-2xl shrink-0 mt-1">
              <FileText className="h-5 w-5 md:h-6 md:w-6 text-brand-primary-start" />
            </div>
            <div>
              <h2 className="text-lg md:text-xl font-bold text-gray-800 leading-tight">
                {bill?.is_gst ? 'Tax Invoice' : 'Retail Invoice'}
              </h2>
              <div className="flex flex-wrap gap-2 items-center mt-1">
                 {bill && <p className="text-xs md:text-sm text-gray-500 font-medium font-mono">#{bill.invoice_number || bill.id.slice(0, 8)}</p>}
                  {(shopDetails?.dl_number || bill?.seller_dl_number) && (
                    <span className="text-[10px] font-bold text-brand-primary-start bg-brand-primary-start/5 px-2 py-0.5 rounded-full border border-brand-primary-start/10">
                      DL: {shopDetails?.dl_number || bill?.seller_dl_number}
                    </span>
                  )}
                  {bill?.is_gst && (shopDetails?.gstin || bill?.seller_gstin) && (
                    <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-100">
                      GSTIN: {shopDetails?.gstin || bill?.seller_gstin}
                    </span>
                  )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => window.print()}
              className="px-3 py-1.5 bg-brand-primary-start text-white text-xs font-bold rounded-xl shadow-md hover:bg-brand-primary-start/90 transition-all flex items-center gap-1.5"
            >
              Print Bill
            </button>
            <button
              onClick={onClose}
              className="p-1 md:p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-full transition-colors -mr-2 md:mr-0"
            >
              <X className="h-5 w-5 md:h-6 md:w-6" />
            </button>
          </div>
        </div>

        {/* Printable Header (Visible only when printing) */}
        <div className="hidden print:block px-6 py-6 border-b border-gray-100 bg-white">
          <div className="flex justify-between items-start">
            <div>
              <h2 className="text-2xl font-extrabold text-brand-primary-start">{shopDetails?.shop_name || 'Stocky Pharmacy'}</h2>
              <p className="text-xs text-gray-500 mt-1">{shopDetails?.address || (shopDetails ? '' : '123 Health Ave, Chemist Bazaar')}</p>
              {shopDetails?.address_line_2 && <p className="text-xs text-gray-500">{shopDetails.address_line_2}</p>}
              <p className="text-xs text-gray-500">
                {[
                  shopDetails?.city || (shopDetails ? '' : 'Mumbai'),
                  shopDetails?.state || (shopDetails ? '' : 'Maharashtra'),
                  (shopDetails?.pincode || !shopDetails) ? `PIN-${shopDetails?.pincode || '400001'}` : ''
                ].filter(Boolean).join(', ')}
              </p>
              <p className="text-xs text-gray-500">Phone: {shopDetails?.phone || (shopDetails ? '' : '+91 98765 43210')}</p>
            </div>
            <div className="text-right">
              <h2 className="text-xl font-bold text-gray-800">
                {bill?.is_gst ? 'TAX INVOICE' : 'RETAIL INVOICE'}
              </h2>
              <div className="mt-2 text-xs text-gray-500 space-y-0.5">
                <p className="font-mono font-bold">Invoice #: {bill?.invoice_number || bill?.id.slice(0, 8)}</p>
                <p>Date: {bill && format(new Date(bill.created_at), 'dd-MMM-yyyy')}</p>
                {(shopDetails?.dl_number || bill?.seller_dl_number) && <p>DL No: {shopDetails?.dl_number || bill?.seller_dl_number}</p>}
                {bill?.is_gst && (shopDetails?.gstin || bill?.seller_gstin) && <p className="font-bold">GSTIN: {shopDetails?.gstin || bill?.seller_gstin}</p>}
              </div>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 md:p-8 custom-scrollbar">
          {loading ? (
            <div className="flex items-center justify-center h-40">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-primary-start"></div>
            </div>
          ) : bill ? (
            <div className="space-y-8">
              {/* Meta Info */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-brand-bg/30 p-5 rounded-2xl border border-brand-primary-start/5">
                {/* Shop Details */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-brand-primary-start font-medium">
                    <Store className="h-4 w-4" />
                    <span className="text-xs uppercase tracking-wider">Shop Details (Seller)</span>
                  </div>
                  <div className="pl-6 space-y-1">
                    <p className="font-bold text-gray-800 text-lg">{shopDetails?.shop_name || 'Stocky Pharmacy'}</p>
                    <p className="text-xs text-gray-600 font-medium">
                      Address: {shopDetails?.address || (shopDetails ? '' : '123 Health Ave, Chemist Bazaar')}
                    </p>
                    {shopDetails?.address_line_2 && (
                      <p className="text-xs text-gray-600 font-medium">{shopDetails.address_line_2}</p>
                    )}
                    <p className="text-xs text-gray-500 font-medium">
                      {[
                        shopDetails?.city || (shopDetails ? '' : 'Mumbai'),
                        shopDetails?.state || (shopDetails ? '' : 'Maharashtra'),
                        (shopDetails?.pincode || !shopDetails) ? `PIN-${shopDetails?.pincode || '400001'}` : ''
                      ].filter(Boolean).join(', ')}
                    </p>
                    <p className="text-xs text-gray-500 font-medium">
                      Phone: {shopDetails?.phone || '+91 98765 43210'}
                    </p>
                    {bill.seller_dl_number && (
                      <p className="text-xs text-brand-primary-start font-bold">DL No: {bill.seller_dl_number}</p>
                    )}
                    {bill.is_gst && bill.seller_gstin && (
                      <p className="text-xs text-emerald-600 font-bold">GSTIN: {bill.seller_gstin}</p>
                    )}
                  </div>
                </div>

                {/* Customer Details */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-brand-primary-start font-medium">
                    <User className="h-4 w-4" />
                    <span className="text-xs uppercase tracking-wider">Customer Details (Recipient)</span>
                  </div>
                  <div className="pl-6 space-y-1">
                    <p className="font-bold text-gray-800 text-lg">{bill.customer_name}</p>
                    {bill.customer_phone && (
                      <div className="flex items-center gap-1.5 text-xs text-gray-500 font-medium">
                        <Phone className="h-3 w-3" />
                        <span>{bill.customer_phone}</span>
                      </div>
                    )}
                    {bill.customer_address && (
                      <p className="text-xs text-gray-600 font-medium">Address: {bill.customer_address}</p>
                    )}
                    {bill.is_gst && bill.customer_gstin && (
                      <p className="text-xs text-emerald-600 font-bold">GSTIN: {bill.customer_gstin}</p>
                    )}
                  </div>
                </div>
                
                {/* Date & Time */}
                <div className="space-y-3 pt-4 border-t border-brand-primary-start/10">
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

                {/* Reference Details */}
                <div className="space-y-3 pt-4 border-t border-brand-primary-start/10">
                  <div className="flex items-center gap-2 text-brand-primary-start font-medium">
                    <Stethoscope className="h-4 w-4" />
                    <span className="text-xs uppercase tracking-wider">Invoice Info</span>
                  </div>
                  <div className="pl-6 space-y-1">
                    <p className="text-xs text-gray-600 font-bold">
                      Payment Mode: <span className="text-gray-800">{bill.payment_mode || 'Cash'}</span>
                    </p>
                    {bill.doctor_name && (
                      <p className="text-xs text-gray-600 font-bold">
                        Ref. Doctor: <span className="text-gray-800">{bill.doctor_name}</span>
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Items Table */}
              <div>
                <h3 className="text-sm font-bold text-gray-400 mb-4 uppercase tracking-wider flex items-center gap-2 no-print">
                  <span className="h-px bg-gray-200 flex-1"></span>
                  Items Purchased
                  <span className="h-px bg-gray-200 flex-1"></span>
                </h3>
                <div className="border border-gray-100 rounded-2xl overflow-hidden shadow-sm">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="hidden md:table-header-group bg-gray-50/80 text-gray-500 font-bold border-b border-gray-100">
                        <tr>
                          <th className="px-3 py-1.5 md:py-2.5 whitespace-nowrap text-center">Medicine</th>
                          {bill.is_gst && <th className="px-3 py-1.5 md:py-2.5 whitespace-nowrap text-center">HSN</th>}
                          <th className="px-3 py-1.5 md:py-2.5 text-center whitespace-nowrap">Qty</th>
                          <th className="px-3 py-1.5 md:py-2.5 text-center whitespace-nowrap">Price</th>
                          {bill.is_gst && <th className="px-3 py-1.5 md:py-2.5 text-center whitespace-nowrap">GST Rate</th>}
                          {bill.is_gst && <th className="px-3 py-1.5 md:py-2.5 text-center whitespace-nowrap">GST Amt</th>}
                          {bill.is_gst && <th className="px-3 py-1.5 md:py-2.5 text-center whitespace-nowrap">Taxable Value</th>}
                          <th className="px-3 py-1.5 md:py-2.5 text-center whitespace-nowrap">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50 bg-white block md:table-row-group">
                        {items.map((item: any) => {
                          const itemTotal = (item.quantity / (item.medicines?.tabs_per_strip || 10)) * item.selling_price;
                          return (
                          <tr key={item.id} className="block md:table-row hover:bg-brand-bg/30 transition-colors border-b border-gray-50 md:border-none last:border-0">
                            <td className="block md:table-cell px-3 py-1.5 md:py-2 font-semibold text-gray-800 flex justify-between md:block items-center text-left">
                                <span className="md:hidden text-gray-500 font-medium">Medicine:</span>
                                {item.medicine_name}
                            </td>
                            {bill.is_gst && (
                              <td className="block md:table-cell px-3 py-1.5 md:py-2 text-right text-gray-600 flex justify-between md:block items-center">
                                  <span className="md:hidden text-gray-500 font-medium">HSN:</span>
                                  {item.hsn_code || 'N/A'}
                              </td>
                            )}
                            <td className="block md:table-cell px-3 py-1.5 md:py-2 text-right text-gray-600 font-medium flex justify-between md:block items-center">
                                <span className="md:hidden text-gray-500 font-medium">Qty:</span>
                                {formatQuantity(item)}
                            </td>
                            <td className="block md:table-cell px-3 py-1.5 md:py-2 text-right text-gray-600 flex justify-between md:block items-center">
                                <span className="md:hidden text-gray-500 font-medium">Price:</span>
                                ₹{item.selling_price}
                            </td>
                            {bill.is_gst && (
                              <td className="block md:table-cell px-3 py-1.5 md:py-2 text-right text-gray-600 flex justify-between md:block items-center">
                                  <span className="md:hidden text-gray-500 font-medium">GST Rate:</span>
                                  {item.gst_rate !== undefined ? `${item.gst_rate}%` : '12%'}
                              </td>
                            )}
                            {bill.is_gst && (
                              <td className="block md:table-cell px-3 py-1.5 md:py-2 text-right text-gray-600 flex justify-between md:block items-center font-mono">
                                  <span className="md:hidden text-gray-500 font-medium">GST Amt:</span>
                                  ₹{(item.gst_amount || 0).toFixed(2)}
                              </td>
                            )}
                            {bill.is_gst && (
                              <td className="block md:table-cell px-3 py-1.5 md:py-2 text-right text-gray-600 flex justify-between md:block items-center">
                                  <span className="md:hidden text-gray-500 font-medium">Taxable Val:</span>
                                  ₹{(itemTotal - (item.gst_amount || 0)).toFixed(2)}
                              </td>
                            )}
                            <td className="block md:table-cell px-3 py-1.5 md:py-2 text-right font-bold text-gray-800 flex justify-between md:block items-center bg-gray-50/50 md:bg-transparent rounded-lg md:rounded-none m-1.5 md:m-0 p-2 md:p-2.5">
                               <span className="md:hidden text-gray-600 font-bold">Total:</span>
                               ₹{itemTotal.toFixed(2)}
                            </td>
                          </tr>
                        )})}
                      </tbody>
                      <tfoot className="bg-brand-bg/20 border-t border-gray-100 block md:table-footer-group">
                        {bill.is_gst && bill.total_gst ? (
                          <>
                            <tr className="block md:table-row flex justify-between items-center px-3 py-1 md:p-0">
                              <td colSpan={bill.is_gst ? 7 : 3} className="block md:table-cell md:px-3 md:py-1.5 text-left md:text-right font-medium text-gray-500 text-xs">Taxable Value (Excl. Tax)</td>
                              <td className="block md:table-cell md:px-3 md:py-1.5 text-right font-bold text-gray-700 text-xs">
                                ₹{(bill.total_amount - bill.total_gst).toFixed(2)}
                              </td>
                            </tr>
                            {getGstRateBreakdownFromItems().map((group) => (
                              <Fragment key={group.rate}>
                                <tr className="block md:table-row flex justify-between items-center px-3 py-0.5 md:p-0">
                                  <td colSpan={bill.is_gst ? 7 : 3} className="block md:table-cell md:px-3 md:py-0.5 text-left md:text-right font-medium text-gray-400 text-[11px]">
                                    CGST ({(group.rate / 2).toFixed(1)}%)
                                  </td>
                                  <td className="block md:table-cell md:px-3 md:py-0.5 text-right text-gray-500 text-[11px]">
                                    ₹{group.cgst.toFixed(2)}
                                  </td>
                                </tr>
                                <tr className="block md:table-row flex justify-between items-center px-3 py-0.5 md:p-0">
                                  <td colSpan={bill.is_gst ? 7 : 3} className="block md:table-cell md:px-3 md:py-0.5 text-left md:text-right font-medium text-gray-400 text-[11px]">
                                    SGST ({(group.rate / 2).toFixed(1)}%)
                                  </td>
                                  <td className="block md:table-cell md:px-3 md:py-0.5 text-right text-gray-500 text-[11px]">
                                    ₹{group.sgst.toFixed(2)}
                                  </td>
                                </tr>
                              </Fragment>
                            ))}
                            <tr className="block md:table-row flex justify-between items-center px-3 py-1 md:p-0 border-b border-gray-100">
                              <td colSpan={bill.is_gst ? 7 : 3} className="block md:table-cell md:px-3 md:py-1.5 text-left md:text-right font-semibold text-gray-600 text-xs">Total GST</td>
                              <td className="block md:table-cell md:px-3 md:py-1.5 text-right font-bold text-gray-700 text-xs">
                                ₹{bill.total_gst.toFixed(2)}
                              </td>
                            </tr>
                          </>
                        ) : null}
                        <tr className="block md:table-row flex justify-between items-center px-3 py-2 md:p-0">
                          <td colSpan={bill.is_gst ? 7 : 3} className="block md:table-cell md:px-3 md:py-2.5 text-left md:text-right font-bold text-gray-600 uppercase text-xs tracking-wider">Grand Total</td>
                          <td className="block md:table-cell md:px-3 md:py-2.5 text-right font-black text-brand-primary-start text-xl">
                            ₹{bill.total_amount.toFixed(2)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>

                {/* GST Tax Summary Table */}
                {bill.is_gst && items.length > 0 && (
                  <div className="mt-6">
                    <h4 className="text-xs font-bold text-gray-400 mb-2 uppercase tracking-wider">GST Tax Summary</h4>
                    <div className="border border-gray-100 rounded-xl overflow-hidden bg-gray-50/50">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-gray-100 text-gray-500 font-bold border-b border-gray-200">
                          <tr>
                            <th className="px-2.5 py-1 text-center">HSN / SAC</th>
                            <th className="px-2.5 py-1 text-center">Taxable Value</th>
                            <th className="px-2.5 py-1 text-center">CGST Rate</th>
                            <th className="px-2.5 py-1 text-center">CGST Amt</th>
                            <th className="px-2.5 py-1 text-center">SGST Rate</th>
                            <th className="px-2.5 py-1 text-center">SGST Amt</th>
                            <th className="px-2.5 py-1 text-center">Total Tax</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 bg-white">
                          {calculateHsnSummary().map((row, idx) => (
                            <tr key={idx} className="hover:bg-gray-50/30">
                              <td className="px-2.5 py-1 font-mono font-bold text-gray-700">{row.hsn}</td>
                              <td className="px-2.5 py-1 text-right">₹{row.taxableValue.toFixed(2)}</td>
                              <td className="px-2.5 py-1 text-right">{(row.gstRate / 2).toFixed(1)}%</td>
                              <td className="px-2.5 py-1 text-right">₹{row.cgstAmount.toFixed(2)}</td>
                              <td className="px-2.5 py-1 text-right">{(row.gstRate / 2).toFixed(1)}%</td>
                              <td className="px-2.5 py-1 text-right">₹{row.sgstAmount.toFixed(2)}</td>
                              <td className="px-2.5 py-1 text-right font-semibold text-gray-800">₹{row.gstAmount.toFixed(2)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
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
