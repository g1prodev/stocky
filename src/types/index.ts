export interface Medicine {
  id: string;
  name: string;
  composition: string;
  batch_no: string;
  quantity_type: 'Strip' | 'Unit';
  units_per_packet: number;
  tabs_per_strip?: number;
  stock_packets: number;
  stock_loose: number;
  stock_tabs?: number;
  manufacture_date: string; // ISO date string YYYY-MM-DD
  expiry_date: string; // ISO date string YYYY-MM-DD
  mrp: number;
  purchase_price: number;
  location: string;
  purchased_from: string;
  company: string;
  investment_status?: 'pending' | 'approved' | 'rejected';
  total_quantity_added?: number;
  created_at?: string;
  hsn_code?: string;
  gst_rate?: number;
}

export interface AggregatedStockItem {
  user_id: string;
  name: string;
  composition: string;
  total_packets: number;
  total_loose?: number;
  total_tabs?: number;
}

export interface MedicineInsert extends Omit<Medicine, 'id' | 'created_at'> { }

export interface CartItem extends Medicine {
  cartQuantity: number; // Keep for backward compatibility, but primarily use the below 3
  cartBoxes?: number;
  cartStrips?: number;
  cartTabs?: number;
  sellingPrice: number;
  discountPercent?: number;
  gst_amount?: number;
  isNewlyAdded?: boolean;
}

export interface BillItem {
  id?: string;
  bill_id: string;
  medicine_id: string; // Added to match schema
  medicine_name: string;
  quantity: number;
  pack?: number;
  strip?: number;
  tabs?: number;
  selling_price: number;
  purchase_price?: number; // Snapshot
  created_at?: string;
  hsn_code?: string;
  gst_rate?: number;
  gst_amount?: number;
}

export interface Bill {
  id: string;
  customer_name: string;
  customer_phone?: string;
  doctor_name?: string;
  total_amount: number;
  total_profit?: number; // Added to match schema
  payment_mode: string;
  profit_status?: 'pending' | 'approved' | 'rejected';
  created_at: string;
  invoice_number?: string;
  seller_dl_number?: string;
  bill_items?: BillItem[];
  total_gst?: number;
  seller_gstin?: string;
  is_gst?: boolean;
  customer_address?: string;
  customer_gstin?: string;
}

export interface Profile {
  id: string;
  email?: string;
  shop_name: string;
  owner_name: string;
  phone: string;
  address: string;
  address_line_2?: string;
  city: string;
  state: string;
  pincode: string;
  gstin: string;
  dl_number: string;
  expiry_threshold_days: number;
  low_stock_threshold: number;
  bill_footer_message?: string;
  auto_generate_gst_bill?: boolean;
  created_at: string;
}

export interface Return {
  id: string;
  user_id?: string;
  medicine_name: string;
  batch_no: string;
  quantity_returned_packets: number;
  quantity_returned_loose: number;
  return_rate?: number;
  purchase_price?: number; // Snapshot
  total_refund_amount?: number;
  reason: string;
  status: string; // Inventory status
  financial_status?: 'pending' | 'approved' | 'rejected';
  return_date: string;
}

export interface CustomerReturn {
    id: string;
    bill_id: string;
    medicine_id: string;
    refund_amount: number;
    financial_status: 'pending' | 'approved' | 'rejected';
    created_at: string;
}

export interface SubscriptionPayment {
  id: string;
  shop_id: string;
  billing_month: number;
  billing_year: number;
  amount: number;
  payment_mode: string;
  reference_id?: string;
  notes?: string;
  recorded_by: string;
  created_at: string;
}

