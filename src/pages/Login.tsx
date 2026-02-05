import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { motion } from 'framer-motion';
import { Lock, Mail, Loader2, ArrowRight, HeartPulse, ShieldCheck } from 'lucide-react';

const Login = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });
    
    if (errors[name as keyof typeof errors]) {
      setErrors(prev => ({ ...prev, [name]: undefined, form: undefined }));
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrors({});

    const newErrors: typeof errors = {};
    if (!formData.email) {
      newErrors.email = 'Email is required';
    } else if (!/\S+@\S+\.\S+/.test(formData.email)) {
      newErrors.email = 'Please enter a valid email address';
    }

    if (!formData.password) {
      newErrors.password = 'Password is required';
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      setLoading(false);
      return;
    }

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: formData.email,
        password: formData.password,
      });

      if (error) {
         if (error.message.includes("Email not confirmed")) {
             throw new Error("Please confirm your email before logging in.");
         }
         if (error.status === 400 || error.message.includes("Invalid login credentials")) {
             throw new Error("Incorrect email or password.");
        }
        throw error;
      }
      
      navigate('/dashboard');
    } catch (err: any) {
      setErrors({ form: err.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#FFF8F4] flex items-center justify-center font-sans selection:bg-orange-200">

      {/* --- BACKGROUND ANIMATIONS --- */}
      <div className="absolute inset-0 w-full h-full z-0 pointer-events-none">
        {/* Orange Blob */}
        <motion.div
          animate={{ x: [0, 100, 0], y: [0, -50, 0], scale: [1, 1.2, 1] }}
          transition={{ duration: 20, repeat: Infinity, ease: "linear" }}
          className="absolute top-[-10%] left-[-10%] w-[500px] h-[500px] bg-orange-300/30 rounded-full blur-[100px]"
        />
        {/* Red/Peach Blob */}
        <motion.div
          animate={{ x: [0, -100, 0], y: [0, 50, 0], scale: [1, 1.1, 1] }}
          transition={{ duration: 15, repeat: Infinity, ease: "linear" }}
          className="absolute bottom-[-10%] right-[-10%] w-[600px] h-[600px] bg-red-300/30 rounded-full blur-[120px]"
        />
        {/* Yellow Accent */}
        <motion.div
          animate={{ opacity: [0.4, 0.7, 0.4] }}
          transition={{ duration: 8, repeat: Infinity }}
          className="absolute top-[40%] left-[40%] w-[300px] h-[300px] bg-yellow-200/20 rounded-full blur-[80px]"
        />
      </div>

      {/* --- MAIN GLASS CONTAINER --- */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8 }}
        className="relative z-10 w-full max-w-5xl p-4 md:p-8 flex flex-col md:flex-row items-center justify-center gap-12"
      >

        {/* LEFT SIDE: 3D Avatar & Intro */}
        <div className="hidden md:flex flex-1 text-left space-y-6 max-w-md flex-col items-start">
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.2 }}
            className="relative w-full h-[350px] flex items-center justify-center"
          >
            {/* 3D Glass Card Background behind Avatar */}
            <div className="absolute inset-0 bg-white/30 backdrop-blur-xl border border-white/40 rounded-[2rem] shadow-2xl shadow-orange-500/10 transform -rotate-6 z-0" />

            {/* 3D Avatar Image */}
            <img
              src="/images/pixar-doctor.png"
              alt="Stocky AI Avatar"
              className="relative z-10 w-[75%] h-auto drop-shadow-2xl animate-float -rotate-[2deg]"
              style={{ animation: 'float 6s ease-in-out infinite' }}
            />

            {/* Floating Badge */}
            <motion.div
              initial={{ x: 50, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ delay: 0.5 }}
              className="absolute -right-4 top-10 bg-white/80 backdrop-blur-md p-3 rounded-2xl shadow-lg border border-white/50 flex items-center gap-2 z-20"
            >
              <div className="bg-green-100 p-1.5 rounded-full">
                <ShieldCheck className="w-5 h-5 text-green-600" />
              </div>
              <div className="text-xs">
                 <p className="font-bold text-gray-800">Trusted Partner</p>
                 <p className="text-gray-500">Verified Secure</p>
              </div>
            </motion.div>
          </motion.div>

          <div className="space-y-2 relative z-10 pl-4">
            <h1 className="text-4xl md:text-5xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-orange-600 to-red-600 leading-tight">
              Welcome to Stocky.
            </h1>
            <p className="text-lg text-gray-600 font-medium">
              Your personal pharmacy assistant. <br />
              <span className="text-sm font-normal text-gray-500">Smart inventory & billing management.</span>
            </p>
          </div>
        </div>

        {/* RIGHT SIDE: Glass Login Form */}
        <motion.div
          initial={{ x: 50, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ delay: 0.4 }}
          className="w-full max-w-sm"
        >
          <div className="bg-white/60 backdrop-blur-xl border border-white/60 p-8 rounded-3xl shadow-xl shadow-orange-900/5">
            <div className="text-center mb-8">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-gradient-to-br from-orange-500 to-red-500 text-white mb-4 shadow-lg shadow-orange-500/30">
                <HeartPulse className="w-6 h-6" />
              </div>
              <h2 className="text-2xl font-bold text-gray-800">Welcome Back</h2>
              <p className="text-gray-500 text-sm mt-1">Access your pharmacy dashboard</p>
            </div>

            {errors.form && (
              <div className="mb-6 p-3 rounded-xl bg-red-50/80 border border-red-100 text-xs text-red-600 text-center font-medium">
                {errors.form}
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-5">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-600 ml-1">Email</label>
                <div className="relative group">
                  <Mail className="absolute left-4 top-3.5 w-4 h-4 text-gray-400 group-focus-within:text-orange-500 transition-colors" />
                  <input
                    type="text"
                    name="email"
                    autoComplete='off'
                    value={formData.email}
                    onChange={handleChange}
                    placeholder="pharmacy@example.com"
                    className="w-full pl-10 pr-4 py-3 bg-white/50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all placeholder:text-gray-400 text-sm text-gray-800"
                  />
                </div>
                 {errors.email && <p className="text-xs text-red-600 pl-1">{errors.email}</p>}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-600 ml-1">Password</label>
                <div className="relative group">
                  <Lock className="absolute left-4 top-3.5 w-4 h-4 text-gray-400 group-focus-within:text-orange-500 transition-colors" />
                  <input
                    type="password"
                    name="password"
                    autoComplete='off'
                    value={formData.password}
                    onChange={handleChange}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-4 py-3 bg-white/50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all placeholder:text-gray-400 text-sm text-gray-800"
                  />
                </div>
                {errors.password && <p className="text-xs text-red-600 pl-1">{errors.password}</p>}
              </div>

              <div className="flex items-center justify-between pt-1">
                 <div className="flex items-center">
                    <input
                        id="remember-me"
                        name="remember-me"
                        type="checkbox"
                        className="h-3.5 w-3.5 text-orange-600 focus:ring-orange-500 border-gray-300 rounded cursor-pointer"
                    />
                    <label htmlFor="remember-me" className="ml-2 block text-xs text-gray-600 cursor-pointer select-none">
                        Remember me
                    </label>
                </div>

                <div className="text-xs">
                    <Link to="/forgot-password" className="font-semibold text-orange-600 hover:text-orange-500 hover:underline">
                        Forgot password?
                    </Link>
                </div>
            </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 px-4 bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600 text-white rounded-xl font-medium shadow-lg shadow-orange-600/20 transition-all transform active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
              >
                {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : (
                  <>
                    Sign In <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            <div className="mt-8 pt-6 border-t border-gray-200/60 text-center">
              <p className="text-xs text-gray-500">
                New to Stocky?{' '}
                <Link to="/signup" className="text-orange-600 font-semibold hover:text-orange-700 transition-colors">
                  Create account
                </Link>
              </p>
            </div>
          </div>

          {/* Privacy Note */}
          <div className="mt-6 text-center">
            <p className="text-[10px] text-gray-400 flex items-center justify-center gap-1.5">
              <Lock className="w-3 h-3" /> Encrypted & Private. Secured by Stocky.
            </p>
          </div>
        </motion.div>

      </motion.div>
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

export default Login;
