import React from 'react';
import { Link } from 'react-router-dom';
import { GraduationCap, Users } from 'lucide-react';
import { Footer } from '../components/Footer';

/** First page: faculty and administrators go to the login, students to their phone page. */
export const Landing: React.FC = () => (
  <div className="flex h-screen h-[100dvh] w-full flex-col overflow-y-auto bg-pvpsit-bg">
    <div className="flex flex-1 shrink-0 items-center justify-center px-4 py-6 sm:py-8">
      <div className="w-full max-w-md rounded-xl border border-pvpsit-border bg-pvpsit-card p-5 shadow-sm sm:p-8">
        <div className="mb-6 flex flex-col items-center sm:mb-8">
          <img src="/pvpsit_logo.png" alt="PVPSIT Logo" className="mb-3 h-24 w-24 object-contain drop-shadow-sm sm:h-36 sm:w-36" />
          <h1 className="text-center text-xl font-bold text-pvpsit-blue">PVPSIT Smart Attendance</h1>
          <p className="mt-1 text-center text-xs font-medium text-slate-500">Who are you?</p>
        </div>
        <div className="space-y-3">
          <Link
            to="/login"
            className="flex items-center rounded-xl border-2 border-pvpsit-blue bg-pvpsit-blue px-5 py-4 text-white transition-colors hover:bg-blue-700"
          >
            <Users className="mr-4 h-7 w-7 shrink-0" />
            <span>
              <span className="block text-base font-bold">For Faculty</span>
              <span className="block text-xs font-medium text-blue-100">Faculty and administrators sign in</span>
            </span>
          </Link>
          <Link
            to="/student"
            className="flex items-center rounded-xl border-2 border-pvpsit-blue bg-white px-5 py-4 text-pvpsit-blue transition-colors hover:bg-blue-50"
          >
            <GraduationCap className="mr-4 h-7 w-7 shrink-0" />
            <span>
              <span className="block text-base font-bold">For Students</span>
              <span className="block text-xs font-medium text-slate-500">Mark attendance with your phone</span>
            </span>
          </Link>
        </div>
      </div>
    </div>
    <Footer />
  </div>
);
