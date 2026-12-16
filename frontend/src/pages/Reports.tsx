import React, { useState } from 'react';
import { ReportTab } from '../types/reports';
import { SubjectsReport } from '../components/reports/SubjectsReport';
import { CustomReport } from '../components/reports/CustomReport';
import { DefaultersReport } from '../components/reports/DefaultersReport';
import { EXPORT_SLOT_ID } from '../components/reports/ExportButtons';

const TABS: { id: ReportTab; label: string }[] = [
  { id: 'defaulters', label: 'Defaulters' },
  { id: 'subjects', label: 'By subject' },
  { id: 'custom', label: 'By date range' }
];

export const Reports: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ReportTab>('defaulters');

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 border-b border-pvpsit-border pb-4">
        <h1 className="text-2xl font-bold text-pvpsit-blue">Reports</h1>
        <div id={EXPORT_SLOT_ID} className="flex justify-end" />
      </div>

      <div className="flex border-b border-pvpsit-border bg-white rounded-t-xl overflow-x-auto [&>button]:shrink-0 [&>button]:whitespace-nowrap p-1.5 space-x-1" role="tablist">
        {TABS.map(tab => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-5 py-2.5 text-sm font-semibold rounded-lg transition-colors ${
              activeTab === tab.id ? 'bg-pvpsit-blue text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'subjects' && <SubjectsReport />}
      {activeTab === 'custom' && <CustomReport />}
      {activeTab === 'defaulters' && <DefaultersReport />}
    </div>
  );
};
