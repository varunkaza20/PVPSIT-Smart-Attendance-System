import React, { useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Plus, UserCheck } from 'lucide-react';

/** Make a group of students for a workshop, training or seminar. `onCreated` is told which year and group to show next. */
export const WorkshopGroupsTab: React.FC<{ onCreated: (year: number, section: string) => void }> = ({ onCreated }) => {
  // Custom Training List states
  const [customListConfig, setCustomListConfig] = useState({
    programTitle: '',
    sectionName: 'FDP-ML-2026',
    year: 4,
    department: 'CSE',
    regulation: 'FDP2026',
    admissionYear: 2026
  });
  const [rawStudentList, setRawStudentList] = useState('');
  const [creatingCustomList, setCreatingCustomList] = useState(false);

  const handleExcelRosterUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const reader = new FileReader();
      reader.onload = async (evt) => {
        try {
          const XLSX = await import('xlsx');
          const bstr = evt.target?.result;
          const wb = XLSX.read(bstr, { type: 'binary' });
          const wsname = wb.SheetNames[0];
          const ws = wb.Sheets[wsname];
          const data = XLSX.utils.sheet_to_json<any>(ws);

          const parsedLines: string[] = [];
          data.forEach((row) => {
            const roll = String(row['Roll_Number'] || row['Roll Number'] || row['rollNumber'] || row['RollNo'] || '').trim().toUpperCase();
            const name = String(row['Name'] || row['Student Name'] || row['studentName'] || '').trim();
            if (roll && name) {
              parsedLines.push(`${roll}, ${name}`);
            }
          });

          if (parsedLines.length > 0) {
            setRawStudentList(parsedLines.join('\n'));
            toast.success(`Successfully parsed ${parsedLines.length} students from Excel!`);
          } else {
            toast.error('No students found in the Excel. Make sure it contains "Roll Number" and "Name" columns.');
          }
        } catch (error) {
          toast.error('Failed to parse Excel file.');
        }
      };
      reader.readAsBinaryString(file);
    }
  };

  const handleCreateCustomList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawStudentList.trim()) {
      toast.error('Student list text is empty.');
      return;
    }

    setCreatingCustomList(true);
    
    // Parse raw text: lines containing "RollNumber, Name"
    const lines = rawStudentList.split('\n');
    const parsedRoster: any[] = [];
    
    lines.forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      
      const firstCommaIdx = trimmed.indexOf(',');
      let roll = '';
      let name = '';
      
      if (firstCommaIdx !== -1) {
        roll = trimmed.slice(0, firstCommaIdx).trim().toUpperCase();
        name = trimmed.slice(firstCommaIdx + 1).trim();
      } else {
        // Space fallback
        const parts = trimmed.split(/\s+/);
        roll = parts[0]?.trim().toUpperCase() || '';
        name = parts.slice(1).join(' ')?.trim() || '';
      }

      if (roll && name) {
        parsedRoster.push({
          rollNumber: roll,
          studentName: name
        });
      }
    });

    if (parsedRoster.length === 0) {
      toast.error('Could not parse any valid student entries. Format: RollNumber, Full Name');
      setCreatingCustomList(false);
      return;
    }

    // Map parsed array to student schema records
    const studentRecords = parsedRoster.map((item) => {
      const nameParts = item.studentName.split(' ');
      const firstName = nameParts[0] || 'Student';
      const lastName = nameParts.slice(1).join(' ');
      return {
        rollNumber: item.rollNumber,
        firstName,
        lastName,
        fullName: item.studentName,
        section: customListConfig.sectionName.toUpperCase(),
        year: Number(customListConfig.year),
        department: customListConfig.department,
        regulation: customListConfig.regulation,
        admissionYear: Number(customListConfig.admissionYear)
      };
    });

    try {
      const res = await axios.post('/api/admin/students/import-raw', {
        studentRecords
      });
      if (res.data.success) {
        toast.success(`Registered ${res.data.data.imported} custom program students!`);
        res.data.data.notes.forEach((note: string) => toast(note, { duration: 8000 }));
        setRawStudentList('');
        onCreated(Number(customListConfig.year), customListConfig.sectionName.toUpperCase());
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to submit custom list.');
    } finally {
      setCreatingCustomList(false);
    }
  };

  return (
        <form onSubmit={handleCreateCustomList} className="max-w-3xl mx-auto bg-pvpsit-card rounded-xl border border-pvpsit-border p-6 space-y-6">
          <div className="flex items-center space-x-3 text-pvpsit-blue">
            <Plus className="w-6 h-6" />
            <h3 className="font-bold text-sm">Make a workshop group</h3>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed font-medium">
            For a workshop, training or seminar. Give the group a name (for example FDP-ML-2026) and paste the roll numbers.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-b border-slate-100 pb-6">
            <div>
              <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Course/Program Name *</label>
              <input
                type="text"
                required
                className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none"
                placeholder="e.g. AI/ML Bootcamp"
                value={customListConfig.programTitle}
                onChange={(e) => setCustomListConfig({ ...customListConfig, programTitle: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Program Section Code *</label>
              <input
                type="text"
                required
                className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50 uppercase focus:outline-none"
                placeholder="e.g. FDP-ML-2026"
                value={customListConfig.sectionName}
                onChange={(e) => setCustomListConfig({ ...customListConfig, sectionName: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Regulation Identifier *</label>
              <input
                type="text"
                required
                className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50 uppercase focus:outline-none"
                value={customListConfig.regulation}
                onChange={(e) => setCustomListConfig({ ...customListConfig, regulation: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Target Year</label>
              <select
                className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50"
                value={customListConfig.year}
                onChange={(e) => setCustomListConfig({ ...customListConfig, year: Number(e.target.value) })}
              >
                <option value={4}>4th Year</option>
                <option value={3}>3rd Year</option>
                <option value={2}>2nd Year</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Department</label>
              <input
                type="text"
                required
                className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50 uppercase"
                value={customListConfig.department}
                onChange={(e) => setCustomListConfig({ ...customListConfig, department: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Admission Year</label>
              <input
                type="number"
                required
                className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50"
                value={customListConfig.admissionYear}
                onChange={(e) => setCustomListConfig({ ...customListConfig, admissionYear: Number(e.target.value) })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 border border-pvpsit-border rounded-xl">
            <div>
              <label className="block text-xs font-semibold text-pvpsit-dark mb-1">
                Quick Excel Roster Upload (Optional)
              </label>
              <input
                type="file"
                accept=".xlsx, .xls"
                onChange={handleExcelRosterUpload}
                className="w-full px-3 py-1.5 text-xs border border-pvpsit-border rounded-lg bg-white cursor-pointer file:mr-3 file:py-0.5 file:px-2 file:rounded file:border-0 file:text-[11px] file:font-semibold file:bg-blue-50 file:text-pvpsit-blue hover:file:bg-blue-100"
              />
            </div>
            <div className="flex items-center text-[10px] text-slate-400 font-semibold leading-relaxed">
              Upload an Excel spreadsheet containing columns for student Roll Numbers and Names. It will instantly parse and prefill the text area below.
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-pvpsit-dark mb-1 mt-2">
              Attendee List (Format: RollNumber, Student Name — One per line) *
            </label>
            <textarea
              required
              rows={8}
              className="w-full px-3 py-2 text-xs font-mono border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none focus:border-pvpsit-blue"
              placeholder="23501A0501, SOOM RAJ&#10;23501A0502, HARISH REDDY&#10;23501A0503, PRASAD K"
              value={rawStudentList}
              onChange={(e) => setRawStudentList(e.target.value)}
            />
          </div>

          <div className="flex justify-end pt-4 border-t border-slate-100">
            <button
              type="submit"
              disabled={creatingCustomList}
              className="flex items-center px-6 py-2.5 bg-pvpsit-blue hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition-colors disabled:bg-blue-400"
            >
              <UserCheck className="w-4 h-4 mr-2" />
              {creatingCustomList ? 'Processing registration...' : 'Create Roster List'}
            </button>
          </div>
        </form>
  );
};
