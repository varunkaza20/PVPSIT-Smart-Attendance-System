import { useEffect, useState } from 'react';
import axios from 'axios';
import type { ScanMode } from '../components/ScanModeControl';

/** The admin's choices for how students may scan: the starting mode, and whether faculty may change it. */
export const useScanSettings = () => {
  const [state, setState] = useState<{ defaultScanMode: ScanMode; lockScanMode: boolean; loaded: boolean }>({
    defaultScanMode: 'BOTH',
    lockScanMode: false,
    loaded: false
  });
  useEffect(() => {
    let live = true;
    axios
      .get('/api/settings')
      .then((res) => {
        const d = res.data?.data;
        if (live && d) setState({ defaultScanMode: d.defaultScanMode || 'BOTH', lockScanMode: d.lockScanMode === true, loaded: true });
      })
      .catch(() => live && setState((s) => ({ ...s, loaded: true })));
    return () => {
      live = false;
    };
  }, []);
  return state;
};
