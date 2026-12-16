import { venueOf } from './venue';
import toast from 'react-hot-toast';
import { reportService } from '../services/reportService';

import type { IAttendanceRecord, IAttendanceSession } from '../types/attendance';
import { formatTime } from './time';

/** The session ID as a file name: Windows refuses some characters */
const fileSafe = (id: string) => id.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ');

/** What a session report needs: the students to list (all, or only the chosen labels) and the counts. */
export interface SessionReport {
  records: IAttendanceRecord[];
  total: number;
  presentCount: number;
  absentCount: number;
  awayCount: number;
  pct: number;
  note: string;
  showLabels: boolean;
  labelsOf: (rollNumber: string) => string;
  fileSuffix: string;
}

export const exportSessionToExcel = async (session: IAttendanceSession, report: SessionReport, custom: boolean) => {
  const XLSX = await import('xlsx'); // loaded only when someone exports
  const { presentCount, absentCount, pct } = report;
  const filterRows = report.note ? [['Filter', report.note]] : [];

  // Build worksheet metadata
  const metadata = custom
    ? [
        ['PVPSIT Smart Attendance Custom Session Report'],
        ['Session ID', session.sessionCode],
        ['Title', session.sessionTitle || 'N/A'],
        ['Description', session.description || 'N/A'],
        ['Faculty', session.facultyId.fullName],
        ['Venue', session.venue || 'N/A'],
        ['Session Date', new Date(session.startTime).toDateString()],
        ['Start Time', formatTime(session.startTime)],
        ...filterRows,
        ['Total Students', report.total],
        ['Present count', presentCount],
        ['Absent count', absentCount],
        ['Attendance Rate', `${pct}%`],
        ['Generated On', `${new Date().toLocaleDateString()} ${formatTime(new Date())}`],
        []
      ]
    : [
        ['PVPSIT Smart Attendance Session Report'],
        ['Session ID', session.sessionCode],
        ['Subject', `${session.subjectId?.shortName || 'N/A'} - ${session.subjectId?.subjectName || 'No Subject'}`],
        ['Faculty', session.facultyId.fullName],
        ['Section', `Section ${session.section}`],
        ['Venue', venueOf(session) || 'Not set'],
        ['Session Date', new Date(session.startTime).toDateString()],
        ['Start Time', formatTime(session.startTime)],
        ...filterRows,
        ['Total Students', report.total],
        ['Present count', presentCount],
        ['Absent count', absentCount],
        ['Attendance Rate', `${pct}%`],
        ['Generated On', `${new Date().toLocaleDateString()} ${formatTime(new Date())}`],
        []
      ];

  // Build students roster list
  const labelHeader = report.showLabels ? ['Labels'] : [];
  const headers = [['Roll Number', 'Student Name', ...labelHeader, 'Section', 'Status', 'Away Duration (mins)', 'Scans Count']];
  const rows = report.records.map(r => [
    r.rollNumber,
    r.studentName,
    ...(report.showLabels ? [report.labelsOf(r.rollNumber)] : []),
    r.section || session.section || 'N/A',
    r.status,
    r.totalAwayMinutes,
    r.scans.length
  ]);

  const worksheet = XLSX.utils.aoa_to_sheet([...metadata, ...headers, ...rows]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Attendance Session');

  XLSX.writeFile(workbook, `PVPSIT_${fileSafe(session.sessionCode)}${report.fileSuffix}.xlsx`);
  toast.success('Spreadsheet generated and downloaded!');
};

export const exportSessionToPDF = async (session: IAttendanceSession, report: SessionReport, custom: boolean) => {
  const time = (value: string) => formatTime(value);
  const about = custom
    ? [
        ['Title', session.sessionTitle || 'N/A'],
        ['Description', session.description || 'N/A'],
        ['Faculty', session.facultyId.fullName],
        ['Venue', session.venue || 'N/A']
      ]
    : [
        ['Subject', `${session.subjectId?.shortName || 'N/A'} - ${session.subjectId?.subjectName || 'No Subject'}`],
        ['Faculty', session.facultyId.fullName],
        ['Class Section', session.section || 'N/A'],
        ['Venue', venueOf(session) || 'Not set']
      ];
  const details = [
    ['Session ID', session.sessionCode],
    ...about,
    ['Date', new Date(session.startTime).toDateString()],
    ['Time', `${time(session.startTime)} - ${session.endTime ? time(session.endTime) : 'N/A'}`],
    ['Total Students', report.total],
    ['Present', report.presentCount],
    ['Absent', report.absentCount],
    ['Attendance Percentage', `${report.pct}%`]
  ];

  const waiting = toast.loading('Preparing PDF...');
  try {
    const { blob } = await reportService.export('pdf', {
      reportType: `PVPSIT_${fileSafe(session.sessionCode)}${report.fileSuffix}`,
      title: 'Attendance Session Report',
      filters: report.note ? [{ label: 'Students', value: report.note }] : [],
      charts: [],
      tables: [
        { title: 'Session Details', columns: ['Detail', 'Value'], rows: details },
        {
          title: 'Students',
          columns: ['Roll Number', 'Student Name', ...(report.showLabels ? ['Labels'] : []), 'Section', 'Status', 'Away Minutes', 'Total Scans'],
          rows: report.records.map((r) => [
            r.rollNumber,
            r.studentName,
            ...(report.showLabels ? [report.labelsOf(r.rollNumber)] : []),
            r.section || session.section || 'N/A',
            r.status,
            r.totalAwayMinutes,
            r.scans.length
          ])
        }
      ]
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `PVPSIT_${fileSafe(session.sessionCode)}${report.fileSuffix}.pdf`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success('PDF downloaded!', { id: waiting });
  } catch {
    toast.error('Could not create the PDF.', { id: waiting });
  }
};
