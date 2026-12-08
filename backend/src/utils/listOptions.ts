import { badRequest, textParams } from './input';

/** Most rows one list request returns; older ones are reached by filtering (date, section, ...). */
export const LIST_LIMIT = 2000;

const STATUSES: Record<string, any> = { open: { $in: ['ACTIVE', 'ENDING'] }, completed: 'COMPLETED' };

export const readListOptions = (raw: unknown) => {
  const { status, since, limit } = textParams(raw as any);
  if (status && !STATUSES[status]) throw badRequest('Status must be open or completed.');
  const from = since ? new Date(since) : undefined;
  if (from && Number.isNaN(from.getTime())) throw badRequest('Invalid date.');
  const size = limit === undefined || limit === '' ? LIST_LIMIT : Number(limit);
  if (!Number.isInteger(size) || size < 1) throw badRequest('Invalid limit.');
  return { status: status ? STATUSES[status] : undefined, since: from, limit: Math.min(size, LIST_LIMIT) };
};
