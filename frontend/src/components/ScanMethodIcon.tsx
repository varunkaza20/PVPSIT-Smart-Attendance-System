import React from 'react';
import { CreditCard, Smartphone, UserCheck } from 'lucide-react';

export type ScanMethod = 'CARD' | 'PHONE' | 'MANUAL';

const METHOD: Record<ScanMethod, { label: string; icon: React.ReactNode }> = {
  CARD: { label: 'ID card', icon: <CreditCard className="h-3.5 w-3.5" /> },
  PHONE: { label: 'Phone QR', icon: <Smartphone className="h-3.5 w-3.5" /> },
  MANUAL: { label: 'Marked by hand', icon: <UserCheck className="h-3.5 w-3.5" /> }
};

/** A small icon saying how a scan was made. Scans saved before phones existed were all cards. */
export const ScanMethodIcon: React.FC<{ method?: string }> = ({ method }) => {
  const m = METHOD[(method as ScanMethod) || 'CARD'];
  if (!m) return null;
  return (
    <span className="shrink-0 text-slate-400" title={m.label} aria-label={m.label} data-testid="log-method">
      {m.icon}
    </span>
  );
};
