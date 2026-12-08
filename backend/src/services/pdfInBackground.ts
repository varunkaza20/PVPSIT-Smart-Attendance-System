import { Worker } from 'worker_threads';
import path from 'path';
import { ExportPayload, ExportService } from './ExportService';
import { withLock } from '../utils/keyedLock';

const build = (payload: ExportPayload, generatedBy?: string): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const worker = new Worker(path.join(__dirname, '../workers/pdfWorker.js'), { workerData: { payload, generatedBy } });
    worker.once('message', (data: Uint8Array) => resolve(Buffer.from(data)));
    worker.once('error', reject);
    worker.once('exit', (code) => reject(new Error(`PDF worker stopped (${code}).`))); // ignored if already resolved
  });

/**
 * A large PDF takes seconds of computing. On the main thread every card scan would wait for it, so it
 * runs on a separate thread, one report at a time. (`npm run dev` runs the TypeScript sources, which a
 * worker cannot load, so there it is built in place.)
 */
export const exportPdfInBackground = (payload: ExportPayload, generatedBy?: string): Promise<Buffer> =>
  __filename.endsWith('.ts')
    ? new ExportService().exportPdf(payload, generatedBy)
    : withLock('export:pdf', () => build(payload, generatedBy));
