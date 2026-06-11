import { useState, useEffect, useRef } from 'react';
import { format, parseISO, startOfDay, addDays } from 'date-fns';
import { Search, Trash2, Loader2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Medicine, CartItem } from '../types';
import { cn } from '../lib/utils';
import SuccessModal from '../components/SuccessModal';
import { triggerLowStockAlert } from '../lib/notificationUtils';
import { useToast } from '../context/ToastContext';

const POSBilling = () => {
  // --- State ---
  // Search & Inventory
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<Medicine[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(-1);

  // Cart
  const [cart, setCart] = useState<CartItem[]>([]);
  
  // Checkout
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [grandTotal, setGrandTotal] = useState(0);
  const [lowStockThreshold, setLowStockThreshold] = useState(10);
  const [globalDiscount, setGlobalDiscount] = useState<number | ''>('');
  const [showCustomerDetailsMobile, setShowCustomerDetailsMobile] = useState(false);

  // Customer Details
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerGstin, setCustomerGstin] = useState('');
  const [customerPan, setCustomerPan] = useState('');

  // Seller Profile
  const [sellerDLNumber, setSellerDLNumber] = useState<string | null>(null);
  const [sellerGstin, setSellerGstin] = useState<string | null>(null);
  const [shopName, setShopName] = useState<string>('');
  const [isGstEnabled, setIsGstEnabled] = useState(false);
  const [autoGapFillerEnabled, setAutoGapFillerEnabled] = useState(false);

  // Success Modal
  const [successModal, setSuccessModal] = useState<{isOpen: boolean, title: string, message: string}>({
      isOpen: false,
      title: '',
      message: ''
  });

  const { sendNotification } = useToast();
  const searchInputRef = useRef<HTMLInputElement>(null);

  // --- Draft Bill Logic (Local Storage) ---
  useEffect(() => {
    const savedBill = localStorage.getItem('stocky_pos_draft_bill');
    if (savedBill) {
      try {
        const parsed = JSON.parse(savedBill);
        if (parsed.cart) setCart(parsed.cart);
        if (parsed.isGstEnabled !== undefined) setIsGstEnabled(parsed.isGstEnabled);
        if (parsed.customerName) setCustomerName(parsed.customerName);
        if (parsed.phone) setPhone(parsed.phone);
        if (parsed.doctorName) setDoctorName(parsed.doctorName);
        if (parsed.paymentMode) setPaymentMode(parsed.paymentMode);
        if (parsed.customerAddress) setCustomerAddress(parsed.customerAddress);
        if (parsed.customerGstin) setCustomerGstin(parsed.customerGstin);
        if (parsed.customerPan) setCustomerPan(parsed.customerPan);
      } catch (e) {
        console.error('Failed to parse pos draft bill', e);
      }
    }
  }, []);

  useEffect(() => {
    if (cart.length > 0 || customerName || phone) {
      localStorage.setItem('stocky_pos_draft_bill', JSON.stringify({ 
        cart, 
        isGstEnabled,
        customerName,
        phone,
        doctorName,
        paymentMode,
        customerAddress,
        customerGstin,
        customerPan
      }));
    } else {
      localStorage.removeItem('stocky_pos_draft_bill');
    }
  }, [cart, isGstEnabled, customerName, phone, doctorName, paymentMode, customerAddress, customerGstin, customerPan]);

  // Fetch Seller Profile
  useEffect(() => {
    const fetchProfile = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data } = await supabase
          .from('profiles')
          .select('dl_number, low_stock_threshold, gstin, shop_name, auto_generate_gst_bill')
          .eq('id', user.id)
          .single();
        if (data) {
          if (data.dl_number) setSellerDLNumber(data.dl_number);
          if (data.low_stock_threshold) setLowStockThreshold(data.low_stock_threshold);
          if (data.shop_name) setShopName(data.shop_name);
          if (data.gstin) {
            setSellerGstin(data.gstin);
            // Default to GST enabled if GSTIN exists, since POS might need it
            // but we can leave it false by default if they prefer
          }
          if (data.auto_generate_gst_bill !== undefined) {
            setAutoGapFillerEnabled(data.auto_generate_gst_bill);
          }
        }
      }
    };
    fetchProfile();
  }, []);

  // Update Grand Total
  useEffect(() => {
    setGrandTotal(calculateTotal());
  }, [cart]);

  // --- Keyboard Shortcuts ---
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'F2') {
        e.preventDefault();
        handleCheckout();
      } else if (e.key === 'F3') {
        e.preventDefault();
        handleClear();
      } else if (e.key === 'ArrowDown' && searchResults.length > 0) {
        e.preventDefault();
        setFocusedIndex(prev => (prev < searchResults.length - 1 ? prev + 1 : prev));
      } else if (e.key === 'ArrowUp' && searchResults.length > 0) {
        e.preventDefault();
        setFocusedIndex(prev => (prev > 0 ? prev - 1 : prev));
      } else if (e.key === 'Enter' && focusedIndex >= 0 && searchResults[focusedIndex]) {
        e.preventDefault();
        addToCart(searchResults[focusedIndex]);
      } else if (e.key === 'Escape') {
        setSearchResults([]);
        setSearchTerm('');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cart, isSubmitting, searchResults, focusedIndex]);

  // --- Search Logic ---
  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      if (searchTerm.trim()) {
        searchMedicines();
      } else {
        setSearchResults([]);
        setFocusedIndex(-1);
      }
    }, 300);

    return () => clearTimeout(delayDebounceFn);
  }, [searchTerm]);

  const searchMedicines = async () => {
    setIsSearching(true);
    const { data, error } = await supabase
      .from('medicines')
      .select('*')
      .or(`name.ilike.%${searchTerm}%,composition.ilike.%${searchTerm}%,batch_no.ilike.%${searchTerm}%`)
      .or('stock_packets.gt.0,stock_loose.gt.0')
      .gt('expiry_date', new Date().toISOString().split('T')[0]) 
      .limit(50);
      
    if (!error && data) {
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

      const slicedData = sortedData.slice(0, 15);
      setSearchResults(slicedData);
      setFocusedIndex(slicedData.length > 0 ? 0 : -1);
    } else {
      setSearchResults([]);
      setFocusedIndex(-1);
    }
    setIsSearching(false);
  };

  // --- Cart Logic ---
  const getTotalStock = (med: Medicine) => {
    const tabsPerStrip = med.tabs_per_strip || 10;
    const stripsPerBox = med.units_per_packet || 10;
    return (med.stock_packets * stripsPerBox * tabsPerStrip) + (med.stock_loose * tabsPerStrip) + (med.stock_tabs || 0);
  };

  const addToCart = (medicine: Medicine) => {
    const existingItem = cart.find(item => item.id === medicine.id);
    const tabsPerStrip = medicine.tabs_per_strip || 10;
    const currentTabsInCart = existingItem ? existingItem.cartQuantity : 0;
    
    if (currentTabsInCart + tabsPerStrip > getTotalStock(medicine)) {
      sendNotification(`Insufficient stock for ${medicine.name}`, 'error');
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
      setCart([...cart, { 
        ...medicine, 
        cartBoxes: 0,
        cartStrips: 0,
        cartTabs: 0,
        cartQuantity: 0, 
        sellingPrice: medicine.mrp,
        discountPercent: 0,
        gst_rate: medicine.gst_rate !== undefined && medicine.gst_rate !== null ? medicine.gst_rate : 12,
        hsn_code: medicine.hsn_code || '',
        isNewlyAdded: true
      }]); 
    }
    setSearchTerm('');
    setSearchResults([]);
    setFocusedIndex(-1);
    searchInputRef.current?.focus();
  };

  const removeFromCart = (id: string) => {
    setCart(cart.filter(item => item.id !== id));
  };

  const updateCartItem = (id: string, field: 'cartBoxes' | 'cartStrips' | 'cartTabs' | 'sellingPrice' | 'discountPercent', value: number) => {
    if (isNaN(value)) value = 0;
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
    if (!isGstEnabled) return { totalGst: 0 };
    let totalGst = 0;
    cart.forEach(item => {
      const rate = item.gst_rate !== undefined && item.gst_rate !== null ? item.gst_rate : 12;
      const itemTotal = item.sellingPrice * (item.cartQuantity / (item.tabs_per_strip || 10));
      const gst = itemTotal - (itemTotal / (1 + rate / 100));
      totalGst += gst;
    });
    return { totalGst };
  };

  const handleClear = () => {
    setCart([]);
    setSearchTerm('');
    setSearchResults([]);
    setCustomerName('');
    setPhone('');
    setDoctorName('');
    setPaymentMode('Cash');
    setCustomerAddress('');
    setCustomerGstin('');
    setCustomerPan('');
    setGlobalDiscount('');
  };

  const fillGstInvoiceGaps = async () => {
    try {
      const { data: lastBillData, error: lastBillError } = await supabase
        .from('bills')
        .select('created_at')
        .eq('is_gst', true)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (lastBillError || !lastBillData) return;

      const lastDate = parseISO(lastBillData.created_at);
      const today = new Date();
      
      const startOfLast = startOfDay(lastDate);
      const startOfToday = startOfDay(today);
      
      let gapDate = addDays(startOfLast, 1);
      
      while (gapDate < startOfToday) {
        const billTime = new Date(gapDate);
        billTime.setHours(23, 59, 0, 0);

        const dateKey = format(billTime, 'yyyy-MM-01');
        
        const { data: sequence, error: seqError } = await supabase.rpc('get_next_invoice_sequence', { 
          date_input: dateKey,
          p_is_gst: true
        });

        if (seqError || sequence === null) throw new Error("Failed to get sequence for gap fill");

        const monthYearStr = format(billTime, 'MMyy');
        const seqStr = sequence.toString().padStart(4, '0');
        const initials = shopName.trim().split(/\\s+/).map(w => w[0]?.toUpperCase() || '').join('').substring(0, 5) || 'INV';
        
        const gapInvoiceNumber = `${initials}-1-${monthYearStr}-${seqStr}`;

        await supabase.rpc('create_bill_transaction', {
          p_customer_name: 'Auto Gap Fill',
          p_customer_phone: '0000000000',
          p_doctor_name: '',
          p_total_amount: 0,
          p_total_profit: 0,
          p_payment_mode: 'Cash',
          p_items: [],
          p_invoice_number: gapInvoiceNumber,
          p_seller_dl_number: sellerDLNumber,
          p_total_gst: 0,
          p_seller_gstin: sellerGstin,
          p_is_gst: true,
          p_customer_address: null,
          p_customer_gstin: null,
          p_customer_pan: null,
          p_created_at: billTime.toISOString()
        });

        gapDate = addDays(gapDate, 1);
      }
    } catch (err) {
      // console.error("Failed to fill GST invoice gaps", err);
    }
  };

  const handleCheckout = async () => {
    if (cart.length === 0) {
      sendNotification("Cart is empty!", 'warning');
      return;
    }

    setIsSubmitting(true);

    try {
      if (isGstEnabled && autoGapFillerEnabled) {
        await fillGstInvoiceGaps();
      }

      const now = new Date();
      const dateKey = format(now, 'yyyy-MM-01');
      
      const { data: sequence, error: seqError } = await supabase.rpc('get_next_invoice_sequence', { 
        date_input: dateKey,
        p_is_gst: isGstEnabled
      });

      if (seqError) throw new Error("Failed to get invoice sequence: " + seqError.message);
      if (sequence === null || sequence === undefined) throw new Error("No sequence returned from server");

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
        p_customer_name: customerName.trim() || 'Cash Sales',
        p_customer_phone: phone.trim() || '0000000000',
        p_doctor_name: doctorName.trim(),
        p_total_amount: calculateTotal(),
        p_total_profit: totalProfit,
        p_payment_mode: paymentMode,
        p_items: mappedItems,
        p_invoice_number: invoiceNumber,
        p_seller_dl_number: sellerDLNumber,
        p_total_gst: gstDetails.totalGst,
        p_seller_gstin: sellerGstin,
        p_is_gst: isGstEnabled,
        p_customer_address: customerAddress.trim() || null,
        p_customer_gstin: customerGstin.trim() || null,
        p_customer_pan: customerPan.trim() || null
      });

      if (error) throw error;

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

      handleClear();
    } catch (err: any) {
      sendNotification("Failed to save bill: " + err.message, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-6rem)] bg-white rounded-2xl shadow-soft overflow-hidden border border-gray-100">
      
      {/* Customer Details - Compact */}
      <div className="px-3 py-2 bg-gray-50 border-b border-gray-100 z-30">
        <div className="flex md:hidden justify-between items-center mb-2">
          <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">Customer Details</span>
          <button 
            onClick={() => setShowCustomerDetailsMobile(!showCustomerDetailsMobile)}
            className="text-xs font-bold text-brand-primary-start bg-brand-primary-start/10 px-2 py-1 rounded-md"
          >
            {showCustomerDetailsMobile ? 'Hide' : 'Show'}
          </button>
        </div>
        <div className={cn("flex-wrap gap-2 items-center", showCustomerDetailsMobile ? "flex" : "hidden md:flex")}>
          <input autoFocus placeholder="Customer Name" className="px-2 py-1 border border-gray-200 rounded outline-none focus:border-brand-primary-start focus:ring-1 focus:ring-brand-primary-start text-xs w-[calc(50%-0.25rem)] md:w-36 font-medium bg-white" value={customerName} onChange={e => setCustomerName(e.target.value)} />
          <input placeholder="Phone" className="px-2 py-1 border border-gray-200 rounded outline-none focus:border-brand-primary-start focus:ring-1 focus:ring-brand-primary-start text-xs w-[calc(50%-0.25rem)] md:w-28 font-medium bg-white" value={phone} onChange={e => setPhone(e.target.value)} />
          <input placeholder="Doctor Name" className="px-2 py-1 border border-gray-200 rounded outline-none focus:border-brand-primary-start focus:ring-1 focus:ring-brand-primary-start text-xs w-[calc(50%-0.25rem)] md:w-36 font-medium bg-white" value={doctorName} onChange={e => setDoctorName(e.target.value)} />
          <select className="px-2 py-1 border border-gray-200 rounded outline-none focus:border-brand-primary-start focus:ring-1 focus:ring-brand-primary-start text-xs bg-white font-medium cursor-pointer w-[calc(50%-0.25rem)] md:w-auto" value={paymentMode} onChange={e => setPaymentMode(e.target.value)}>
            <option value="Cash">Cash</option>
            <option value="UPI">UPI</option>
            <option value="Card">Card</option>
          </select>
          <input placeholder="Customer Address" className="px-2 py-1 border border-gray-200 rounded outline-none focus:border-brand-primary-start focus:ring-1 focus:ring-brand-primary-start text-xs w-full md:flex-1 md:min-w-[120px] font-medium bg-white" value={customerAddress} onChange={e => setCustomerAddress(e.target.value)} />
          <input placeholder="PAN" className="px-2 py-1 border border-gray-200 rounded outline-none focus:border-brand-primary-start focus:ring-1 focus:ring-brand-primary-start text-xs w-full md:w-28 font-medium uppercase bg-white" value={customerPan} onChange={e => setCustomerPan(e.target.value)} />
        </div>
      </div>

      {/* Search Bar - Top */}
      <div className="p-3 border-b border-gray-100 bg-white relative z-20 shadow-sm">
        <div className="relative">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <Search className="h-4 w-4 text-brand-primary-start" />
          </div>
          <input
            ref={searchInputRef}
            type="text"
            className="block w-full pl-9 pr-4 py-2 border-2 border-brand-primary-start/20 rounded-lg leading-5 bg-white placeholder-gray-400 focus:outline-none focus:border-brand-primary-start focus:ring-4 focus:ring-brand-primary-start/10 transition-all font-medium text-gray-900 text-sm"
            placeholder="Search medicines... (F1)"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          {isSearching && (
            <div className="absolute inset-y-0 right-0 pr-4 flex items-center pointer-events-none">
              <Loader2 className="h-5 w-5 text-brand-primary-start animate-spin" />
            </div>
          )}
        </div>

        {/* Search Results Dropdown */}
        {searchResults.length > 0 && (
          <div className="absolute top-full left-4 right-4 mt-2 bg-white border border-gray-100 rounded-xl shadow-xl overflow-hidden z-50 max-h-64 overflow-y-auto">
            {searchResults.map((med, index) => {
              const totalStock = getTotalStock(med);
              const isExpired = new Date(med.expiry_date) < new Date();
              return (
                <div 
                  key={med.id} 
                  className={cn(
                    "px-3 py-2 border-b border-gray-50 last:border-0 cursor-pointer transition-colors flex justify-between items-center",
                    focusedIndex === index ? "bg-brand-primary-start/5" : "hover:bg-gray-50",
                    isExpired && "opacity-50"
                  )}
                  onClick={() => !isExpired && totalStock > 0 && addToCart(med)}
                >
                  <div>
                    <h4 className="text-sm font-bold text-gray-900">{med.name}</h4>
                    {med.composition && (
                      <p className="text-[10px] text-gray-400 font-medium line-clamp-1">{med.composition}</p>
                    )}
                    <div className="text-[10px] text-gray-500 flex gap-2 mt-0.5">
                      <span>B: {med.batch_no}</span>
                      <span>MRP: ₹{med.mrp}</span>
                      <span className="text-emerald-600 font-bold">PP: ₹{med.purchase_price}</span>
                      <span className={isExpired ? "text-red-500 font-bold" : ""}>Exp: {med.expiry_date}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-bold text-gray-800 bg-gray-100 px-2 py-0.5 rounded">
                      {med.stock_packets}B + {med.stock_loose}L
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Table Area (Desktop) & Card Area (Mobile) */}
      <div className="flex-1 overflow-auto bg-gray-50/50 relative">
        <table className="w-full text-left border-collapse hidden md:table">
          <thead className="sticky top-0 bg-white shadow-sm z-10">
            <tr>
              <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider w-12 text-center border-b border-gray-200">#</th>
              <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider border-b border-gray-200">ITEM DETAILS</th>
              <th className="px-2 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider w-20 text-center border-b border-gray-200">PACK</th>
              <th className="px-2 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider w-20 text-center border-b border-gray-200">STRIP</th>
              <th className="px-2 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider w-20 text-center border-b border-gray-200">TAB</th>
              <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider w-24 text-right border-b border-gray-200">MRP</th>
              <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider w-24 text-right border-b border-gray-200">PP</th>
              <th className="px-2 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider w-20 text-center border-b border-gray-200">DISC %</th>
              <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider w-24 text-right border-b border-gray-200">RATE</th>
              <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider w-28 text-right border-b border-gray-200">TOTAL</th>
              <th className="px-4 py-3 w-12 border-b border-gray-200"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 bg-white">
            {cart.map((item, index) => {
              const itemTotal = (item.cartQuantity / (item.tabs_per_strip || 10)) * item.sellingPrice;
              return (
                <tr key={item.id} className="hover:bg-brand-primary-start/5 transition-colors group">
                  <td className="px-4 py-2 text-sm text-gray-500 text-center font-medium">{index + 1}</td>
                  <td className="px-4 py-2">
                    <div className="text-sm font-bold text-gray-900">{item.name}</div>
                    <div className="text-[10px] text-gray-400 font-medium">B: {item.batch_no}</div>
                  </td>
                  <td className="px-2 py-2">
                    <input 
                      type="number" 
                      min="0"
                      autoFocus={item.isNewlyAdded}
                      value={item.cartBoxes === undefined ? '' : item.cartBoxes}
                      onChange={(e) => updateCartItem(item.id, 'cartBoxes', parseInt(e.target.value) || 0)}
                      className="w-full text-center text-sm font-bold border border-gray-200 rounded-md py-1 focus:ring-2 focus:ring-brand-primary-start/50 focus:border-brand-primary-start outline-none transition-all disabled:opacity-50 disabled:bg-gray-100"
                      disabled={false}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input 
                      type="number" 
                      min="0"
                      value={item.cartStrips === undefined ? '' : item.cartStrips}
                      onChange={(e) => updateCartItem(item.id, 'cartStrips', parseInt(e.target.value) || 0)}
                      className="w-full text-center text-sm font-bold border border-gray-200 rounded-md py-1 focus:ring-2 focus:ring-brand-primary-start/50 focus:border-brand-primary-start outline-none transition-all disabled:opacity-50 disabled:bg-gray-100"
                      disabled={item.quantity_type === 'Unit'}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input 
                      type="number" 
                      min="0"
                      value={item.cartTabs === undefined ? '' : item.cartTabs}
                      onChange={(e) => updateCartItem(item.id, 'cartTabs', parseInt(e.target.value) || 0)}
                      className="w-full text-center text-sm font-bold border border-gray-200 rounded-md py-1 focus:ring-2 focus:ring-brand-primary-start/50 focus:border-brand-primary-start outline-none transition-all disabled:opacity-50 disabled:bg-gray-100"
                      disabled={item.quantity_type === 'Unit'}
                    />
                  </td>
                  <td className="px-4 py-2 text-right text-sm font-bold text-gray-700">₹{item.mrp.toFixed(2)}</td>
                  <td className="px-4 py-2 text-right text-sm font-bold text-emerald-600">₹{item.purchase_price.toFixed(2)}</td>
                  <td className="px-2 py-2">
                    <input 
                      type="number" 
                      min="0" max="100"
                      value={item.discountPercent === undefined ? '' : item.discountPercent}
                      onChange={(e) => updateCartItem(item.id, 'discountPercent', parseFloat(e.target.value) || 0)}
                      className="w-full text-center text-sm font-bold border border-gray-200 rounded-md py-1 focus:ring-2 focus:ring-brand-primary-start/50 focus:border-brand-primary-start outline-none transition-all text-brand-primary-start"
                    />
                  </td>
                  <td className="px-4 py-2 text-right">
                    <input 
                      type="number" 
                      step="0.01"
                      value={item.sellingPrice}
                      onChange={(e) => updateCartItem(item.id, 'sellingPrice', parseFloat(e.target.value) || 0)}
                      className="w-full text-right text-sm font-bold border border-gray-200 rounded-md py-1 px-2 focus:ring-2 focus:ring-brand-primary-start/50 focus:border-brand-primary-start outline-none transition-all bg-transparent"
                    />
                  </td>
                  <td className="px-4 py-2 text-right text-sm font-black text-gray-900">
                    ₹{itemTotal.toFixed(2)}
                  </td>
                  <td className="px-4 py-2 text-center">
                    <button 
                      onClick={() => removeFromCart(item.id)}
                      className="text-gray-300 hover:text-red-500 transition-colors opacity-0 group-hover:opacity-100"
                      title="Remove Item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              );
            })}
            {cart.length === 0 && (
              <tr>
                <td colSpan={11} className="py-12 text-center text-gray-400 font-medium">
                  No items in the cart. Use the search bar (F1) to add items.
                </td>
              </tr>
            )}
          </tbody>
        </table>

        {/* Mobile Cart Layout */}
        <div className="md:hidden flex flex-col gap-3 p-3 pb-32">
          {cart.map((item, index) => {
             const itemTotal = (item.cartQuantity / (item.tabs_per_strip || 10)) * item.sellingPrice;
             return (
                <div key={item.id} className="bg-white rounded-xl border border-gray-200 p-3 shadow-sm flex flex-col gap-3">
                   <div className="flex justify-between items-start">
                     <div>
                       <div className="text-sm font-bold text-gray-900">{index + 1}. {item.name}</div>
                       <div className="text-[10px] text-gray-400 font-medium mt-0.5">Batch: {item.batch_no} • MRP: ₹{item.mrp.toFixed(2)} • <span className="text-emerald-500 font-bold">PP: ₹{item.purchase_price.toFixed(2)}</span></div>
                     </div>
                     <button onClick={() => removeFromCart(item.id)} className="text-gray-300 hover:text-red-500 p-1 bg-gray-50 rounded-md border border-gray-100">
                       <Trash2 className="h-4 w-4" />
                     </button>
                   </div>
                   
                   <div className="flex gap-2">
                     <div className="flex-1">
                       <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block text-center mb-1">PACK</label>
                       <input type="number" min="0" autoFocus={item.isNewlyAdded} value={item.cartBoxes === undefined ? '' : item.cartBoxes} onChange={(e) => updateCartItem(item.id, 'cartBoxes', parseInt(e.target.value) || 0)} className="w-full text-center text-sm font-bold border border-gray-200 rounded-md py-1.5 focus:ring-2 focus:ring-brand-primary-start/50 focus:border-brand-primary-start outline-none disabled:opacity-50" disabled={false} />
                     </div>
                     <div className="flex-1">
                       <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block text-center mb-1">STRIP</label>
                       <input type="number" min="0" value={item.cartStrips === undefined ? '' : item.cartStrips} onChange={(e) => updateCartItem(item.id, 'cartStrips', parseInt(e.target.value) || 0)} className="w-full text-center text-sm font-bold border border-gray-200 rounded-md py-1.5 focus:ring-2 focus:ring-brand-primary-start/50 focus:border-brand-primary-start outline-none disabled:opacity-50" disabled={item.quantity_type === 'Unit'} />
                     </div>
                     <div className="flex-1">
                       <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block text-center mb-1">TAB</label>
                       <input type="number" min="0" value={item.cartTabs === undefined ? '' : item.cartTabs} onChange={(e) => updateCartItem(item.id, 'cartTabs', parseInt(e.target.value) || 0)} className="w-full text-center text-sm font-bold border border-gray-200 rounded-md py-1.5 focus:ring-2 focus:ring-brand-primary-start/50 focus:border-brand-primary-start outline-none disabled:opacity-50" disabled={item.quantity_type === 'Unit'} />
                     </div>
                   </div>

                   <div className="flex justify-between items-center bg-gray-50 p-2 rounded-lg border border-gray-100">
                     <div className="flex items-center gap-3">
                       <div className="flex items-center gap-1.5">
                         <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Disc%</label>
                         <input type="number" min="0" max="100" value={item.discountPercent === undefined ? '' : item.discountPercent} onChange={(e) => updateCartItem(item.id, 'discountPercent', parseFloat(e.target.value) || 0)} className="w-12 text-center text-sm font-bold border border-gray-200 rounded py-0.5 px-1 focus:ring-2 focus:ring-brand-primary-start/50 outline-none text-brand-primary-start bg-white" />
                       </div>
                       <div className="flex items-center gap-1.5">
                         <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Rate</label>
                         <input type="number" step="0.01" value={item.sellingPrice} onChange={(e) => updateCartItem(item.id, 'sellingPrice', parseFloat(e.target.value) || 0)} className="w-16 text-right text-sm font-bold border border-gray-200 rounded py-0.5 px-1 focus:ring-2 focus:ring-brand-primary-start/50 outline-none bg-white" />
                       </div>
                     </div>
                     <div className="hidden md:flex text-right items-center gap-1.5">
                       <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Total</span>
                       <span className="text-base font-black text-brand-primary-start">₹{itemTotal.toFixed(2)}</span>
                     </div>
                   </div>
                </div>
             );
          })}
          {cart.length === 0 && (
             <div className="py-12 text-center text-gray-400 font-medium bg-white rounded-xl border border-gray-100 border-dashed">
                No items in the cart. Use the search bar to add items.
             </div>
          )}
        </div>
      </div>

      {/* Footer / Summary Area */}
      <div className="bg-white border-t border-gray-100 p-2 shrink-0 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2 md:gap-0 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)] z-20">
        
        {/* Left Side: Stats and GST Toggle */}
        <div className="flex flex-col sm:flex-row gap-2 md:gap-5 items-stretch sm:items-center pl-0 md:pl-2">
          <div className="flex items-center justify-center sm:justify-start gap-3 bg-gray-50 px-3 py-1.5 rounded-lg border border-gray-100">
            <div className="text-center sm:text-left">
              <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">Items</p>
              <p className="text-base font-black text-gray-800 leading-none">{cart.length}</p>
            </div>
            <div className="w-px h-5 bg-gray-200"></div>
            <div className="text-center sm:text-left">
              <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">GST Incl.</p>
              <p className="text-sm font-bold text-gray-800 leading-none">₹{calculateGstDetails().totalGst.toFixed(2)}</p>
            </div>
          </div>
          
          {sellerGstin && (
            <div className="flex items-center justify-center sm:justify-start gap-2">
              <div className="flex bg-gray-100 p-0.5 rounded-lg border border-gray-200">
                <button 
                  onClick={() => setIsGstEnabled(false)} 
                  className={cn("px-3 py-1 text-[10px] font-bold rounded-md transition-all", !isGstEnabled ? "bg-white shadow-sm text-gray-800" : "text-gray-500 hover:text-gray-700")}
                >
                  Regular
                </button>
                <button 
                  onClick={() => setIsGstEnabled(true)} 
                  className={cn("px-3 py-1 text-[10px] font-bold rounded-md transition-all", isGstEnabled ? "bg-white shadow-sm text-gray-800" : "text-gray-500 hover:text-gray-700")}
                >
                  GST Bill
                </button>
              </div>
              {isGstEnabled && (
                <input 
                  placeholder="Customer GSTIN" 
                  className="px-2 py-1 border border-gray-200 rounded-lg outline-none focus:border-brand-primary-start focus:ring-1 focus:ring-brand-primary-start text-[10px] w-28 font-medium uppercase bg-white shadow-sm" 
                  value={customerGstin} 
                  onChange={e => setCustomerGstin(e.target.value)} 
                />
              )}
            </div>
          )}
        </div>

        {/* Right Side: Discount, Total, Actions */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 md:gap-5 pr-0 md:pr-2">
          
          <div className="flex flex-row sm:flex-col justify-between sm:justify-start items-center sm:items-end bg-gray-50 sm:bg-transparent p-1.5 sm:p-0 rounded-lg sm:rounded-none border border-gray-100 sm:border-0">
             <label className="text-[9px] font-bold text-gray-400 uppercase tracking-wider sm:mb-0.5">Global Disc (%)</label>
             <input
               type="number"
               min="0"
               max="100"
               value={globalDiscount}
               onChange={(e) => handleGlobalDiscountChange(e.target.value)}
               className="w-12 text-xs font-bold border border-gray-200 rounded py-0.5 px-1 text-right focus:ring-2 focus:ring-brand-primary-start/50 focus:border-brand-primary-start outline-none transition-all shadow-sm bg-white sm:bg-gray-50"
               placeholder="0"
             />
          </div>
          
          <div className="flex justify-between sm:block items-end sm:text-right bg-brand-primary-start/5 sm:bg-transparent p-2 sm:p-0 rounded-lg sm:rounded-none border border-brand-primary-start/10 sm:border-0">
            <p className="text-[9px] font-bold text-brand-primary-start sm:text-gray-400 uppercase tracking-wider sm:mb-0.5">Grand Total</p>
            <p className="text-xl sm:text-lg font-black text-brand-primary-start leading-none">₹{grandTotal.toFixed(2)}</p>
          </div>

          <div className="hidden sm:block w-px h-6 bg-gray-200 mx-1"></div>

          <div className="flex gap-2">
            <button 
              onClick={handleClear}
              className="flex-1 sm:flex-none px-3 py-1.5 bg-white border border-gray-200 text-gray-600 font-bold rounded-lg hover:bg-gray-50 transition-colors focus:outline-none focus:ring-2 focus:ring-gray-200 shadow-sm text-xs"
            >
              Clear
            </button>
            <button 
              onClick={handleCheckout}
              disabled={isSubmitting || cart.length === 0}
              className="flex-[2] sm:flex-none px-4 py-1.5 bg-gradient-to-r from-brand-primary-start to-brand-primary-end text-white font-bold rounded-lg hover:shadow-md hover:shadow-brand-primary-start/30 transition-all focus:outline-none focus:ring-2 focus:ring-brand-primary-start/50 disabled:opacity-70 flex justify-center items-center shadow-sm text-xs"
            >
              {isSubmitting ? (
                <Loader2 className="h-3 w-3 animate-spin mr-1.5" />
              ) : null}
              Checkout (F2)
            </button>
          </div>
        </div>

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

export default POSBilling;
