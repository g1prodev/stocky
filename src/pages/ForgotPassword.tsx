import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { motion } from 'framer-motion';
import { Mail, ArrowRight, Loader2, ArrowLeft, KeyRound, CheckCircle } from 'lucide-react';

const ForgotPassword = () => {
    const [email, setEmail] = useState('');
    const [loading, setLoading] = useState(false);
    const [submitted, setSubmitted] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);

        try {
            // 1. Check if email exists
            const { data: emailExists, error: checkError } = await supabase.rpc('check_email_exists', { 
                email_input: email 
            });

            if (checkError) {
                console.error("Email check error:", checkError);
                // Fallback: If RPC fails, proceed solely with resetPasswordForEmail to not block user
                // or throw error depending on strictness. Let's log and proceed for robustness, 
                // but if the goal is to explicitly SHOW "Email not found", we should handle false.
            }

            if (emailExists === false) {
                 throw new Error("No account found with this email address.");
            }

            // 2. Send Reset Link
            const { error } = await supabase.auth.resetPasswordForEmail(email, {
                redirectTo: `${window.location.origin}/reset-password`,
            });

            if (error) throw error;

            setSubmitted(true);
        } catch (err: any) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    if (submitted) {
        return (
            <div className="relative min-h-screen w-full overflow-hidden bg-[#FFF8F4] flex items-center justify-center font-sans">
                 {/* --- BACKGROUND ANIMATIONS --- */}
                <div className="absolute inset-0 w-full h-full z-0 pointer-events-none">
                    <motion.div
                    animate={{ x: [0, 50, 0], y: [0, -30, 0], scale: [1, 1.1, 1] }}
                    transition={{ duration: 15, repeat: Infinity, ease: "linear" }}
                    className="absolute top-[10%] left-[20%] w-[400px] h-[400px] bg-green-200/20 rounded-full blur-[100px]"
                    />
                </div>

                <motion.div 
                    initial={{ scale: 0.9, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    className="relative z-10 w-full max-w-md p-6"
                >
                    <div className="bg-white/60 backdrop-blur-xl border border-white/60 p-8 rounded-3xl shadow-xl shadow-green-900/5 text-center">
                        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-green-100/50 text-green-600 mb-6 mx-auto">
                            <CheckCircle className="w-8 h-8" />
                        </div>
                        <h2 className="text-2xl font-bold text-gray-800 mb-2">Check your email</h2>
                        <p className="text-gray-600 mb-8">
                            We've sent a password reset link to <br/>
                            <span className="font-semibold text-gray-800">{email}</span>
                        </p>
                        
                        <Link 
                            to="/login"
                            className="w-full py-3.5 px-4 bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 rounded-xl font-bold transition-all flex items-center justify-center gap-2"
                        >
                           <ArrowLeft className="w-4 h-4" /> Back to Login
                        </Link>
                    </div>
                </motion.div>
            </div>
        )
    }

    return (
        <div className="relative min-h-screen w-full overflow-hidden bg-[#FFF8F4] flex items-center justify-center font-sans selection:bg-orange-200">
            
            {/* --- BACKGROUND ANIMATIONS --- */}
            <div className="absolute inset-0 w-full h-full z-0 pointer-events-none">
                <motion.div
                    animate={{ x: [0, 100, 0], y: [0, -50, 0], scale: [1, 1.2, 1] }}
                    transition={{ duration: 20, repeat: Infinity, ease: "linear" }}
                    className="absolute top-[-10%] right-[-10%] w-[500px] h-[500px] bg-orange-300/30 rounded-full blur-[100px]"
                />
                 <motion.div
                    animate={{ x: [0, -50, 0], y: [0, 50, 0] }}
                    transition={{ duration: 12, repeat: Infinity, ease: "linear" }}
                    className="absolute bottom-[10%] left-[-10%] w-[300px] h-[300px] bg-red-200/20 rounded-full blur-[80px]"
                />
            </div>

            <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6 }}
                className="relative z-10 w-full max-w-md p-6"
            >
                <div className="bg-white/60 backdrop-blur-xl border border-white/60 p-8 rounded-3xl shadow-xl shadow-orange-900/5">
                    
                    <div className="text-center mb-8">
                        <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-orange-100 text-orange-600 mb-4 shadow-sm">
                            <KeyRound className="w-6 h-6" />
                        </div>
                        <h2 className="text-2xl font-bold text-gray-800">Forgot Password?</h2>
                        <p className="text-gray-500 text-sm mt-2">
                            Enter your email address and we'll send you a link to reset your password.
                        </p>
                    </div>

                    {error && (
                        <div className="mb-6 p-3 rounded-xl bg-red-50/80 border border-red-100 text-xs text-red-600 text-center font-medium flex items-center justify-center gap-2">
                            {error}
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="space-y-6">
                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-gray-600 ml-1">Email Address</label>
                            <div className="relative group">
                                <Mail className="absolute left-4 top-3.5 w-4 h-4 text-gray-400 group-focus-within:text-orange-500 transition-colors" />
                                <input
                                    type="email"
                                    required
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    placeholder="Enter your email"
                                    className="w-full pl-10 pr-4 py-3 bg-white/50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all placeholder:text-gray-400 text-sm text-gray-800"
                                />
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full py-3.5 px-4 bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600 text-white rounded-xl font-medium shadow-lg shadow-orange-600/20 transition-all transform active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
                        >
                            {loading ? (
                                <Loader2 className="w-5 h-5 animate-spin" />
                            ) : (
                                <>
                                    Send Reset Link <ArrowRight className="w-4 h-4" />
                                </>
                            )}
                        </button>
                    </form>

                    <div className="mt-8 pt-6 border-t border-gray-200/60 text-center">
                        <Link 
                            to="/login"
                            className="text-sm font-semibold text-gray-600 hover:text-gray-800 flex items-center justify-center gap-2 transition-colors"
                        >
                            <ArrowLeft className="w-4 h-4" /> Back to Login
                        </Link>
                    </div>

                </div>
            </motion.div>
        </div>
    );
};

export default ForgotPassword;
