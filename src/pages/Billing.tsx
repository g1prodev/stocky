import { useState, useEffect, Fragment } from 'react';
import { format } from 'date-fns';
import { Search, Trash2, ShoppingCart, Save, Plus, Loader2, User, Phone, Stethoscope, CreditCard, AlertCircle, Receipt, MapPin, Barcode } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Medicine, CartItem } from '../types';
import { cn, handleFormError } from '../lib/utils';
// import { getNewInvoiceNumber } from '../lib/billUtils';
import SuccessModal from '../components/SuccessModal';
import { triggerLowStockAlert } from '../lib/notificationUtils';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';

const Billing = () => {
  // --- State ---
  // Customer Details
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [sellerDLNumber, setSellerDLNumber] = useState<string | null>(null);
  const [sellerGstin, setSellerGstin] = useState<string | null>(null);
  const [shopName, setShopName] = useState<string>('');
  const [isGstEnabled, setIsGstEnabled] = useState(false);
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerGstin, setCustomerGstin] = useState('');
  const [customerPan, setCustomerPan] = useState('');
  const [errors, setErrors] = useState<{customerName?: string, phone?: string}>({});

  // Search & Inventory
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<Medicine[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Cart
  const [cart, setCart] = useState<CartItem[]>([]);
  
  // Checkout
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);
  const [grandTotal, setGrandTotal] = useState(0);
  const [lowStockThreshold, setLowStockThreshold] = useState(10);
  const [globalDiscount, setGlobalDiscount] = useState<number | ''>('');

  // Success Modal
  const [successModal, setSuccessModal] = useState<{isOpen: boolean, title: string, message: string}>({
      isOpen: false,
      title: '',
      message: ''
  });

  // --- Draft Bill Logic (Local Storage) ---
  useEffect(() => {
    const savedBill = localStorage.getItem('stocky_draft_bill');
    if (savedBill) {
      try {
        const parsed = JSON.parse(savedBill);
        if (parsed.customerName) setCustomerName(parsed.customerName);
        if (parsed.phone) setPhone(parsed.phone);
        if (parsed.doctorName) setDoctorName(parsed.doctorName);
        if (parsed.paymentMode) setPaymentMode(parsed.paymentMode);
        if (parsed.customerAddress) setCustomerAddress(parsed.customerAddress);
        if (parsed.customerGstin) setCustomerGstin(parsed.customerGstin);
        if (parsed.customerPan) setCustomerPan(parsed.customerPan);
        if (parsed.cart) setCart(parsed.cart);
      } catch (e) {
        console.error('Failed to parse draft bill', e);
      }
    }
  }, []);

  useEffect(() => {
    // Only save if there's actually some data
    if (customerName || phone || doctorName || customerAddress || customerGstin || cart.length > 0) {
      const draftBill = {
        customerName,
        phone,
        doctorName,
        paymentMode,
        customerAddress,
        customerGstin,
        customerPan,
        cart,
      };
      localStorage.setItem('stocky_draft_bill', JSON.stringify(draftBill));
    } else {
       // if completely empty, might as well clear it so we don't save empty state
       localStorage.removeItem('stocky_draft_bill');
    }
  }, [customerName, phone, doctorName, paymentMode, customerAddress, customerGstin, customerPan, cart]);

  // --- Search Logic ---
  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      if (searchTerm.trim()) {
        searchMedicines();
      } else {
        setSearchResults([]);
      }
    }, 500);

    return () => clearTimeout(delayDebounceFn);
  }, [searchTerm]);

  // Fetch Seller Profile (DL Number & GSTIN)
  useEffect(() => {
    const fetchProfile = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data } = await supabase
          .from('profiles')
          .select('dl_number, low_stock_threshold, gstin, shop_name')
          .eq('id', user.id)
          .single();
        if (data) {
          if (data.dl_number) setSellerDLNumber(data.dl_number);
          if (data.low_stock_threshold) setLowStockThreshold(data.low_stock_threshold);
          if (data.shop_name) setShopName(data.shop_name);
          if (data.gstin) {
            setSellerGstin(data.gstin);
            setIsGstEnabled(true);
          } else {
            setIsGstEnabled(false);
          }
        }
      }
    };
    fetchProfile();
  }, []);

  // Update Grand Total whenever cart changes
  useEffect(() => {
    setGrandTotal(calculateTotal());
  }, [cart]);

  const searchMedicines = async () => {
    setIsSearching(true);
    const { data, error } = await supabase
      .from('medicines')
      .select('*')
      .or(`name.ilike.%${searchTerm}%,composition.ilike.%${searchTerm}%,batch_no.ilike.%${searchTerm}%`)
      .or('stock_packets.gt.0,stock_loose.gt.0')
      .gt('expiry_date', new Date().toISOString().split('T')[0]) 
      .limit(50);
      
    if (error) {
        // console.error(error);
    } else if (data) {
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

      const sortedData = [...data].sort((a, b) => {
        const scoreA = getSearchScore(a, searchTerm);
        const scoreB = getSearchScore(b, searchTerm);
        if (scoreA !== scoreB) {
          return scoreA - scoreB;
        }
        return (a.name || '').localeCompare(b.name || '');
      });

      setSearchResults(sortedData.slice(0, 20));
    } else {
      setSearchResults([]);
    }
    setIsSearching(false);
  };

  // --- Cart Logic ---
  const addToCart = (medicine: Medicine) => {
    const existingItem = cart.find(item => item.id === medicine.id);
    
    // Check stock
    const currentTabsInCart = existingItem ? existingItem.cartQuantity : 0;
    const tabsPerStrip = medicine.tabs_per_strip || 10;
    
    if (currentTabsInCart + tabsPerStrip > getTotalStock(medicine)) {
         setMessage({ type: 'error', text: `Insufficient stock for ${medicine.name}` });
         setTimeout(() => setMessage(null), 3000);
         return;
    }

    if (existingItem) {
      setCart(cart.map(item => {
        if (item.id === medicine.id) {
          if (item.quantity_type === 'Unit') {
            const newBoxes = (item.cartBoxes || 0) + 1;
            return { ...item, cartBoxes: newBoxes, cartQuantity: item.cartQuantity + 1 };
          } else {
            const newStrips = (item.cartStrips || 0) + 1;
            const newTabs = item.cartQuantity + tabsPerStrip;
            return { ...item, cartStrips: newStrips, cartQuantity: newTabs };
          }
        }
        return item;
      }));
    } else {
      const initialDiscount = globalDiscount === '' ? 0 : globalDiscount;
      const initialSellingPrice = Number((medicine.mrp * (1 - initialDiscount / 100)).toFixed(2));
      const isUnit = medicine.quantity_type === 'Unit';
      setCart([...cart, { 
        ...medicine, 
        cartBoxes: isUnit ? 1 : 0,
        cartStrips: isUnit ? 0 : 1,
        cartTabs: 0,
        cartQuantity: tabsPerStrip, 
        sellingPrice: initialSellingPrice,
        discountPercent: initialDiscount,
        gst_rate: medicine.gst_rate !== undefined && medicine.gst_rate !== null ? medicine.gst_rate : 12,
        hsn_code: medicine.hsn_code || ''
      }]); 
    }
    setSearchTerm(''); // Clear search
    setSearchResults([]); 
  };

  const removeFromCart = (id: string) => {
    setCart(cart.filter(item => item.id !== id));
  };

  const updateCartItem = (id: string, field: 'cartBoxes' | 'cartStrips' | 'cartTabs' | 'sellingPrice' | 'discountPercent', value: number) => {
    if (value < 0 && field !== 'discountPercent') return;
    if (value < 0 && field === 'discountPercent') value = 0;
    
    setCart(cart.map(item => {
        if (item.id === id) {
            if (field === 'discountPercent') {
                const sellingPrice = Number((item.mrp * (1 - value / 100)).toFixed(2));
                return { ...item, discountPercent: value, sellingPrice };
            }
            if (field === 'sellingPrice') {
                const discountPercent = item.mrp ? Number(((1 - value / item.mrp) * 100).toFixed(2)) : 0;
                return { ...item, sellingPrice: value, discountPercent };
            }
            
            const updatedItem = { ...item, [field]: value };
            const stripsPerBox = updatedItem.units_per_packet || 10;
            const tabsPerStrip = updatedItem.tabs_per_strip || 10;
            
            updatedItem.cartQuantity = ((updatedItem.cartBoxes || 0) * stripsPerBox * tabsPerStrip) + ((updatedItem.cartStrips || 0) * tabsPerStrip) + (updatedItem.cartTabs || 0);
            
            return updatedItem;
        }
        return item;
    }));
  };

  const handleGlobalDiscountChange = (val: string) => {
    const discount = val === '' ? 0 : parseFloat(val);
    setGlobalDiscount(val === '' ? '' : discount);
    
    setCart(prevCart => prevCart.map(item => {
        const sellingPrice = Number((item.mrp * (1 - discount / 100)).toFixed(2));
        return { ...item, discountPercent: discount, sellingPrice };
    }));
  };

  const calculateTotal = () => {
    return cart.reduce((total, item) => total + (item.sellingPrice * (item.cartQuantity / (item.tabs_per_strip || 10))), 0);
  };

  const calculateGstDetails = () => {
    if (!isGstEnabled) {
      return {
        totalGst: 0,
        cgst: 0,
        sgst: 0,
        taxableAmount: grandTotal
      };
    }
    
    let totalGst = 0;
    cart.forEach(item => {
      const rate = item.gst_rate !== undefined && item.gst_rate !== null ? item.gst_rate : 12;
      const itemTotal = item.sellingPrice * (item.cartQuantity / (item.tabs_per_strip || 10));
      // Inclusive GST formula: GST = Total - Total / (1 + Rate/100)
      const gst = itemTotal - (itemTotal / (1 + rate / 100));
      totalGst += gst;
    });
    
    return {
      totalGst: totalGst,
      cgst: totalGst / 2,
      sgst: totalGst / 2,
      taxableAmount: grandTotal - totalGst
    };
  };

  const getGstRateBreakdown = () => {
    const groups: {
      [rate: number]: {
        taxable: number;
        gst: number;
        cgst: number;
        sgst: number;
      }
    } = {};

    cart.forEach(item => {
      const rate = item.gst_rate !== undefined && item.gst_rate !== null ? item.gst_rate : 12;
      const itemTotal = item.sellingPrice * (item.cartQuantity / (item.tabs_per_strip || 10));
      const gst = itemTotal - (itemTotal / (1 + rate / 100));
      const taxable = itemTotal - gst;

      if (!groups[rate]) {
        groups[rate] = { taxable: 0, gst: 0, cgst: 0, sgst: 0 };
      }
      groups[rate].taxable += taxable;
      groups[rate].gst += gst;
      groups[rate].cgst += gst / 2;
      groups[rate].sgst += gst / 2;
    });

    return Object.entries(groups).map(([rateStr, data]) => ({
      rate: Number(rateStr),
      ...data
    })).sort((a, b) => a.rate - b.rate);
  };

  // --- Submit Bill ---
  const handleSaveBill = async () => {
    // Validation
    const newErrors: {customerName?: string, phone?: string} = {};
    if (!customerName.trim()) newErrors.customerName = "Customer Name is required";
    else if (!/^[A-Za-z\s]+$/.test(customerName)) newErrors.customerName = "Name must contain letters only";

    if (!phone.trim()) newErrors.phone = "Phone Number is required";
    
    if (Object.keys(newErrors).length > 0) {
        setErrors(newErrors);
        handleFormError(newErrors);
        return;
    }

    if (cart.length === 0) {
      setMessage({ type: 'error', text: "Cart is empty!" });
      setTimeout(() => setMessage(null), 3000);
      return;
    }

    setIsSubmitting(true);
    setMessage(null);

    try {
      // Hybrid Approach: server gives sequence, client formats with local time
      const now = new Date();
      // 1. Get Date Key for DB (YYYY-MM-01 to reset sequence monthly)
      const dateKey = format(now, 'yyyy-MM-01');
      
      // 2. call RPC to get next sequence integer
      const { data: sequence, error: seqError } = await supabase.rpc('get_next_invoice_sequence', { 
        date_input: dateKey,
        p_is_gst: isGstEnabled
      });

      if (seqError) throw new Error("Failed to get invoice sequence: " + seqError.message);
      if (sequence === null || sequence === undefined) throw new Error("No sequence returned from server");

      // 3. Format locally: [SHOP_INITIALS]-MMYY-[4-DIGIT-SEQ]
      const monthYearStr = format(now, 'MMyy');
      const seqStr = sequence.toString().padStart(4, '0');
      const initials = shopName.trim().split(/\s+/).map(w => w[0]?.toUpperCase() || '').join('').substring(0, 5) || 'INV';
      
      const invoiceNumber = isGstEnabled 
        ? `${initials}-1-${monthYearStr}-${seqStr}` 
        : `${initials}-${monthYearStr}-${seqStr}`;

      const totalProfit = cart.reduce((acc, item) => acc + ((item.sellingPrice - item.purchase_price) * (item.cartQuantity / (item.tabs_per_strip || 10))), 0);
      const gstDetails = calculateGstDetails();
      
      const mappedItems = cart.map(item => {
        const rate = isGstEnabled ? (item.gst_rate !== undefined && item.gst_rate !== null ? item.gst_rate : 12) : 0;
        const itemTotal = item.sellingPrice * (item.cartQuantity / (item.tabs_per_strip || 10));
        const amount = isGstEnabled ? (itemTotal - (itemTotal / (1 + rate / 100))) : 0;
        return {
          ...item,
          gst_rate: rate,
          gst_amount: amount,
          hsn_code: item.hsn_code || null
        };
      });

      const { error } = await supabase.rpc('create_bill_transaction', {
        p_customer_name: customerName,
        p_customer_phone: phone,
        p_doctor_name: doctorName,
        p_total_amount: calculateTotal(),
        p_total_profit: totalProfit,
        p_payment_mode: paymentMode,
        p_items: mappedItems,
        p_invoice_number: invoiceNumber,
        p_seller_dl_number: sellerDLNumber,
        p_total_gst: gstDetails.totalGst,
        p_seller_gstin: sellerGstin,
        p_is_gst: isGstEnabled,
        p_customer_address: customerAddress || null,
        p_customer_gstin: customerGstin || null,
        p_customer_pan: customerPan || null
      });

      if (error) throw error;

      // Success
      setSuccessModal({
          isOpen: true,
          title: 'Bill Saved!',
          message: `Invoice #${invoiceNumber} generated successfully.`
      });

      cart.forEach(item => {
         const remainingTabs = getTotalStock(item) - item.cartQuantity;
         const stripsPerBox = item.units_per_packet && item.units_per_packet > 0 ? item.units_per_packet : 10;
         const tabsPerStrip = item.tabs_per_strip || 10;
         const remainingBoxes = Math.floor(remainingTabs / (stripsPerBox * tabsPerStrip));

         if (remainingBoxes <= lowStockThreshold) {
             triggerLowStockAlert(item.name, remainingBoxes);
         }
      });

      // Clear all
      setCart([]);
      setCustomerName('');
      setPhone('');
      setDoctorName('');
      setCustomerAddress('');
      setCustomerGstin('');
      setCustomerPan('');
      setGlobalDiscount('');
      setErrors({});
      localStorage.removeItem('stocky_draft_bill');
      
    } catch (err: any) {
      // console.error(err);
      setMessage({ type: 'error', text: "Failed to save bill: " + err.message });
      setTimeout(() => setMessage(null), 5000);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCheckout = () => {
      handleSaveBill();
  };

  const getTotalStock = (med: Medicine) => {
    // Calculate total individual tablets
    const tabsPerStrip = med.tabs_per_strip || 10;
    const stripsPerBox = med.units_per_packet || 10;
    const totalTablets = (med.stock_packets * stripsPerBox * tabsPerStrip) + (med.stock_loose * tabsPerStrip) + (med.stock_tabs || 0);

    return totalTablets;
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-[calc(100vh-6rem)]">
      {/* Left Column: Product Search & Cart */}
      <div className="lg:col-span-2 flex flex-col gap-6 h-full">
        {/* Customer & Search Card */}
        <Card className="p-6 space-y-6">
           {/* Billing Mode Selection Toggle */}
           <div className="flex justify-between items-center pb-4 border-b border-gray-100">
             <div className="space-y-0.5">
               <h3 className="text-md font-bold text-gray-800">Billing Mode</h3>
               <p className="text-xs text-gray-400">Choose between GST and Non-GST invoice</p>
             </div>
             <div className="flex bg-gray-100 p-1 rounded-xl gap-1">
               <button
                 type="button"
                 onClick={() => {
                   if (!sellerGstin) {
                     setMessage({ type: 'error', text: 'Please add GSTIN in your profile to enable GST billing.' });
                     setTimeout(() => setMessage(null), 3000);
                     return;
                   }
                   setIsGstEnabled(true);
                 }}
                 className={cn(
                   "px-4 py-2 text-xs font-bold rounded-lg transition-all",
                   isGstEnabled 
                     ? "bg-white text-brand-primary-start shadow-sm" 
                     : "text-gray-500 hover:text-gray-700",
                   !sellerGstin && "opacity-50 cursor-not-allowed"
                 )}
               >
                 GST Invoice
               </button>
               <button
                 type="button"
                 onClick={() => setIsGstEnabled(false)}
                 className={cn(
                   "px-4 py-2 text-xs font-bold rounded-lg transition-all",
                   !isGstEnabled 
                     ? "bg-white text-brand-primary-start shadow-sm" 
                     : "text-gray-500 hover:text-gray-700"
                 )}
               >
                 Regular Bill (Non-GST)
               </button>
             </div>
           </div>

           {/* Customer Info Section */}
          <div className="space-y-4">
               <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                 <User className="h-5 w-5 text-brand-primary-start" />
                 Customer Details
               </h3>
               <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <Input 
                      icon={User}
                      name="customerName"
                      placeholder="Customer Name" 
                      value={customerName}
                      onChange={(e) => {
                          setCustomerName(e.target.value);
                          if(errors.customerName) setErrors(prev => ({...prev, customerName: ''}));
                      }}
                      error={errors.customerName}
                    />
                  </div>
                  <div>
                    <Input 
                      icon={Phone}
                      name="phone"
                      placeholder="Phone Number" 
                      value={phone}
                      onChange={(e) => {
                          setPhone(e.target.value);
                          if(errors.phone) setErrors(prev => ({...prev, phone: ''}));
                      }}
                       error={errors.phone}
                    />
                  </div>
               </div>
               <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                   <Input 
                      icon={Stethoscope}
                      placeholder="Doctor Name (Optional)" 
                      value={doctorName}
                      onChange={(e) => setDoctorName(e.target.value)}
                    />
                   <div>
                    <Select 
                        icon={CreditCard}
                        options={[
                            { value: 'Cash', label: 'Cash' },
                            { value: 'UPI', label: 'UPI' },
                            { value: 'Card', label: 'Card' }
                        ]}
                        value={paymentMode}
                        onChange={setPaymentMode}
                    />
                   </div>
               </div>
               <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                   <Input 
                      icon={MapPin}
                      placeholder="Customer Address (Optional)" 
                      value={customerAddress}
                      onChange={(e) => setCustomerAddress(e.target.value)}
                    />
                   <div className="grid grid-cols-2 gap-2">
                     {isGstEnabled && (
                       <Input 
                          icon={Barcode}
                          placeholder="Customer GSTIN (Opt)" 
                          value={customerGstin}
                          onChange={(e) => setCustomerGstin(e.target.value)}
                        />
                     )}
                     <Input 
                        icon={Barcode}
                        placeholder="Customer PAN (Opt)" 
                        value={customerPan}
                        onChange={(e) => setCustomerPan(e.target.value)}
                        className={!isGstEnabled ? "col-span-2" : ""}
                      />
                   </div>
               </div>
          </div>

          <div className="relative pt-4 border-t border-gray-100">
             <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2 mb-4">
                 <Search className="h-5 w-5 text-brand-primary-start" />
                 Search Medicine
             </h3>
             <Input
               icon={Search}
               placeholder="Search medicines by name or composition (e.g. Dolo)..."
               value={searchTerm}
               onChange={(e) => setSearchTerm(e.target.value)}
               className="bg-white border-2 border-brand-bg focus:border-brand-primary-start/30"
             />
             {isSearching && (
               <Loader2 className="absolute right-4 top-[4.5rem] h-5 w-5 animate-spin text-brand-primary-start" />
             )}
          </div>

          {/* Search Results */}
           {searchResults.length > 0 && (
                <div className="overflow-x-auto mt-2 border border-brand-primary-start/20 rounded-2xl max-h-60 overflow-y-auto shadow-lg shadow-brand-primary-start/5">
                  <table className="min-w-full divide-y divide-gray-100">
                    <thead className="hidden md:table-header-group bg-[#FFF5F0] sticky top-0 backdrop-blur-sm z-10">
                      <tr>
                        <th className="px-6 py-2 text-left text-xs font-bold text-brand-primary-start uppercase tracking-wider">Medicine</th>
                        <th className="px-6 py-2 text-left text-xs font-bold text-brand-primary-start uppercase tracking-wider">Batch</th>
                        <th className="px-6 py-2 text-left text-xs font-bold text-brand-primary-start uppercase tracking-wider">Expiry</th>
                        <th className="px-6 py-2 text-left text-xs font-bold text-brand-primary-start uppercase tracking-wider">Stock</th>
                        <th className="px-6 py-2 text-left text-xs font-bold text-brand-primary-start uppercase tracking-wider">MRP / PP</th>
                        <th className="px-6 py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-50 block md:table-row-group">
                      {searchResults.map((med) => {
                         const totalStock = getTotalStock(med);
                         const isExpired = new Date(med.expiry_date) < new Date();
                         
                         return (
                          <tr key={med.id} className={cn("block md:table-row hover:bg-brand-bg transition-colors border-b border-gray-100 md:border-none last:border-0", isExpired && "bg-red-50 hover:bg-red-100")}>
                            <td className="block md:table-cell px-4 py-1.5 md:px-6 md:py-2.5 flex justify-between md:block items-center">
                              <span className="md:hidden font-semibold text-gray-500">Medicine:</span>
                              <div className="text-right md:text-left">
                                <div className="text-sm font-bold text-gray-800">{med.name}</div>
                                <div className="text-xs text-gray-500">{med.composition}</div>
                              </div>
                            </td>
                            <td className="block md:table-cell px-4 py-1.5 md:px-6 md:py-2.5 text-sm text-gray-500 flex justify-between md:block items-center">
                               <span className="md:hidden font-semibold text-gray-500">Batch:</span>
                               {med.batch_no}
                            </td>
                            <td className="block md:table-cell px-4 py-1.5 md:px-6 md:py-2.5 flex justify-between md:block items-center">
                               <span className="md:hidden font-semibold text-gray-500">Expiry:</span>
                               <span className={cn(
                                 "text-sm", 
                                 isExpired ? "text-red-600 font-bold flex items-center gap-1" : "text-gray-900"
                                )}>
                                  {med.expiry_date}
                                  {isExpired && <AlertCircle className="h-3 w-3" />}
                                </span>
                            </td>
                            <td className="block md:table-cell px-4 py-1.5 md:px-6 md:py-2.5 text-sm text-gray-900 flex justify-between md:block items-center">
                              <span className="md:hidden font-semibold text-gray-500">Stock:</span>
                              <span>{med.stock_packets} Box + {med.stock_loose} Loose</span>
                            </td>
                            <td className="block md:table-cell px-4 py-1.5 md:px-6 md:py-2.5 text-sm font-semibold text-gray-900 flex justify-between md:block items-center">
                              <span className="md:hidden font-semibold text-gray-500">MRP / PP:</span>
                              <div>
                                <div>₹{med.mrp}</div>
                                <div className="text-xs text-emerald-600 mt-0.5">PP: ₹{med.purchase_price}</div>
                              </div>
                            </td>
                            <td className="block md:table-cell px-4 py-1.5 md:px-6 md:py-2.5 text-right flex justify-between md:block items-center">
                              <span className="md:hidden font-semibold text-gray-500">Action:</span>
                              <Button 
                                size="sm"
                                onClick={() => addToCart(med)}
                                disabled={totalStock <= 0 || isExpired}
                                className="h-8 rounded-full px-4"
                              >
                                <Plus className="h-3 w-3 mr-1" /> Add
                              </Button>
                            </td>
                          </tr>
                         );
                      })}
                    </tbody>
                  </table>
                </div>
           )}
           
           {/* Message Banner */}
            {message && (
                 <div className={cn("p-4 rounded-xl flex items-center gap-3", message.type === 'error' ? "bg-red-50 text-red-700 border border-red-100" : "bg-green-50 text-green-700 border border-green-100")}>
                     <div className={cn("h-2 w-2 rounded-full", message.type === 'error' ? "bg-red-500" : "bg-green-500")} />
                     {message.text}
                 </div>
            )}
        </Card>

      </div>

      {/* 3. The Cart (Right - 1col) */}
      <div className="space-y-4">
          <Card className="flex flex-col h-[calc(100vh-140px)] p-0 overflow-hidden border-none shadow-soft bg-white ring-1 ring-black/5">
            {/* Receipt Header Idea */}
            <div className="relative p-5 bg-[#FFF9F5] border-b border-dashed border-brand-primary-start/30 flex justify-between items-center z-10">
               <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-brand-primary-start to-brand-primary-end"></div>
               <h2 className="font-bold text-gray-800 flex items-center text-lg">
                 <Receipt className="h-5 w-5 mr-2 text-brand-primary-start" /> Current Bill
               </h2>
               <span className="text-xs font-bold bg-white text-brand-primary-start px-3 py-1 rounded-full shadow-sm border border-brand-primary-start/10">{cart.length} Items</span>
            </div>
             <div className="flex-1 overflow-y-auto p-3.5 space-y-2 bg-[#F8F9FB]">
               {cart.length === 0 ? (
                 <div className="h-full flex flex-col items-center justify-center text-gray-400">
                   <div className="bg-white p-6 rounded-full mb-4 shadow-sm border border-gray-100">
                      <ShoppingCart className="h-8 w-8 text-gray-300" />
                   </div>
                   <p className="font-medium text-gray-500">Cart is empty</p>
                   <p className="text-sm opacity-60 mt-1">Ready to create invoice</p>
                 </div>
               ) : (
                 cart.map((item) => (
                   <div key={item.id} className="relative flex flex-col p-2.5 bg-white rounded-xl shadow-sm border border-gray-100 group">
                     <div className="flex justify-between items-start mb-1.5">
                        <div className="flex items-center gap-2">
                          <div className="h-8 w-8 rounded-lg bg-brand-primary-start/10 text-brand-primary-start flex items-center justify-center font-bold text-xs">
                             {item.name.charAt(0)}
                          </div>
                          <div>
                            <h4 className="font-bold text-gray-900 text-xs line-clamp-1">{item.name}</h4>
                            <p className="text-[9px] text-gray-500 uppercase tracking-wide mb-1">
                              Batch: {item.batch_no} {isGstEnabled && `| GST: ${item.gst_rate || 12}%`}
                            </p>
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-bold text-gray-600 bg-gray-100 px-1 rounded">MRP: ₹{item.mrp}</span>
                              <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-1 rounded">PP: ₹{item.purchase_price}</span>
                            </div>
                          </div>
                        </div>
                        <button 
                          onClick={() => removeFromCart(item.id)}
                          className="text-gray-300 hover:text-red-500 p-0.5 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                     </div>
                     
                                    <div className="grid grid-cols-4 gap-2 items-end bg-gray-50 p-2 rounded-lg mt-2">
                        <div className="relative col-span-2 flex gap-1">
                          <div className="flex-1">
                            <label className="text-[10px] uppercase font-bold text-gray-500 mb-1 block pl-1 truncate">{item.quantity_type === 'Unit' ? 'Quantity' : 'Box'}</label>
                            <input 
                              type="number" 
                              min="0"
                              value={item.cartBoxes === undefined ? '' : item.cartBoxes}
                              onChange={(e) => updateCartItem(item.id, 'cartBoxes', parseInt(e.target.value) || 0)}
                              className="w-full text-sm font-bold bg-white border border-gray-200 rounded-md py-1.5 px-1 focus:ring-1 focus:ring-brand-primary-start/20 outline-none text-center"
                            />
                          </div>
                          {item.quantity_type !== 'Unit' && (
                            <>
                              <div className="flex-1">
                                <label className="text-[10px] uppercase font-bold text-gray-500 mb-1 block pl-1 truncate">Strip</label>
                                <input 
                                  type="number" 
                                  min="0"
                                  value={item.cartStrips === undefined ? '' : item.cartStrips}
                                  onChange={(e) => updateCartItem(item.id, 'cartStrips', parseInt(e.target.value) || 0)}
                                  className="w-full text-sm font-bold bg-white border border-gray-200 rounded-md py-1.5 px-1 focus:ring-1 focus:ring-brand-primary-start/20 outline-none text-center"
                                />
                              </div>
                              <div className="flex-1">
                                <label className="text-[10px] uppercase font-bold text-gray-500 mb-1 block pl-1 truncate">Tab</label>
                                <input 
                                  type="number" 
                                  min="0"
                                  value={item.cartTabs === undefined ? '' : item.cartTabs}
                                  onChange={(e) => updateCartItem(item.id, 'cartTabs', parseInt(e.target.value) || 0)}
                                  className="w-full text-sm font-bold bg-white border border-gray-200 rounded-md py-1.5 px-1 focus:ring-1 focus:ring-brand-primary-start/20 outline-none text-center"
                                />
                              </div>
                            </>
                          )}
                        </div>  
                        <div className="relative">
                          <label className="text-[10px] uppercase font-bold text-gray-500 mb-1 block pl-1">Disc (%)</label>
                          <input 
                            type="number" 
                            min="0"
                            max="100"
                            value={item.discountPercent === undefined ? '' : item.discountPercent}
                            onChange={(e) => updateCartItem(item.id, 'discountPercent', parseFloat(e.target.value) || 0)}
                            className="w-full text-sm font-bold bg-white border border-gray-200 rounded-md py-1.5 px-2 focus:ring-1 focus:ring-brand-primary-start/20 focus:border-brand-primary-start/50 outline-none transition-all"
                            placeholder="0"
                          />
                        </div>
                        <div className="relative">
                          <label className="text-[10px] uppercase font-bold text-gray-500 mb-1 block pl-1">Rate (₹)</label>
                          <input 
                            type="number" 
                            step="0.01"
                            value={item.sellingPrice}
                            onChange={(e) => updateCartItem(item.id, 'sellingPrice', parseFloat(e.target.value) || 0)}
                            className="w-full text-sm font-bold bg-white border border-gray-200 rounded-md py-1.5 px-2 focus:ring-1 focus:ring-brand-primary-start/20 focus:border-brand-primary-start/50 outline-none transition-all"
                          />
                        </div>
                     </div>
                     
                     <div className="mt-1.5 flex flex-col gap-0.5 px-1 border-t border-dashed border-gray-100 pt-1.5">
                       {isGstEnabled && (
                         <div className="flex justify-between items-center text-[9px] text-gray-400">
                           <span>Taxable Value: ₹{(((item.cartQuantity / (item.tabs_per_strip || 10)) * item.sellingPrice) - ((item.cartQuantity / (item.tabs_per_strip || 10)) * (item.sellingPrice - item.sellingPrice / (1 + (item.gst_rate || 12)/100)))).toFixed(2)}</span>
                           <span>GST Amt: ₹{((item.cartQuantity / (item.tabs_per_strip || 10)) * (item.sellingPrice - item.sellingPrice / (1 + (item.gst_rate || 12)/100))).toFixed(2)}</span>
                         </div>
                       )}
                       <div className="flex justify-between items-center">
                         <span className="text-[10px] text-gray-500 font-medium">Subtotal</span>
                         <span className="text-xs font-black text-gray-800">
                           ₹{((item.cartQuantity / (item.tabs_per_strip || 10)) * item.sellingPrice).toFixed(2)}
                         </span>
                       </div>
                     </div>
                   </div>
                 ))
               )}
             </div>

            {/* Footer Totals */}
            <div className="relative p-4 bg-white shadow-[0_-4px_20px_-5px_rgba(0,0,0,0.1)] z-20">
               {/* Decorative serrated edge top */}
               <div className="absolute top-0 left-0 right-0 h-4 -mt-4 overflow-hidden pointer-events-none">
                 {/* CSS Trick for serrated edge if possible, or just shadow */}
                 <div className="h-4 w-full bg-gradient-to-t from-black/5 to-transparent"></div>
               </div>

               <div className="mb-3">
                 <div className="flex items-center justify-between mb-2 pb-2 border-b border-gray-100">
                   <label className="text-sm font-bold text-gray-800">Apply Global Discount (%)</label>
                   <input
                     type="number"
                     min="0"
                     max="100"
                     value={globalDiscount}
                     onChange={(e) => handleGlobalDiscountChange(e.target.value)}
                     className="w-24 text-sm font-bold bg-gray-50 border border-gray-200 rounded-lg py-1 px-2 focus:ring-2 focus:ring-brand-primary-start/20 focus:border-brand-primary-start/50 outline-none transition-all text-right"
                     placeholder="0"
                   />
                 </div>
               </div>

               <div className="space-y-1.5 mb-4">
                 <div className="flex justify-between items-center text-xs">
                   <span className="text-gray-500 font-medium">Items</span>
                   <span className="font-bold text-gray-800">{cart.length}</span>
                 </div>
                 {isGstEnabled ? (
                   <>
                     <div className="flex justify-between items-center text-xs">
                       <span className="text-gray-500 font-medium">Taxable Value (Excl. Tax)</span>
                       <span className="font-bold text-gray-800">₹{calculateGstDetails().taxableAmount.toFixed(2)}</span>
                     </div>
                      {getGstRateBreakdown().map((group) => (
                        <Fragment key={group.rate}>
                          <div className="flex justify-between items-center text-[10px] text-gray-400">
                            <span>CGST ({(group.rate / 2).toFixed(1)}%)</span>
                            <span>₹{group.cgst.toFixed(2)}</span>
                          </div>
                          <div className="flex justify-between items-center text-[10px] text-gray-400">
                            <span>SGST ({(group.rate / 2).toFixed(1)}%)</span>
                            <span>₹{group.sgst.toFixed(2)}</span>
                          </div>
                        </Fragment>
                      ))}
                     <div className="flex justify-between items-center text-xs">
                       <span className="text-gray-500 font-medium">Total GST</span>
                       <span className="font-bold text-gray-800">₹{calculateGstDetails().totalGst.toFixed(2)}</span>
                     </div>
                   </>
                 ) : null}
                 <div className="flex justify-between items-center text-xs">
                   <span className="text-gray-500 font-medium">Subtotal (Incl. Tax)</span>
                   <span className="font-bold text-gray-800">₹{grandTotal.toFixed(2)}</span>
                 </div>
                 <div className="flex justify-between items-center pt-2 border-t-2 border-dashed border-gray-100">
                   <span className="text-base font-bold text-gray-800">Total Payable</span>
                   <span className="text-2xl font-black text-brand-primary-start">
                     ₹{grandTotal.toFixed(2)}
                   </span>
                 </div>
               </div>
               
               <Button 
                 onClick={handleCheckout}
                 disabled={cart.length === 0 || isSubmitting}
                 className="w-full h-14 text-base font-bold shadow-xl shadow-brand-primary-start/30 hover:shadow-brand-primary-start/40 hover:translate-y-[-2px] transition-all"
               >
                 {isSubmitting ? (
                   <>
                    <Loader2 className="animate-spin -ml-1 mr-2 h-5 w-5" />
                    Processing...
                   </>
                 ) : (
                   <>
                    <Save className="mr-2 h-5 w-5" />
                    Complete Transaction
                   </>
                 )}
               </Button>
            </div>
          </Card>
      </div>
       <SuccessModal
         isOpen={successModal.isOpen}
         onClose={() => setSuccessModal(prev => ({ ...prev, isOpen: false }))}
         title={successModal.title}
         message={successModal.message}
       />
    </div>
  );
};

export default Billing;
