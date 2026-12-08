import { parentPort, workerData } from 'worker_threads';
import { ExportService, ExportPayload } from '../services/ExportService';

const { payload, generatedBy } = workerData as { payload: ExportPayload; generatedBy?: string };
new ExportService().exportPdf(payload, generatedBy).then((buffer) => parentPort!.postMessage(buffer));
