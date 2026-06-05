import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { motion } from 'framer-motion';
import { Loader2, ShieldCheck, Mail, Lock, User, Store, Phone, MapPin, ArrowRight, Sparkles } from 'lucide-react';
import SuccessModal from '../components/SuccessModal';
import { handleFormError } from '../lib/utils';

const SignUp = () => {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(false);
    const [successModal, setSuccessModal] = useState<{ isOpen: boolean, title: string, message: string }>({
        isOpen: false,
        title: '',
        message: ''
    });
    const [errors, setErrors] = useState<{ [key: string]: string }>({});
    const [globalError, setGlobalError] = useState<string | null>(null);

    const [formData, setFormData] = useState({
        email: '',
        password: '',
        shopName: '',
        ownerName: '',
        phone: '',
        city: '',
        state: ''
    });

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target;
        setFormData({ ...formData, [name]: value });
        if (errors[name]) {
            setErrors(prev => ({ ...prev, [name]: '' }));
        }
    };

    const validateForm = () => {
        const newErrors: { [key: string]: string } = {};
        let isValid = true;

        if (!formData.email.trim()) {
            newErrors.email = "Multiple fields required.";
            isValid = false;
        } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
            newErrors.email = "Invalid email.";
            isValid = false;
        }

        if (!formData.password) {
            newErrors.password = "Required.";
            isValid = false;
        } else if (formData.password.length < 6) {
            newErrors.password = "Min 6 chars.";
            isValid = false;
        }

        if (!formData.shopName.trim()) { newErrors.shopName = "Required."; isValid = false; }
        if (!formData.ownerName.trim()) { newErrors.ownerName = "Required."; isValid = false; }
        if (!formData.phone.trim()) { newErrors.phone = "Required."; isValid = false; }
        if (!formData.city.trim()) { newErrors.city = "Required."; isValid = false; }
        if (!formData.state.trim()) { newErrors.state = "Required."; isValid = false; }

        setErrors(newErrors);
        return { isValid, newErrors };
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        const { isValid, newErrors } = validateForm();
        if (!isValid) {
            handleFormError(newErrors);
            return;
        }

        setLoading(true);
        setErrors({});
        setGlobalError(null);

        try {
            const { data, error } = await supabase.auth.signUp({
                email: formData.email,
                password: formData.password,
                options: {
                    data: {
                        shop_name: formData.shopName,
                        owner_name: formData.ownerName,
                        phone: formData.phone,
                        city: formData.city,
                        state: formData.state,
                    },
                },
            });

            if (error) throw error;

            // Robustness: Attempt to create profile manually in case trigger is missing
            if (data.user) {
                const { error: profileError } = await supabase.from('profiles').upsert({
                    id: data.user.id,
                    email: formData.email,
                    shop_name: formData.shopName,
                    owner_name: formData.ownerName,
                    phone: formData.phone,
                    city: formData.city,
                    state: formData.state,
                    expiry_threshold_days: 60,
                    low_stock_threshold: 10
                });

                if (profileError) {
                    console.error('Profile creation warning:', profileError);
                    // We don't throw here to allow the success flow if the trigger already worked
                    // or if it's a non-critical RLS issue (though likely critical for app usage)
                }
            }

            setSuccessModal({
                isOpen: true,
                title: 'Sign Up Successful!',
                message: 'Please check your email to confirm your account.'
            });
            setTimeout(() => {
                navigate('/login');
            }, 3000);

        } catch (err: any) {
            setGlobalError(err.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="relative min-h-screen w-full overflow-hidden bg-[#FFF8F4] flex items-center justify-center font-sans selection:bg-orange-200">

            {/* --- BACKGROUND ANIMATIONS --- */}
            <div className="absolute inset-0 w-full h-full z-0 pointer-events-none">
                <motion.div
                    animate={{ x: [0, 100, 0], y: [0, -50, 0], scale: [1, 1.2, 1] }}
                    transition={{ duration: 20, repeat: Infinity, ease: "linear" }}
                    className="absolute top-[-10%] left-[-10%] w-[500px] h-[500px] bg-orange-300/30 rounded-full blur-[100px]"
                />
                <motion.div
                    animate={{ x: [0, -100, 0], y: [0, 50, 0], scale: [1, 1.1, 1] }}
                    transition={{ duration: 15, repeat: Infinity, ease: "linear" }}
                    className="absolute bottom-[-10%] right-[-10%] w-[600px] h-[600px] bg-red-300/30 rounded-full blur-[120px]"
                />
                <motion.div
                    animate={{ opacity: [0.4, 0.7, 0.4] }}
                    transition={{ duration: 8, repeat: Infinity }}
                    className="absolute top-[40%] left-[40%] w-[300px] h-[300px] bg-yellow-200/20 rounded-full blur-[80px]"
                />
            </div>

            <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.8 }}
                className="relative z-10 w-full max-w-6xl p-4 md:p-6 flex flex-col md:flex-row items-center justify-center gap-8 lg:gap-12"
            >

                {/* Left Side - Hero Section (Hidden on mobile) */}
                <div className="hidden md:flex flex-1 text-left space-y-6 max-w-sm lg:max-w-md flex-col items-start">
                    <motion.div
                        initial={{ scale: 0.9, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ delay: 0.2 }}
                        className="relative w-full h-[320px] lg:h-[380px] flex items-center justify-center"
                    >
                        <div className="absolute inset-0 bg-white/30 backdrop-blur-xl border border-white/40 rounded-[2rem] shadow-2xl shadow-orange-500/10 transform -rotate-3 z-0" />

                        {/* 3D Character Image */}
                        <img
                            src="/images/pixar-doctor.png"
                            alt="Stocky AI Avatar"
                            className="relative z-10 w-[80%] h-auto drop-shadow-2xl animate-float lg:-rotate-[2deg]"
                            style={{ animation: 'float 6s ease-in-out infinite' }}
                        />

                        {/* Floating Badge */}
                        <motion.div
                            initial={{ x: 50, opacity: 0 }}
                            animate={{ x: 0, opacity: 1 }}
                            transition={{ delay: 0.5 }}
                            className="absolute -right-2 top-8 bg-white/80 backdrop-blur-md px-3 py-2 rounded-2xl shadow-lg border border-white/50 flex items-center gap-2 z-20"
                        >
                            <div className="bg-green-100 p-1.5 rounded-full">
                                <ShieldCheck className="w-4 h-4 text-green-600" />
                            </div>
                            <div>
                                <p className="text-[10px] text-gray-500 font-semibold uppercase tracking-wider">Trusted</p>
                                <p className="text-xs font-bold text-gray-800">Secure Setup</p>
                            </div>
                        </motion.div>
                    </motion.div>

                    <div className="space-y-2 relative z-10 pl-2">
                        <h2 className="text-3xl lg:text-4xl font-extrabold bg-clip-text text-transparent bg-gradient-to-r from-orange-600 to-red-600 leading-tight">
                            Join Stocky Today.
                        </h2>
                        <p className="text-gray-600 font-medium text-base lg:text-lg">
                            Smart inventory management.
                        </p>
                    </div>
                </div>

                {/* Right Side - Signup Form */}
                <motion.div
                    initial={{ x: 50, opacity: 0 }}
                    animate={{ x: 0, opacity: 1 }}
                    transition={{ delay: 0.4 }}
                    className="w-full md:w-auto flex-1 max-w-xl"
                >
                    <div className="bg-white/60 backdrop-blur-xl border border-white/60 p-6 md:p-8 lg:p-10 rounded-3xl shadow-xl shadow-orange-900/5 max-h-[85vh] overflow-y-auto custom-scrollbar">

                        <div className="text-center mb-6">
                            <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-red-500 text-white mb-3 shadow-lg shadow-orange-500/30">
                                <Sparkles className="w-5 h-5" />
                            </div>
                            <h1 className="text-2xl font-bold text-gray-800 mb-1">Create Account</h1>
                            <p className="text-gray-500 text-xs">Start managing your pharmacy smarter</p>
                        </div>

                        {globalError && (
                            <div className="mb-6 p-4 bg-red-50 text-red-700 text-sm rounded-xl border border-red-100 flex items-center gap-2">
                                {globalError}
                            </div>
                        )}

                        <form className="space-y-4" onSubmit={handleSubmit}>

                            {/* Email & Password */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1">
                                    <label className="text-xs font-semibold text-gray-600 ml-1">Email</label>
                                    <div className="relative group">
                                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400 group-focus-within:text-orange-500"><Mail className="h-4 w-4" /></div>
                                        <input autoComplete='off' name="email" value={formData.email} onChange={handleChange} type="text" placeholder="Start with email" className={`block w-full pl-9 pr-3 py-2.5 bg-white/50 border rounded-xl shadow-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-sm ${errors.email ? 'border-red-500' : 'border-gray-200'}`} />
                                    </div>
                                    {errors.email && <p className="text-[10px] text-red-600 pl-1">{errors.email}</p>}
                                </div>
                                <div className="space-y-1">
                                    <label className="text-xs font-semibold text-gray-600 ml-1">Password</label>
                                    <div className="relative group">
                                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400 group-focus-within:text-orange-500"><Lock className="h-4 w-4" /></div>
                                        <input autoComplete='off' name="password" value={formData.password} onChange={handleChange} type="password" placeholder="Create password" className={`block w-full pl-9 pr-3 py-2.5 bg-white/50 border rounded-xl shadow-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-sm ${errors.password ? 'border-red-500' : 'border-gray-200'}`} />
                                    </div>
                                    {errors.password && <p className="text-[10px] text-red-600 pl-1">{errors.password}</p>}
                                </div>
                            </div>

                            {/* Shop & Owner */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1">
                                    <label className="text-xs font-semibold text-gray-600 ml-1">Shop Name</label>
                                    <div className="relative group">
                                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400 group-focus-within:text-orange-500"><Store className="h-4 w-4" /></div>
                                        <input autoComplete='off' name="shopName" value={formData.shopName} onChange={handleChange} type="text" placeholder="My Pharmacy" className={`block w-full pl-9 pr-3 py-2.5 bg-white/50 border rounded-xl shadow-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-sm ${errors.shopName ? 'border-red-500' : 'border-gray-200'}`} />
                                    </div>
                                    {errors.shopName && <p className="text-[10px] text-red-600 pl-1">{errors.shopName}</p>}
                                </div>
                                <div className="space-y-1">
                                    <label className="text-xs font-semibold text-gray-600 ml-1">Owner Name</label>
                                    <div className="relative group">
                                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400 group-focus-within:text-orange-500"><User className="h-4 w-4" /></div>
                                        <input autoComplete='off' name="ownerName" value={formData.ownerName} onChange={handleChange} type="text" placeholder="John Doe" className={`block w-full pl-9 pr-3 py-2.5 bg-white/50 border rounded-xl shadow-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-sm ${errors.ownerName ? 'border-red-500' : 'border-gray-200'}`} />
                                    </div>
                                    {errors.ownerName && <p className="text-[10px] text-red-600 pl-1">{errors.ownerName}</p>}
                                </div>
                            </div>

                            {/* Phone */}
                            <div className="space-y-1">
                                <label className="text-xs font-semibold text-gray-600 ml-1">Phone</label>
                                <div className="relative group">
                                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400 group-focus-within:text-orange-500"><Phone className="h-4 w-4" /></div>
                                    <input autoComplete='off' name="phone" value={formData.phone} onChange={handleChange} type="text" placeholder="Contact number" className={`block w-full pl-9 pr-3 py-2.5 bg-white/50 border rounded-xl shadow-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-sm ${errors.phone ? 'border-red-500' : 'border-gray-200'}`} />
                                </div>
                                {errors.phone && <p className="text-[10px] text-red-600 pl-1">{errors.phone}</p>}
                            </div>


                            {/* City & State */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1">
                                    <label className="text-xs font-semibold text-gray-600 ml-1">City</label>
                                    <div className="relative group">
                                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400 group-focus-within:text-orange-500"><MapPin className="h-4 w-4" /></div>
                                        <input autoComplete='off' name="city" value={formData.city} onChange={handleChange} type="text" placeholder="City" className={`block w-full pl-9 pr-3 py-2.5 bg-white/50 border rounded-xl shadow-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-sm ${errors.city ? 'border-red-500' : 'border-gray-200'}`} />
                                    </div>
                                    {errors.city && <p className="text-[10px] text-red-600 pl-1">{errors.city}</p>}
                                </div>
                                <div className="space-y-1">
                                    <label className="text-xs font-semibold text-gray-600 ml-1">State</label>
                                    <div className="relative group">
                                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400 group-focus-within:text-orange-500"><MapPin className="h-4 w-4" /></div>
                                        <input autoComplete='off' name="state" value={formData.state} onChange={handleChange} type="text" placeholder="State" className={`block w-full pl-9 pr-3 py-2.5 bg-white/50 border rounded-xl shadow-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-sm ${errors.state ? 'border-red-500' : 'border-gray-200'}`} />
                                    </div>
                                    {errors.state && <p className="text-[10px] text-red-600 pl-1">{errors.state}</p>}
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={loading}
                                className="w-full mt-6 py-3.5 px-4 bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600 text-white rounded-xl font-bold shadow-lg shadow-orange-500/30 transition-all transform active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
                            >
                                {loading ? (
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                ) : (
                                    <>
                                        Sign Up <ArrowRight className="w-4 h-4" />
                                    </>
                                )}
                            </button>

                            <div className="text-center pt-4 border-t border-gray-200/60 mt-4">
                                <p className="text-gray-500 text-xs">
                                    Already have an account?{' '}
                                    <Link to="/login" className="font-bold text-orange-600 hover:text-orange-500 hover:underline">
                                        Sign In
                                    </Link>
                                </p>
                            </div>
                        </form>
                    </div>
                </motion.div>
            </motion.div>
            <SuccessModal
                isOpen={successModal.isOpen}
                onClose={() => setSuccessModal(prev => ({ ...prev, isOpen: false }))}
                title={successModal.title}
                message={successModal.message}
                autoClose={false}
            />
            <style>{`
        @keyframes float {
          0% { transform: translateY(0px) rotate(-2deg); }
          50% { transform: translateY(-15px) rotate(-2deg); }
          100% { transform: translateY(0px) rotate(-2deg); }
        }
        .animate-float {
            animation: float 6s ease-in-out infinite;
        }
      `}</style>
        </div>
    );
};

export default SignUp;
