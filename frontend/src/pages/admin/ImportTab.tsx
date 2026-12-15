import React, { useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Upload, Info } from 'lucide-react';
import { useCurrentTerm } from '../../hooks/useCurrentTerm';

/** Add students to the college list from an Excel sheet. */
export const ImportTab: React.FC = () => {
  const { term } = useCurrentTerm();
  // Excel Upload states
  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [showUploadPromptModal, setShowUploadPromptModal] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [importConfig, setImportConfig] = useState({
    year: 4,
    department: 'CSE',
    regulation: 'PVPS19',
    admissionYear: 2022
  });
  const [uploadResult, setUploadResult] = useState<any | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setExcelFile(e.target.files[0]);
      setUploadResult(null);
      // Prompt user for import details immediately after selecting the file
      setShowUploadPromptModal(true);
    }
  };

  const handleExcelImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!excelFile) return;

    setUploading(true);
    setShowUploadPromptModal(false);

    const formData = new FormData();
    formData.append('file', excelFile);
    formData.append('year', String(importConfig.year));
    formData.append('department', importConfig.department);
    formData.append('regulation', importConfig.regulation);
    formData.append('admissionYear', String(importConfig.admissionYear));

    try {
      const res = await axios.post('/api/admin/students/import', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      if (res.data.success) {
        toast.success('Students spreadsheet imported successfully.');
        setUploadResult(res.data.data);
        setExcelFile(null);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to import Excel file.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <>
        <div className="max-w-xl mx-auto bg-pvpsit-card rounded-xl border border-pvpsit-border p-6 space-y-6">
          <div className="flex items-center space-x-3 text-pvpsit-blue">
            <Upload className="w-6 h-6" />
            <h3 className="font-bold text-sm">Add students from a spreadsheet</h3>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed font-medium">
            Upload an Excel sheet with a Roll Number, Name and Section column. New students are added and existing ones are updated.
          </p>

          <div className="border-2 border-dashed border-slate-200 hover:border-pvpsit-blue/50 rounded-xl p-8 text-center cursor-pointer relative bg-slate-50 transition-colors">
            <input
              type="file"
              accept=".xlsx, .xls"
              onChange={handleFileChange}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
            <Upload className="w-10 h-10 text-slate-400 mx-auto mb-3" />
            <span className="text-xs font-semibold text-slate-600 block">
              {excelFile ? excelFile.name : 'Select or drop student Excel file (.xlsx / .xls)'}
            </span>
          </div>

          {uploading && (
            <div className="flex items-center justify-center p-3 bg-blue-50 border border-blue-200 text-pvpsit-blue rounded-lg text-xs font-bold space-x-2">
              <div className="w-4 h-4 border-2 border-pvpsit-blue border-t-transparent rounded-full animate-spin"></div>
              <span>Uploading and parsing database records...</span>
            </div>
          )}

          {uploadResult && (
            <div className="p-4 bg-slate-50 border border-pvpsit-border rounded-lg space-y-2 text-xs">
              <div className="font-bold text-pvpsit-blue flex items-center">
                <Info className="w-4 h-4 mr-1.5" /> Import Process Results
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-600 font-semibold pt-1">
                <div>Total rows detected: {uploadResult.totalRecords}</div>
                <div className="text-pvpsit-success">Success imports/upserts: {uploadResult.imported}</div>
                <div className="text-pvpsit-danger">Skipped lines: {uploadResult.skipped}</div>
              </div>
              {uploadResult.reasons.length > 0 && (
                <div className="border-t border-slate-200 pt-2 mt-2">
                  <span className="font-bold text-slate-500 block mb-1">Notes:</span>
                  <ul className="list-disc pl-4 space-y-0.5 text-slate-400 text-[10px]">
                    {uploadResult.reasons.map((r: string, idx: number) => (
                      <li key={idx}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

      {showUploadPromptModal && (
        <div className="modal-overlay fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="w-full max-w-md bg-white rounded-xl border border-pvpsit-border shadow-md overflow-hidden">
            <div className="px-6 py-4 border-b border-pvpsit-border flex items-center justify-between">
              <h3 className="font-bold text-pvpsit-blue text-sm">Enter Roster Metadata</h3>
              <button
                type="button"
                onClick={() => { setShowUploadPromptModal(false); setExcelFile(null); }}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleExcelImportSubmit} className="p-6 space-y-4">
              <div className="p-3 bg-blue-50 border border-blue-100 rounded-lg text-[11px] text-pvpsit-blue font-semibold">
                Selected file: {excelFile?.name}
              </div>

              <div>
                <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Class Year</label>
                <select
                  className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50"
                  value={importConfig.year}
                  onChange={(e) => setImportConfig({ ...importConfig, year: Number(e.target.value) })}
                >
                  <option value={2}>II Year</option>
                  <option value={3}>III Year</option>
                  <option value={4}>IV Year</option>
                </select>
                {term && (
                  <p className="text-[10px] text-slate-500 mt-1">
                    New students join {term.academicYear}, Semester {term.semester}. Students already registered keep their year and semester.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Dept</label>
                  <input
                    type="text"
                    required
                    className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50 uppercase"
                    value={importConfig.department}
                    onChange={(e) => setImportConfig({ ...importConfig, department: e.target.value })}
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Regulation</label>
                  <input
                    type="text"
                    required
                    className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50 uppercase"
                    value={importConfig.regulation}
                    onChange={(e) => setImportConfig({ ...importConfig, regulation: e.target.value })}
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Adm Year</label>
                  <input
                    type="number"
                    required
                    className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50"
                    value={importConfig.admissionYear}
                    onChange={(e) => setImportConfig({ ...importConfig, admissionYear: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div className="px-6 py-4 border-t border-pvpsit-border flex items-center justify-end space-x-3 -mx-6 -mb-6 bg-slate-50 mt-6">
                <button
                  type="button"
                  onClick={() => { setShowUploadPromptModal(false); setExcelFile(null); }}
                  className="px-4 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 bg-white hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-pvpsit-blue hover:bg-blue-700 text-white rounded-lg"
                >
                  Submit & Import
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
