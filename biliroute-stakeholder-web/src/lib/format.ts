import type { Submission } from '../types/index.ts';

export const fmtDate = (s?: string | null): string => {
  if (!s) return '—';
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString();
};

export const submissionName = (s: Submission): string =>
  s.proposedData?.name
  || (s.destinationId && typeof s.destinationId === 'object' ? s.destinationId.name : '')
  || (s.submissionType === 'create' ? 'New destination' : 'Destination edit');
