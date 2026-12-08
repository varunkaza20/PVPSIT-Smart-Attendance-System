import XLSX from 'xlsx';
import { badRequest } from './input';

/** First sheet of an uploaded file, with a readable error for damaged or protected files. */
export const readFirstSheet = (buffer: Buffer) => {
  try {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (sheet) return sheet;
  } catch (err) {
    console.error('Could not read spreadsheet:', err);
  }
  throw badRequest('Could not read that file. Upload an unprotected Excel (.xlsx, .xls) or CSV file.');
};
