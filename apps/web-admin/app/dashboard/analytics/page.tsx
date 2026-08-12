"use client";

import React from "react";
import { LineChart, Activity, TrendingUp, Users } from "lucide-react";

export default function AnalyticsPage() {
  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-xl bg-indigo-100 flex items-center justify-center">
          <LineChart className="h-5 w-5 text-indigo-600" />
        </div>
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">Analytics Overview</h2>
          <p className="text-sm text-slate-500">Monitor platform usage and student performance.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex items-start gap-4">
          <div className="h-12 w-12 rounded-full bg-blue-50 flex items-center justify-center shrink-0">
            <Users className="h-6 w-6 text-blue-500" />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-500">Active Students</p>
            <h3 className="text-2xl font-bold text-slate-800 mt-1">2,845</h3>
            <p className="text-xs font-medium text-emerald-500 mt-1 flex items-center gap-1">
              <TrendingUp className="h-3 w-3" /> +4.2%
            </p>
          </div>
        </div>
        
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex items-start gap-4">
          <div className="h-12 w-12 rounded-full bg-indigo-50 flex items-center justify-center shrink-0">
            <Activity className="h-6 w-6 text-indigo-500" />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-500">Sessions Today</p>
            <h3 className="text-2xl font-bold text-slate-800 mt-1">1,452</h3>
            <p className="text-xs font-medium text-emerald-500 mt-1 flex items-center gap-1">
              <TrendingUp className="h-3 w-3" /> +10.0%
            </p>
          </div>
        </div>

        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex items-start gap-4">
          <div className="h-12 w-12 rounded-full bg-amber-50 flex items-center justify-center shrink-0">
            <LineChart className="h-6 w-6 text-amber-500" />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-500">Avg. Score</p>
            <h3 className="text-2xl font-bold text-slate-800 mt-1">645</h3>
            <p className="text-xs font-medium text-rose-500 mt-1 flex items-center gap-1">
              <TrendingUp className="h-3 w-3 rotate-180" /> -1.1%
            </p>
          </div>
        </div>
      </div>
      
      <div className="bg-white rounded-xl border border-slate-200 p-8 shadow-sm text-center">
        <LineChart className="h-16 w-16 text-slate-200 mx-auto mb-4" />
        <h3 className="text-lg font-semibold text-slate-700">Detailed Analytics Coming Soon</h3>
        <p className="text-slate-500 mt-2 max-w-md mx-auto">
          We are building comprehensive charts to help you track student progress over time.
        </p>
      </div>
    </div>
  );
}
