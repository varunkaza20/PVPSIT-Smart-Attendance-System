import axios from 'axios';
import toast from 'react-hot-toast';

export interface ILabel { name: string; students: number }

/** Adds a label to, or removes it from, several students and reports what happened. */
export const changeLabel = async (action: 'assign' | 'unassign', rollNumbers: string[], label: string) => {
  try {
    const { data } = (await axios.post(`/api/admin/labels/${action}`, { rollNumbers, label })).data;
    const some = (list: string[]) => `${list.slice(0, 3).join(', ')}${list.length > 3 ? '...' : ''}`;
    const parts = [`"${data.label}" ${action === 'assign' ? 'added to' : 'removed from'} ${data.updated} student(s)`];
    if (data.unchanged) parts.push(action === 'assign' ? `${data.unchanged} already had it` : `${data.unchanged} did not have it`);
    if (data.full.length) parts.push(`${data.full.length} already have 10 labels (${some(data.full)})`);
    if (data.notFound.length) parts.push(`${data.notFound.length} roll number(s) not found (${some(data.notFound)})`);
    const problem = data.notFound.length || data.full.length;
    (problem ? toast.error : toast.success)(parts.join(' • '), { duration: problem ? 8000 : 4000 });
    return data as { updated: number; notFound: string[]; full: string[] };
  } catch (err: any) {
    toast.error(err.response?.data?.message || 'Could not change labels.');
    return null;
  }
};
