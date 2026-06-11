import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Store, MapPin, Bell, Save, Loader2 } from 'lucide-react';
import type { Profile } from '../types';
import SuccessModal from '../components/SuccessModal';
import { handleFormError } from '../lib/utils';

const Settings = () => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);

  // FIX 1: Add bill_footer_message to initial state
  const [formData, setFormData] = useState<Partial<Profile>>({
    shop_name: '',
    owner_name: '',
    phone: '',
    city: '',
    state: '',
    address: '',
    address_line_2: '',
    pincode: '',
    gstin: '',
    expiry_threshold_days: 60,
    low_stock_threshold: 10,
    bill_footer_message: '', // Added default
    auto_generate_gst_bill: false,
  });

  const [errors, setErrors] = useState<{ [key: string]: string }>({});
  const [successModal, setSuccessModal] = useState<{ isOpen: boolean; title: string; message: string }>({
    isOpen: false,
    title: '',
    message: ''
  });

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();

      if (!user) {
        throw new Error('No user found');
      }

      setUserId(user.id);

      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();

      if (error) {
        // console.error('Error fetching profile:', error);
      }

      if (data) {
        setFormData({
          shop_name: data.shop_name || '',
          owner_name: data.owner_name || '',
          phone: data.phone || '',
          city: data.city || '',
          state: data.state || '',
          address: data.address || '',
          address_line_2: data.address_line_2 || '',
          pincode: data.pincode || '',
          gstin: data.gstin || '',
          dl_number: data.dl_number || '',
          expiry_threshold_days: data.expiry_threshold_days || 60,
          low_stock_threshold: data.low_stock_threshold || 10,
          // FIX 2: Load the saved message from DB
          bill_footer_message: data.bill_footer_message || '',
          auto_generate_gst_bill: data.auto_generate_gst_bill || false,
        });
      }
    } catch (error) {
      // console.error('Error:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value, type } = e.target;
    const checked = (e.target as HTMLInputElement).checked;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : (name === 'expiry_threshold_days' || name === 'low_stock_threshold') ? parseInt(value) || 0 : value
    }));
    // Clear error
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: '' }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;

    // Validation
    const newErrors: { [key: string]: string } = {};
    let isValid = true;

    if (!formData.phone?.trim()) { newErrors.phone = "Phone number is required"; isValid = false; }
    if (!formData.shop_name?.trim()) { newErrors.shop_name = "Shop name is required"; isValid = false; }
    if (!formData.owner_name?.trim()) { newErrors.owner_name = "Owner name is required"; isValid = false; }
    if (!formData.city?.trim()) { newErrors.city = "City is required"; isValid = false; }
    if (!formData.state?.trim()) { newErrors.state = "State is required"; isValid = false; }

    if (!isValid) {
      setErrors(newErrors);
      handleFormError(newErrors);
      return;
    }

    setSaving(true);
    setMessage(null);

    try {
      // FIX 3: Include bill_footer_message in the update payload
      const { error } = await supabase
        .from('profiles')
        .update({
          shop_name: formData.shop_name,
          owner_name: formData.owner_name,
          phone: formData.phone,
          city: formData.city,
          state: formData.state,
          address: formData.address,
          address_line_2: formData.address_line_2,
          pincode: formData.pincode,
          gstin: formData.gstin,
          dl_number: formData.dl_number,
          expiry_threshold_days: formData.expiry_threshold_days,
          low_stock_threshold: formData.low_stock_threshold,
          bill_footer_message: formData.bill_footer_message, // Explicitly update this field
          auto_generate_gst_bill: formData.auto_generate_gst_bill,
        })
        .eq('id', userId);

      if (error) throw error;

      setSuccessModal({
        isOpen: true,
        title: 'Settings Saved',
        message: 'Your profile settings have been updated successfully.'
      });

    } catch (error) {
      // console.error('Error updating profile:', error);
      setMessage({ type: 'error', text: 'Failed to update settings' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="min-h-screenbg-[#F7F8FA]">
      <div className="mx-auto space-y-8">
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-700 tracking-tight">Settings</h1>
            <p className="text-gray-500 mt-2 font-medium">Manage your shop profile and application preferences</p>
          </div>
        </div>

        {message && (
          <div className={`p-4 rounded-2xl flex items-center gap-2 shadow-sm ${message.type === 'success' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
            }`}>
            {message.type === 'success' ? <div className="w-2 h-2 rounded-full bg-green-500" /> : <div className="w-2 h-2 rounded-full bg-red-500" />}
            {message.text}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-8">
          {/* Shop Identity */}
          <div className="bg-white rounded-3xl shadow-[0_20px_40px_-15px_rgba(0,0,0,0.05)] p-5 md:p-8 transition-all hover:shadow-[0_25px_50px_-12px_rgba(0,0,0,0.08)]">
            <div className="flex items-center gap-4 mb-8">
              <div className="p-3 bg-[#FFF0E6] text-[#FF8A3C] rounded-2xl shadow-sm">
                <Store className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-800">Shop Identity</h2>
                <p className="text-sm text-gray-400 font-medium">Details that appear on your bills</p>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-600 ml-1">Shop Name</label>
                <input
                  type="text"
                  name="shop_name"
                  autoComplete="off"
                  value={formData.shop_name}
                  onChange={handleChange}
                  className={`w-full px-5 py-3 bg-[#FFF5F0] border-none rounded-2xl text-gray-700 placeholder-gray-400 focus:ring-2 focus:ring-[#FFD180] focus:outline-none transition-all ${errors.shop_name ? 'ring-2 ring-red-300' : ''}`}
                  placeholder="e.g. HealthPlus Pharmacy"
                />
                {errors.shop_name && <p className="text-xs text-red-500 ml-1 font-medium">{errors.shop_name}</p>}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-600 ml-1">Owner Name</label>
                <input
                  type="text"
                  name="owner_name"
                  autoComplete="off"
                  value={formData.owner_name}
                  onChange={handleChange}
                  className={`w-full px-5 py-3 bg-[#FFF5F0] border-none rounded-2xl text-gray-700 placeholder-gray-400 focus:ring-2 focus:ring-[#FFD180] focus:outline-none transition-all ${errors.owner_name ? 'ring-2 ring-red-300' : ''}`}
                  placeholder="e.g. John Doe"
                />
                {errors.owner_name && <p className="text-xs text-red-500 ml-1 font-medium">{errors.owner_name}</p>}
              </div>

              <div className="md:col-span-2 space-y-2">
                <label className="text-sm font-semibold text-gray-600 ml-1">Phone Number <span className="text-[#FF8A3C]">*</span></label>
                <input
                  type="text"
                  name="phone"
                  autoComplete="off"
                  value={formData.phone}
                  onChange={handleChange}
                  className={`w-full px-5 py-3 bg-[#FFF5F0] border-none rounded-2xl text-gray-700 placeholder-gray-400 focus:ring-2 focus:ring-[#FFD180] focus:outline-none transition-all ${errors.phone ? 'ring-2 ring-red-300' : ''}`}
                  placeholder="e.g. +91 98765 43210"
                />
                {errors.phone && <p className="text-xs text-red-500 ml-1 font-medium">{errors.phone}</p>}
              </div>

              <div className="md:col-span-2 space-y-2">
                <label className="text-sm font-semibold text-gray-600 ml-1">Drug License Number</label>
                <input
                  type="text"
                  name="dl_number"
                  autoComplete="off"
                  value={formData.dl_number || ''}
                  onChange={handleChange}
                  className="w-full px-5 py-3 bg-[#FFF5F0] border-none rounded-2xl text-gray-700 placeholder-gray-400 focus:ring-2 focus:ring-[#FFD180] focus:outline-none transition-all"
                  placeholder="e.g. MH-MZ1-123456"
                />
                <p className="text-xs text-gray-400 ml-1 font-medium">This will be displayed on your invoices.</p>
              </div>

              <div className="md:col-span-2 space-y-2">
                <label className="text-sm font-semibold text-gray-600 ml-1">GSTIN</label>
                <input
                  type="text"
                  name="gstin"
                  autoComplete="off"
                  value={formData.gstin || ''}
                  onChange={handleChange}
                  className="w-full px-5 py-3 bg-[#FFF5F0] border-none rounded-2xl text-gray-700 placeholder-gray-400 focus:ring-2 focus:ring-[#FFD180] focus:outline-none transition-all"
                  placeholder="e.g. 27AAAAA1111A1Z1"
                />
                <p className="text-xs text-gray-400 ml-1 font-medium">Your 15-digit Goods and Services Tax Identification Number.</p>
              </div>
            </div>
          </div>

          {/* Location */}
          <div className="bg-white rounded-3xl shadow-[0_20px_40px_-15px_rgba(0,0,0,0.05)] p-6 md:p-8 transition-all hover:shadow-[0_25px_50px_-12px_rgba(0,0,0,0.08)]">
            <div className="flex items-center gap-4 mb-8">
              <div className="p-3 bg-[#E6F0FF] text-[#4B93FF] rounded-2xl shadow-sm">
                <MapPin className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-800">Location</h2>
                <p className="text-sm text-gray-400 font-medium">Your shop's address details</p>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <div className="md:col-span-2 space-y-2">
                <label className="text-sm font-semibold text-gray-600 ml-1">Address Line 1</label>
                <input
                  type="text"
                  name="address"
                  autoComplete="off"
                  value={formData.address || ''}
                  onChange={handleChange}
                  className="w-full px-5 py-3 bg-[#FFF5F0] border-none rounded-2xl text-gray-700 placeholder-gray-400 focus:ring-2 focus:ring-[#FFD180] focus:outline-none transition-all"
                  placeholder="e.g. 123 Main Street, Sector 4"
                />
              </div>

              <div className="md:col-span-2 space-y-2">
                <label className="text-sm font-semibold text-gray-600 ml-1">Address Line 2 (Optional)</label>
                <input
                  type="text"
                  name="address_line_2"
                  autoComplete="off"
                  value={formData.address_line_2 || ''}
                  onChange={handleChange}
                  className="w-full px-5 py-3 bg-[#FFF5F0] border-none rounded-2xl text-gray-700 placeholder-gray-400 focus:ring-2 focus:ring-[#FFD180] focus:outline-none transition-all"
                  placeholder="e.g. Near City Hospital"
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-600 ml-1">City</label>
                <input
                  type="text"
                  name="city"
                  autoComplete="off"
                  value={formData.city}
                  onChange={handleChange}
                  className={`w-full px-5 py-3 bg-[#FFF5F0] border-none rounded-2xl text-gray-700 placeholder-gray-400 focus:ring-2 focus:ring-[#FFD180] focus:outline-none transition-all ${errors.city ? 'ring-2 ring-red-300' : ''}`}
                  placeholder="e.g. Mumbai"
                />
                {errors.city && <p className="text-xs text-red-500 ml-1 font-medium">{errors.city}</p>}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-600 ml-1">State</label>
                <input
                  type="text"
                  name="state"
                  autoComplete="off"
                  value={formData.state}
                  onChange={handleChange}
                  className={`w-full px-5 py-3 bg-[#FFF5F0] border-none rounded-2xl text-gray-700 placeholder-gray-400 focus:ring-2 focus:ring-[#FFD180] focus:outline-none transition-all ${errors.state ? 'ring-2 ring-red-300' : ''}`}
                  placeholder="e.g. Maharashtra"
                />
                {errors.state && <p className="text-xs text-red-500 ml-1 font-medium">{errors.state}</p>}
              </div>

              <div className="md:col-span-2 space-y-2">
                <label className="text-sm font-semibold text-gray-600 ml-1">Pincode</label>
                <input
                  type="text"
                  name="pincode"
                  autoComplete="off"
                  value={formData.pincode || ''}
                  onChange={handleChange}
                  className="w-full px-5 py-3 bg-[#FFF5F0] border-none rounded-2xl text-gray-700 placeholder-gray-400 focus:ring-2 focus:ring-[#FFD180] focus:outline-none transition-all"
                  placeholder="e.g. 400001"
                />
              </div>
            </div>
          </div>

          {/* Preferences */}
          <div className="bg-white rounded-3xl shadow-[0_20px_40px_-15px_rgba(0,0,0,0.05)] p-6 md:p-8 transition-all hover:shadow-[0_25px_50px_-12px_rgba(0,0,0,0.08)]">
            <div className="flex items-center gap-4 mb-8">
              <div className="p-3 bg-[#F0E6FF] text-[#9D4BFF] rounded-2xl shadow-sm">
                <Bell className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-800">Preferences</h2>
                <p className="text-sm text-gray-400 font-medium">Customize your app experience</p>
              </div>
            </div>

            <div className="space-y-8">
              <div className="space-y-2 max-w-lg">
                <label className="text-sm font-semibold text-gray-600 ml-1">Expiry Alert Threshold (Days)</label>
                <div className="relative group">
                  <input
                    type="number"
                    name="expiry_threshold_days"
                    value={formData.expiry_threshold_days}
                    onChange={handleChange}
                    min="1"
                    className="w-full px-5 py-3 bg-[#FFF5F0] border-none rounded-2xl text-gray-700 placeholder-gray-400 focus:ring-2 focus:ring-[#FFD180] focus:outline-none transition-all group-hover:bg-[#FFF0E6]"
                  />
                  <span className="absolute right-5 top-3.5 text-sm text-gray-400 font-medium pointer-events-none">days</span>
                </div>
                <p className="text-xs text-gray-400 ml-1">
                  You will be warned when medicines are expiring within this many days.
                </p>
              </div>

              <div className="space-y-2 max-w-lg">
                <label className="text-sm font-semibold text-gray-600 ml-1">Low Stock Threshold (Packets)</label>
                <div className="relative group">
                  <input
                    type="number"
                    name="low_stock_threshold"
                    value={formData.low_stock_threshold}
                    onChange={handleChange}
                    min="1"
                    className="w-full px-5 py-3 bg-[#FFF5F0] border-none rounded-2xl text-gray-700 placeholder-gray-400 focus:ring-2 focus:ring-[#FFD180] focus:outline-none transition-all group-hover:bg-[#FFF0E6]"
                  />
                  <span className="absolute right-5 top-3.5 text-sm text-gray-400 font-medium pointer-events-none">units</span>
                </div>
                <p className="text-xs text-gray-400 ml-1">
                  Medicines with stock packets below this level will be marked as "Low Stock".
                </p>
              </div>

              <div className="space-y-2 max-w-lg">
                <label className="text-sm font-semibold text-gray-600 ml-1">Custom Invoice Message</label>
                <div className="relative group">
                  <input
                    type="text"
                    name="bill_footer_message"
                    value={formData.bill_footer_message || ''}
                    onChange={handleChange}
                    placeholder="e.g. Thank you for visiting! Get well soon."
                    className="w-full px-5 py-3 bg-[#FFF5F0] border-none rounded-2xl text-gray-700 placeholder-gray-400 focus:ring-2 focus:ring-[#FFD180] focus:outline-none transition-all resize-none group-hover:bg-[#FFF0E6]"
                  />
                </div>
                <p className="text-xs text-gray-400 ml-1">
                  This text will appear at the bottom center of every PDF invoice.
                </p>
              </div>

              <div className="flex items-center gap-4 max-w-lg p-5 bg-[#FFF5F0] rounded-2xl">
                <input
                  type="checkbox"
                  name="auto_generate_gst_bill"
                  id="auto_generate_gst_bill"
                  checked={formData.auto_generate_gst_bill || false}
                  onChange={handleChange}
                />
                <div>
                  <label htmlFor="auto_generate_gst_bill" className="text-sm font-semibold text-gray-700 cursor-pointer">Auto Gap Filler (GST)</label>
                  <p className="text-xs text-gray-400 mt-0.5">Automatically generate empty GST bills for skipped days to maintain invoice sequence.</p>
                </div>
              </div>
            </div>


          </div>

          {/* Submit Action */}
          <div className="flex justify-end p-4 w-full pb-7">
            <button
              type="submit"
              disabled={saving}
              className={`
                flex items-center justify-center gap-3 px-8 py-3.5 bg-[#00C48C] text-white rounded-full font-bold shadow-lg shadow-green-100
                hover:bg-[#00A072] hover:shadow-xl hover:shadow-green-100 hover:-translate-y-0.5
                active:translate-y-0 active:shadow-md
                focus:ring-4 focus:ring-green-100 transition-all duration-300 w-full md:w-auto
                ${saving ? 'opacity-70 cursor-not-allowed transform-none' : ''}
              `}
            >
              {saving ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Saving Changes...
                </>
              ) : (
                <>
                  <Save className="w-5 h-5" />
                  Save Changes
                </>
              )}
            </button>
          </div>
        </form>
        <SuccessModal
          isOpen={successModal.isOpen}
          onClose={() => setSuccessModal(prev => ({ ...prev, isOpen: false }))}
          title={successModal.title}
          message={successModal.message}
        />
      </div>
    </div>
  );
}

export default Settings;