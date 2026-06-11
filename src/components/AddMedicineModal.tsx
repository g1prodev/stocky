import { useState, useEffect, useRef } from 'react';
import { 
  X, 
  Loader2, 
  Edit2, 
  Pill, 
  FlaskConical, 
  Building2, 
  Truck, 
  Barcode, 
  MapPin, 
  Layers, 
  Box, 
  IndianRupee,
  Package,
  Calendar
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { MedicineInsert, Medicine } from '../types';
import { triggerLowStockAlert } from '../lib/notificationUtils';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { Select } from './ui/Select';
import { cn, handleFormError } from '../lib/utils';

// Helper to format date typed by user to MM/YY (e.g. 12/28)
const formatToMMYY = (value: string): string => {
  const clean = value.replace(/\D/g, '');
  if (clean.length <= 2) {
    return clean;
  }
  return `${clean.slice(0, 2)}/${clean.slice(2, 6)}`;
};

// Helper to convert MM/YY or MM/YYYY to YYYY-MM-01 (mfg date)
const parseMfgDate = (input: string): string => {
  const clean = input.replace(/[^\d/]/g, '').trim();
  let month = 0;
  let year = 0;
  const parts = clean.split('/');
  if (parts.length === 2) {
    month = parseInt(parts[0], 10);
    year = parseInt(parts[1], 10);
  } else if (clean.length === 4) {
    month = parseInt(clean.substring(0, 2), 10);
    year = parseInt(clean.substring(2, 4), 10);
  } else if (clean.length === 6) {
    month = parseInt(clean.substring(0, 2), 10);
    year = parseInt(clean.substring(2, 6), 10);
  }
  
  if (month >= 1 && month <= 12 && year > 0) {
    if (year < 100) {
      year = 2000 + year;
    } else if (year < 1000) {
      return ''; // Reject invalid 3-digit years
    }
    const formattedMonth = month.toString().padStart(2, '0');
    return `${year}-${formattedMonth}-01`;
  }
  return '';
};

// Helper to convert MM/YY or MM/YYYY to YYYY-MM-last_day (expiry date)
const parseExpiryDate = (input: string): string => {
  const clean = input.replace(/[^\d/]/g, '').trim();
  let month = 0;
  let year = 0;
  const parts = clean.split('/');
  if (parts.length === 2) {
    month = parseInt(parts[0], 10);
    year = parseInt(parts[1], 10);
  } else if (clean.length === 4) {
    month = parseInt(clean.substring(0, 2), 10);
    year = parseInt(clean.substring(2, 4), 10);
  } else if (clean.length === 6) {
    month = parseInt(clean.substring(0, 2), 10);
    year = parseInt(clean.substring(2, 6), 10);
  }
  
  if (month >= 1 && month <= 12 && year > 0) {
    if (year < 100) {
      year = 2000 + year;
    } else if (year < 1000) {
      return ''; // Reject invalid 3-digit years
    }
    const lastDay = new Date(year, month, 0).getDate();
    const formattedMonth = month.toString().padStart(2, '0');
    const formattedDay = lastDay.toString().padStart(2, '0');
    return `${year}-${formattedMonth}-${formattedDay}`;
  }
  return '';
};

// Helper to convert database YYYY-MM-DD to display MM/YY
const formatDateToMMYY = (dbDate: string): string => {
  if (!dbDate) return '';
  const parts = dbDate.split('-');
  if (parts.length === 3) {
    const year = parts[0].substring(2); // '2028' -> '28'
    const month = parts[1]; // '12'
    return `${month}/${year}`;
  }
  return '';
};

interface AddMedicineModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  initialData?: Medicine | Partial<Medicine> | null;
  isViewMode?: boolean;
  lowStockThreshold?: number;
}

const AddMedicineModal: React.FC<AddMedicineModalProps> = ({ 
  isOpen, 
  onClose, 
  onSuccess,
  initialData,
  isViewMode = false,
  lowStockThreshold = 10
}) => {
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<{[key: string]: string}>({});
  const [globalError, setGlobalError] = useState<string | null>(null);
  
  const [isEditing, setIsEditing] = useState(!isViewMode);

  const [searchResults, setSearchResults] = useState<Medicine[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [isSelectedFromCatalog, setIsSelectedFromCatalog] = useState(false);

  // Suggested wholesalers state
  const [wholesalerResults, setWholesalerResults] = useState<string[]>([]);
  const [isWholesalerSearching, setIsWholesalerSearching] = useState(false);
  const [showWholesalerDropdown, setShowWholesalerDropdown] = useState(false);

  // Define a form state type that allows empty strings for numeric fields
  type MedicineFormState = Omit<MedicineInsert, 'units_per_packet' | 'tabs_per_strip' | 'stock_packets' | 'stock_loose' | 'stock_tabs' | 'mrp' | 'purchase_price' | 'gst_rate'> & {
    units_per_packet: number | '';
    tabs_per_strip: number | '';
    stock_packets: number | '';
    stock_loose: number | '';
    stock_tabs: number | '';
    mrp: number | '';
    purchase_price: number | '';
    gst_rate: number | '';
    hsn_code: string;
  };

  const initialFormData: MedicineFormState = {
    name: '',
    composition: '',
    batch_no: '',
    quantity_type: 'Strip',
    units_per_packet: '',
    tabs_per_strip: '',
    stock_packets: '',
    stock_loose: '',
    stock_tabs: '',
    manufacture_date: '',
    expiry_date: '',
    mrp: '',
    purchase_price: '',
    location: '',
    purchased_from: '',
    company: '',
    hsn_code: '',
    gst_rate: 5
  };

  const [formData, setFormData] = useState<MedicineFormState>(initialFormData);

  // Date input text states
  const [mfgDateText, setMfgDateText] = useState('');
  const [expiryDateText, setExpiryDateText] = useState('');

  // Dropdown keyboard navigation indices
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);
  const [activeWholesalerIndex, setActiveWholesalerIndex] = useState(-1);
  
  // Ref for Name input autofocus
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      if (initialData) {
        const { id, created_at, ...rest } = initialData;
        setFormData({
          ...initialFormData,
          ...(rest as unknown as MedicineFormState),
          gst_rate: rest.gst_rate !== undefined && rest.gst_rate !== null ? rest.gst_rate : 5,
          hsn_code: rest.hsn_code || '',
        });
        setMfgDateText(formatDateToMMYY(rest.manufacture_date || ''));
        setExpiryDateText(formatDateToMMYY(rest.expiry_date || ''));
      } else {
        setFormData(initialFormData);
        setMfgDateText('');
        setExpiryDateText('');
      }
      setIsEditing(!isViewMode);
    }
  }, [initialData, isViewMode, isOpen]);

  // Reset dropdown indices on results change
  useEffect(() => {
    setActiveSuggestionIndex(-1);
  }, [searchResults]);

  useEffect(() => {
    setActiveWholesalerIndex(-1);
  }, [wholesalerResults]);

  // Focus Name input on open
  useEffect(() => {
    if (isOpen && isEditing && !initialData) {
      setTimeout(() => {
        nameInputRef.current?.focus();
      }, 100);
    }
  }, [isOpen, isEditing, initialData]);

  // Keyboard navigation for dropdowns
  const handleNameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showDropdown || searchResults.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveSuggestionIndex(prev => 
        prev < searchResults.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveSuggestionIndex(prev => 
        prev > 0 ? prev - 1 : searchResults.length - 1
      );
    } else if (e.key === 'Enter') {
      if (activeSuggestionIndex >= 0 && activeSuggestionIndex < searchResults.length) {
        e.preventDefault();
        handleSuggestionClick(searchResults[activeSuggestionIndex]);
      }
    } else if (e.key === 'Escape') {
      setShowDropdown(false);
    }
  };

  const handleWholesalerKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showWholesalerDropdown || wholesalerResults.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveWholesalerIndex(prev => 
        prev < wholesalerResults.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveWholesalerIndex(prev => 
        prev > 0 ? prev - 1 : wholesalerResults.length - 1
      );
    } else if (e.key === 'Enter') {
      if (activeWholesalerIndex >= 0 && activeWholesalerIndex < wholesalerResults.length) {
        e.preventDefault();
        handleWholesalerSuggestionClick(wholesalerResults[activeWholesalerIndex]);
      }
    } else if (e.key === 'Escape') {
      setShowWholesalerDropdown(false);
    }
  };

  // Debounced search for medicine autofill
  useEffect(() => {
    // Only search if we are adding a new medicine (not editing an existing one)
    // and if there's enough characters
    if (initialData || !formData.name.trim() || formData.name.length < 2) {
      setSearchResults([]);
      setShowDropdown(false);
      return;
    }

    const delayDebounceFn = setTimeout(async () => {
      setIsSearching(true);
      try {
         const { data, error } = await supabase
            .from('universal_medicines')
            .select('*')
            .ilike('name', `%${formData.name}%`)
            .limit(5);

         if (error) throw error;
         
         // Remove duplicates by name to avoid clutter
         if (data) {
            const mappedData = data.map((m: any) => ({
                 ...m,
                 company: m.manufacturer || m.company,
                 quantity_type: m.category || 'Strip'
            }));
            const uniqueMeds = Array.from(new Map(mappedData.map((m: any) => [m.name.toLowerCase(), m])).values());
            setSearchResults(uniqueMeds as Medicine[]);
            setShowDropdown(true);
         }
      } catch (err) {
         console.error('Error fetching suggestions:', err);
      } finally {
         setIsSearching(false);
      }
    }, 400);

    return () => clearTimeout(delayDebounceFn);
  }, [formData.name, initialData]);

  // Debounced search for wholesaler auto-suggest
  useEffect(() => {
    if (!formData.purchased_from.trim() || formData.purchased_from.length < 2) {
      setWholesalerResults([]);
      setShowWholesalerDropdown(false);
      return;
    }

    const delayDebounceFn = setTimeout(async () => {
      setIsWholesalerSearching(true);
      try {
         const { data, error } = await supabase
            .from('medicines')
            .select('purchased_from')
            .ilike('purchased_from', `%${formData.purchased_from}%`)
            .limit(50);

         if (error) throw error;
         
         if (data) {
            const validWholesalers = data
                .map((m: any) => m.purchased_from?.trim())
                .filter(Boolean);

            const uniqueWholesalers = Array.from(
                new Map(
                  validWholesalers.map((name) => [name.toLowerCase(), name])
                ).values()
            ).slice(0, 5) as string[];

            setWholesalerResults(uniqueWholesalers);
            
            if (document.activeElement?.getAttribute('name') === 'purchased_from') {
               setShowWholesalerDropdown(true);
            }
         }
      } catch (err) {
         console.error('Error fetching wholesaler suggestions:', err);
      } finally {
         setIsWholesalerSearching(false);
      }
    }, 400);

    return () => clearTimeout(delayDebounceFn);
  }, [formData.purchased_from]);

  const handleWholesalerSuggestionClick = (wholesaler: string) => {
      setFormData(prev => ({
          ...prev,
          purchased_from: wholesaler,
      }));
      setWholesalerResults([]);
      setShowWholesalerDropdown(false);
  };

  const handleSuggestionClick = (medicine: Medicine) => {
      setFormData(prev => ({
          ...prev,
          name: medicine.name,
          composition: medicine.composition || '',
          company: medicine.company || '',
          units_per_packet: medicine.units_per_packet || '',
          tabs_per_strip: medicine.tabs_per_strip || '',
          quantity_type: medicine.quantity_type || 'Strip',
          hsn_code: medicine.hsn_code || '',
          gst_rate: medicine.gst_rate !== undefined && medicine.gst_rate !== null ? medicine.gst_rate : 5,
      }));
      setIsSelectedFromCatalog(true);
      setSearchResults([]);
      setShowDropdown(false);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    if (!isEditing) return;
    const { name, value } = e.target;
    updateField(name, value);
  };

  const updateField = (name: string, value: any) => {
     if (name === 'name') {
         setIsSelectedFromCatalog(false);
     }
  
     if (['units_per_packet', 'tabs_per_strip', 'stock_packets', 'stock_loose', 'stock_tabs', 'mrp', 'purchase_price', 'gst_rate'].includes(name)) {
        if (value === '') {
          setFormData(prev => ({ ...prev, [name]: '' }));
        } else {
           const parsed = parseFloat(value);
           setFormData(prev => ({ ...prev, [name]: isNaN(parsed) ? '' : parsed }));
        }
      } else {
        setFormData(prev => ({ ...prev, [name]: value }));
      }
  
      if (errors[name]) {
        setErrors(prev => ({ ...prev, [name]: '' }));
      }
  };

  const handleQuantityTypeChange = (value: string) => {
      if (value === 'Unit') {
        setFormData(prev => ({ 
          ...prev, 
          quantity_type: 'Unit', 
          units_per_packet: 1,
          tabs_per_strip: 1,
          stock_loose: 0,
          stock_tabs: 0
        }));
      } else {
        setFormData(prev => ({ ...prev, quantity_type: 'Strip' }));
      }
  };


  const handleToggleEdit = () => {
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    if (initialData) {
      setIsEditing(false);
      const { id, created_at, ...rest } = initialData;
      setFormData(rest as unknown as MedicineFormState);
    } else {
      onClose();
    }
  };

  const handleSaveMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEditing) return;

    setLoading(true);
    setErrors({});
    setGlobalError(null);

    const newErrors: {[key: string]: string} = {};
    const today = new Date().toISOString().split('T')[0];

    if (!formData.name.trim()) newErrors.name = "This field is required";
    if (!formData.composition.trim()) newErrors.composition = "This field is required";
    if (!formData.purchased_from.trim()) newErrors.purchased_from = "This field is required";
    if (!formData.company.trim()) newErrors.company = "This field is required";
    if (!formData.batch_no.trim()) newErrors.batch_no = "This field is required";
    if (!formData.units_per_packet) newErrors.units_per_packet = "This field is required";
    
    if (mfgDateText && !parseMfgDate(mfgDateText)) {
        newErrors.manufacture_date = "Invalid format. Use MM/YY";
    } else if (!formData.manufacture_date) {
        newErrors.manufacture_date = "This field is required";
    } else if (formData.manufacture_date > today) {
        newErrors.manufacture_date = "Manuf. date cannot be in the future";
    }

    if (expiryDateText && !parseExpiryDate(expiryDateText)) {
        newErrors.expiry_date = "Invalid format. Use MM/YY";
    } else if (!formData.expiry_date) {
        newErrors.expiry_date = "This field is required";
    }

    if (!formData.mrp) newErrors.mrp = "This field is required";
    if (!formData.purchase_price) newErrors.purchase_price = "This field is required";
    
    if (Object.keys(newErrors).length > 0) {
        setErrors(newErrors);
        handleFormError(newErrors);
        setLoading(false);
        return;
    }

    try {
      const { data: { user } } = await supabase.auth.getUser();

      if (!user) throw new Error("You must be logged in to modify stock.");

      let privateTableError;

      const submitData = {
        ...formData,
        units_per_packet: formData.units_per_packet === '' ? 0 : formData.units_per_packet,
        tabs_per_strip: formData.tabs_per_strip === '' ? 0 : formData.tabs_per_strip,
        stock_packets: formData.stock_packets === '' ? 0 : formData.stock_packets,
        stock_loose: formData.stock_loose === '' ? 0 : formData.stock_loose,
        stock_tabs: formData.stock_tabs === '' ? 0 : formData.stock_tabs,
        mrp: formData.mrp === '' ? 0 : formData.mrp,
        purchase_price: formData.purchase_price === '' ? 0 : formData.purchase_price,
        gst_rate: formData.gst_rate === '' ? 5 : formData.gst_rate,
        hsn_code: formData.hsn_code || null,
        user_id: user.id
      };

      // Step 1 (Private Insert)
      if (initialData?.id) {
        const { error } = await supabase
          .from('medicines')
          .update(submitData)
          .eq('id', initialData.id);
        privateTableError = error;
      } else {
        const { error } = await supabase
          .from('medicines')
          .insert([submitData]);
        privateTableError = error;
        
        // Step 2 (Auto-Promote)
        if (!privateTableError && !isSelectedFromCatalog) {
          const universalData = {
              name: formData.name.trim(),
              composition: formData.composition,
              manufacturer: formData.company,
              units_per_packet: formData.units_per_packet === '' ? 0 : formData.units_per_packet,
              tabs_per_strip: formData.tabs_per_strip === '' ? 0 : formData.tabs_per_strip,
              category: formData.quantity_type,
              hsn_code: formData.hsn_code || null,
              gst_rate: formData.gst_rate === '' ? 5 : formData.gst_rate
          };
          
          await supabase
              .from('universal_medicines')
              .insert([universalData]);
              
          // Crucial Error Handling: We ignore any error returned above
        }
      }

      if (privateTableError) throw privateTableError;

      onSuccess();
      
      const currentStock = formData.stock_packets === '' ? 0 : formData.stock_packets;
      if (currentStock <= lowStockThreshold) {
          triggerLowStockAlert(formData.name, currentStock);
      }

      setFormData(initialFormData);
      onClose();
    } catch (err: any) {
      setGlobalError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:block sm:p-0">
        
        <div className="fixed inset-0 transition-opacity bg-brand-primary-start/10 backdrop-blur-sm" onClick={onClose}></div>

        <span className="hidden sm:inline-block sm:align-middle sm:h-screen">&#8203;</span>

        <div className="inline-block align-bottom bg-white rounded-3xl text-left overflow-hidden shadow-soft transform transition-all sm:my-8 sm:align-middle sm:max-w-4xl sm:w-full border border-white/50">
          <div className="px-6 py-6 bg-white sm:p-10">
            <div className="flex justify-between items-center pb-6 border-b border-gray-100 mb-8">
              <div className="flex items-start md:items-center gap-3">
                <div className="p-2 md:p-3 bg-brand-primary-start/10 rounded-2xl text-brand-primary-start shrink-0">
                   {initialData ? <Edit2 className="h-5 w-5 md:h-6 md:w-6" /> : <Pill className="h-5 w-5 md:h-6 md:w-6" />}
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-lg md:text-2xl font-bold text-gray-800 break-words leading-tight">
                    {/* Title Logic */}
                    {!initialData ? 'Add New Medicine' : isEditing ? 'Edit Medicine' : 'Medicine Details'}
                  </h3>
                  <p className="text-xs md:text-sm text-gray-400 font-medium mt-0.5">
                     {isEditing ? 'Fill in the details below' : 'View medicine information'}
                  </p>
                </div>

                {initialData && !isEditing && (
                  <Button 
                    variant="ghost" 
                    size="icon"
                    onClick={handleToggleEdit}
                    className="rounded-full bg-blue-50 text-blue-600 hover:bg-blue-100 ml-2 shrink-0 h-8 w-8 md:h-10 md:w-10"
                    title="Edit Medicine"
                  >
                    <Edit2 className="h-3 w-3 md:h-4 md:w-4" />
                  </Button>
                )}
              </div>
              
              <button onClick={onClose} className="p-2 rounded-full hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors">
                <X className="h-6 w-6" />
              </button>
            </div>

            {globalError && (
              <div className="mb-6 p-4 bg-red-50 text-red-700 text-sm rounded-xl border border-red-100 flex items-center gap-2">
                <div className="h-2 w-2 rounded-full bg-red-500" />
                {globalError}
              </div>
            )}

            <form onSubmit={handleSaveMedicine} className="space-y-8">
              {/* Section 1: Basic Info */}
              <div className="space-y-4">
                  <h4 className="text-sm font-bold text-gray-400 uppercase tracking-wider">Basic Information</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div className="sm:col-span-1 relative">
                      <Input 
                        ref={nameInputRef}
                        label="Name"
                        icon={Pill}
                        name="name" 
                        autoComplete="off"
                        value={formData.name} 
                        onChange={handleChange} 
                        disabled={!isEditing}
                        error={errors.name}
                        placeholder="Medicine Name"
                        onFocus={() => {
                          if (!initialData && formData.name.trim().length >= 2) {
                            setShowDropdown(true);
                          }
                        }}
                        onBlur={() => setShowDropdown(false)}
                        onKeyDown={handleNameKeyDown}
                      />
                      {showDropdown && (searchResults.length > 0 || isSearching) && (
                        <div className="absolute z-50 w-full mt-1 bg-white border border-gray-100 rounded-xl shadow-xl max-h-60 overflow-y-auto overflow-x-hidden">
                          {isSearching ? (
                            <div className="p-4 text-center text-sm text-gray-400 flex justify-center items-center">
                              <Loader2 className="h-4 w-4 animate-spin mr-2" /> Searching...
                            </div>
                          ) : (
                            <ul className="py-2">
                              {searchResults.map((med, index) => (
                                <li 
                                  key={med.id || index} 
                                  className={cn(
                                    "px-4 py-3 cursor-pointer border-b border-gray-50 last:border-0 transition-colors",
                                    index === activeSuggestionIndex 
                                      ? "bg-brand-primary-start/10 text-brand-primary-start" 
                                      : "hover:bg-brand-primary-start/5 text-gray-800"
                                  )}
                                  onMouseDown={(e) => {
                                    e.preventDefault(); // Prevent blur
                                    handleSuggestionClick(med);
                                  }}
                                >
                                  <div className="font-semibold text-gray-800 truncate mb-0.5">{med.name}</div>
                                  <div className="text-xs text-gray-500 truncate flex items-center gap-1.5">
                                    <FlaskConical className="h-3 w-3 shrink-0" />
                                    <span className="truncate">{med.composition || 'N/A'}</span>
                                    <span className="text-gray-300">•</span>
                                    <Building2 className="h-3 w-3 shrink-0" />
                                    <span className="truncate">{med.company || 'N/A'}</span>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="sm:col-span-1">
                      <Input 
                        label="Composition"
                        icon={FlaskConical}
                        name="composition" 
                        autoComplete="off"
                        value={formData.composition} 
                        onChange={handleChange} 
                        disabled={!isEditing}
                        error={errors.composition}
                        placeholder="Generic Name / Salt"
                      />
                    </div>
                  </div>
              </div>

               {/* Section 2: Supply Chain */}
              <div className="space-y-4">
                   <h4 className="text-sm font-bold text-gray-400 uppercase tracking-wider">Supply Chain</h4>
                   <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div className="sm:col-span-1 relative">
                      <Input 
                        label="Purchased From"
                        icon={Truck}
                        name="purchased_from" 
                        autoComplete="off"
                        value={formData.purchased_from} 
                        onChange={handleChange} 
                        disabled={!isEditing}
                        error={errors.purchased_from}
                        placeholder="Wholesaler Name"
                        onFocus={() => {
                          if (formData.purchased_from.trim().length >= 2) {
                            setShowWholesalerDropdown(true);
                          }
                        }}
                        onBlur={() => setShowWholesalerDropdown(false)}
                        onKeyDown={handleWholesalerKeyDown}
                      />
                      {showWholesalerDropdown && (wholesalerResults.length > 0 || isWholesalerSearching) && (
                        <div className="absolute z-50 w-full mt-1 bg-white border border-gray-100 rounded-xl shadow-xl max-h-60 overflow-y-auto overflow-x-hidden">
                          {isWholesalerSearching ? (
                            <div className="p-4 text-center text-sm text-gray-400 flex justify-center items-center">
                              <Loader2 className="h-4 w-4 animate-spin mr-2" /> Searching...
                            </div>
                          ) : (
                            <ul className="py-2">
                              {wholesalerResults.map((ws, index) => (
                                <li 
                                  key={index} 
                                  className={cn(
                                    "px-4 py-3 cursor-pointer border-b border-gray-50 last:border-0 transition-colors",
                                    index === activeWholesalerIndex
                                      ? "bg-brand-primary-start/10 text-brand-primary-start font-semibold"
                                      : "hover:bg-brand-primary-start/5 text-gray-800 font-semibold"
                                  )}
                                  onMouseDown={(e) => {
                                    e.preventDefault(); // Prevent blur
                                    handleWholesalerSuggestionClick(ws);
                                  }}
                                >
                                  <div className="font-semibold text-gray-800 truncate flex items-center gap-2">
                                     <Truck className="h-4 w-4 text-gray-400" />
                                     {ws}
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="sm:col-span-1">
                      <Input 
                        label="Company"
                        icon={Building2}
                        name="company" 
                        autoComplete="off"
                        value={formData.company} 
                        onChange={handleChange} 
                        disabled={!isEditing}
                        error={errors.company}
                        placeholder="Manufacturer"
                      />
                    </div>
                  </div>
              </div>


              {/* Section 3: Inventory Details */}
              <div className="space-y-4">
                 <h4 className="text-sm font-bold text-gray-400 uppercase tracking-wider">Inventory Details</h4>
                 <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                     <div className="sm:col-span-1">
                      <Input
                        label="Batch No"
                        icon={Barcode}
                        name="batch_no"
                        autoComplete="off"
                        value={formData.batch_no}
                        onChange={handleChange}
                        disabled={!isEditing}
                        error={errors.batch_no}
                        placeholder="Batch Number"
                      />
                    </div>
                     <div className="sm:col-span-2">
                       <Input 
                        label="Location / Rack"
                        icon={MapPin}
                        name="location" 
                        value={formData.location} 
                        onChange={handleChange} 
                        disabled={!isEditing}
                        placeholder="Shelf Location"
                      />
                    </div>
                 </div>
                 
                 <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div>
                      <Input 
                        label="Mfg Date"
                        icon={Calendar}
                        name="manufacture_date"
                        placeholder="MM/YY (e.g. 06/26)"
                        value={mfgDateText}
                        onChange={(e) => {
                          const formatted = formatToMMYY(e.target.value);
                          setMfgDateText(formatted);
                          const parsed = parseMfgDate(formatted);
                          updateField('manufacture_date', parsed);
                        }}
                        onBlur={() => {
                          if (mfgDateText) {
                            const parsed = parseMfgDate(mfgDateText);
                            if (parsed) {
                              const formatted = formatDateToMMYY(parsed);
                              setMfgDateText(formatted);
                              updateField('manufacture_date', parsed);
                              setErrors(prev => ({ ...prev, manufacture_date: '' }));
                            } else {
                              setErrors(prev => ({ ...prev, manufacture_date: 'Invalid format. Use MM/YY' }));
                            }
                          }
                        }}
                        disabled={!isEditing}
                        error={errors.manufacture_date}
                        autoComplete="off"
                      />
                    </div>
                    <div>
                      <Input 
                        label="Expiry Date"
                        icon={Calendar}
                        name="expiry_date"
                        placeholder="MM/YY (e.g. 12/28)"
                        value={expiryDateText}
                        onChange={(e) => {
                          const formatted = formatToMMYY(e.target.value);
                          setExpiryDateText(formatted);
                          const parsed = parseExpiryDate(formatted);
                          updateField('expiry_date', parsed);
                        }}
                        onBlur={() => {
                          if (expiryDateText) {
                            const parsed = parseExpiryDate(expiryDateText);
                            if (parsed) {
                              const formatted = formatDateToMMYY(parsed);
                              setExpiryDateText(formatted);
                              updateField('expiry_date', parsed);
                              setErrors(prev => ({ ...prev, expiry_date: '' }));
                            } else {
                              setErrors(prev => ({ ...prev, expiry_date: 'Invalid format. Use MM/YY' }));
                            }
                          }
                        }}
                        disabled={!isEditing}
                        error={errors.expiry_date}
                        autoComplete="off"
                      />
                    </div>
                  </div>
              </div>


               {/* Section 4: Stock & Pricing */}
              <div className="space-y-4">
                  <h4 className="text-sm font-bold text-gray-400 uppercase tracking-wider">Stock & Pricing</h4>
                  <div className="p-6 bg-brand-bg/50 rounded-2xl border border-brand-primary-start/10 space-y-6">
                       <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                        <div>
                         <Select 
                            label="Quantity Type"
                            icon={Layers}
                            options={[
                                { value: 'Strip', label: 'Strip' },
                                { value: 'Unit', label: 'Unit' }
                            ]}
                            value={formData.quantity_type}
                            onChange={handleQuantityTypeChange}
                            disabled={!isEditing}
                         />
                        </div>
                        <div>
                          <Input
                            label="Strips per Box"
                            type="number"
                            icon={Package}
                            name="units_per_packet"
                            value={formData.units_per_packet}
                            placeholder='10'
                            onChange={handleChange}
                            disabled={formData.quantity_type === 'Unit' || !isEditing}
                            error={errors.units_per_packet}
                          />
                        </div>
                        <div>
                          <Input
                            label="Tabs per Strip"
                            type="number"
                            icon={Pill}
                            name="tabs_per_strip"
                            value={formData.tabs_per_strip}
                            placeholder='10'
                            onChange={handleChange}
                            disabled={formData.quantity_type === 'Unit' || !isEditing}
                            error={errors.tabs_per_strip}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                        <div>
                          <Input
                            label="Stock (Boxes)"
                            type="number"
                            icon={Box}
                            name="stock_packets"
                            autoComplete="off"
                            value={formData.stock_packets}
                            placeholder='0'
                            onChange={handleChange}
                            disabled={!isEditing}
                            error={errors.stock_packets}
                          />
                        </div>
                        <div>
                           <Input
                            label={`Stock (${formData.quantity_type === 'Unit' ? 'Units' : 'Loose Strips'})`}
                            type="number"
                            icon={Layers}
                            name="stock_loose"
                            value={formData.stock_loose}
                            placeholder='0'
                            onChange={handleChange}
                            disabled={formData.quantity_type === 'Unit' || !isEditing}
                          />
                        </div>
                        <div>
                           <Input
                            label="Stock (Loose Tabs)"
                            type="number"
                            icon={Pill}
                            name="stock_tabs"
                            value={formData.stock_tabs}
                            placeholder='0'
                            onChange={handleChange}
                            disabled={formData.quantity_type === 'Unit' || !isEditing}
                          />
                        </div>
                      </div>
                      
                      <div className="h-px bg-gray-200"></div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                        <div>
                          <Input
                            label="MRP"
                            type="number"
                            placeholder='0.00'
                            icon={IndianRupee}
                            name="mrp"
                            autoComplete="off"
                            value={formData.mrp}
                            onChange={handleChange}
                            disabled={!isEditing}
                            error={errors.mrp}
                          />
                        </div>
                        <div>
                          <Input
                            label="Purchase Price"
                            type="number"
                            placeholder='0.00'
                            icon={IndianRupee}
                            name="purchase_price"
                            autoComplete="off"
                            value={formData.purchase_price}
                            onChange={handleChange}
                            disabled={!isEditing}
                            error={errors.purchase_price}
                          />
                        </div>
                      </div>
                      
                      <div className="h-px bg-gray-200"></div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                        <div>
                          <Input
                            label="HSN Code"
                            placeholder="e.g. 3004"
                            icon={Barcode}
                            name="hsn_code"
                            autoComplete="off"
                            value={formData.hsn_code || ''}
                            onChange={handleChange}
                            disabled={!isEditing}
                          />
                        </div>
                        <div>
                          <Select
                            label="GST Rate (%)"
                            icon={Layers}
                            options={[
                              { value: '0', label: '0% (Exempt)' },
                              { value: '5', label: '5%' },
                              { value: '12', label: '12%' },
                              { value: '18', label: '18%' },
                              { value: '28', label: '28%' }
                            ]}
                            value={formData.gst_rate?.toString() || '12'}
                            onChange={(val) => updateField('gst_rate', parseInt(val) || 0)}
                            disabled={!isEditing}
                          />
                        </div>
                      </div>
                  </div>
              </div>

              <div className="mt-8 pt-6 border-t border-gray-100 flex gap-4 justify-end">
                {isEditing ? (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={handleCancelEdit}
                      className="w-full sm:w-auto text-gray-500 hover:text-gray-700 hover:bg-gray-100"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      variant="primary" 
                      disabled={loading}
                      className="w-full sm:w-auto shadow-xl shadow-brand-primary-start/20"
                    >
                      {loading ? (
                        <>
                          <Loader2 className="animate-spin -ml-1 mr-2 h-4 w-4" />
                          Saving...
                        </>
                      ) : (initialData ? 'Save Changes' : 'Save Medicine')}
                    </Button>
                  </>
                ) : (
                   <Button
                    type="button"
                    variant="primary"
                    onClick={onClose}
                    className="w-full sm:w-auto"
                  >
                    Close
                  </Button>
                )}
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AddMedicineModal;  

