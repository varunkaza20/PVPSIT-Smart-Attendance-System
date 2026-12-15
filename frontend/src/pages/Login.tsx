import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import axios from 'axios';
import { useAuth } from '../contexts/AuthContext';
import { Footer } from '../components/Footer';

export const Login: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ employeeId: '', password: '' });
  const [errors, setErrors] = useState<{ employeeId?: string; password?: string }>({});

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return; // a double click must not send two sign-ins
    const found = {
      employeeId: form.employeeId.trim() ? undefined : 'Employee ID is required.',
      password: form.password ? undefined : 'Password is required.'
    };
    setErrors(found);
    if (found.employeeId || found.password) return;
    const data = form;
    setLoading(true);
    try {
      const response = await axios.post('/api/auth/login', {
        employeeId: data.employeeId.trim(),
        password: data.password
      });

      const { token, user } = response.data;
      login(token, user);
      toast.success('Login successful! Welcome back.');

      // Redirect depending on user role
      if (user.role === 'ADMIN') {
        navigate('/admin/faculty');
      } else {
        navigate('/take-attendance');
      }
    } catch (err: any) {
      const errMsg = err.response?.data?.message || 'Invalid Employee ID or Password.';
      toast.error(errMsg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-screen h-[100dvh] w-full flex-col overflow-y-auto bg-pvpsit-bg">
      <div className="flex flex-1 shrink-0 items-center justify-center px-4 py-6 sm:py-8">
      <div className="w-full max-w-md bg-pvpsit-card rounded-xl border border-pvpsit-border shadow-sm p-5 sm:p-8">
        
        {/* LOGO & TITLE */}
        <div className="flex flex-col items-center mb-6 sm:mb-8">
          <img 
            src="/pvpsit_logo.png" 
            alt="PVPSIT Logo" 
            className="w-24 h-24 sm:w-36 sm:h-36 object-contain mb-3 drop-shadow-sm" 
          />
          <h2 className="text-xl font-bold text-pvpsit-blue text-center">
            PVPSIT Smart Attendance
          </h2>
          <p className="text-xs text-slate-500 font-medium text-center mt-1">
            Faculty & Administrator Login Portal
          </p>
        </div>

        {/* LOGIN FORM */}
        <form onSubmit={onSubmit} noValidate className="space-y-6">
          <div>
            <label className="block text-sm font-semibold text-pvpsit-dark mb-2" htmlFor="employeeId">
              Employee ID
            </label>
            <input
              id="employeeId"
              type="text"
              className={`w-full px-4 py-3 text-sm border rounded-lg focus:outline-none focus:border-pvpsit-blue bg-slate-50 ${
                errors.employeeId ? 'border-pvpsit-danger' : 'border-pvpsit-border'
              }`}
              placeholder="e.g. FAC001 / ADMIN001"
              value={form.employeeId}
              onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
            />
            {errors.employeeId && (
              <p className="text-xs text-pvpsit-danger mt-1">
                {errors.employeeId}
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm font-semibold text-pvpsit-dark mb-2" htmlFor="password">
              Password
            </label>
            <input
              id="password"
              type="password"
              className={`w-full px-4 py-3 text-sm border rounded-lg focus:outline-none focus:border-pvpsit-blue bg-slate-50 ${
                errors.password ? 'border-pvpsit-danger' : 'border-pvpsit-border'
              }`}
              placeholder="••••••••"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
            {errors.password && (
              <p className="text-xs text-pvpsit-danger mt-1">
                {errors.password}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-pvpsit-blue hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition-colors disabled:bg-blue-400 disabled:cursor-not-allowed"
          >
            {loading ? 'Authenticating...' : 'LOGIN'}
          </button>
        </form>
      </div>
      </div>
      <Footer />
    </div>
  );
};
