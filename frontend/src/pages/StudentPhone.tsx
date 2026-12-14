import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { io, Socket } from 'socket.io-client';
import qrcode from 'qrcode-generator';
import { ArrowLeft, Smartphone, Clock, ShieldCheck, AlertTriangle, WifiOff } from 'lucide-react';
import {
  StoredDevice,
  createDevice,
  forgetDevice,
  loadDevice,
  makeCode,
  saveDevice,
  unsupportedReason
} from '../utils/phoneKey';

type Stage = 'checking' | 'unsupported' | 'register' | 'waiting' | 'ready';
interface StampInfo {
  stamp: string;
  issuedAt: number;
  intervalSec: number;
  serverTime: number;
}

const REDRAW_MS = 5000;
const POLL_MS = 20000;
/** The server accepts the last stamp for a short time after a new one starts */
const GRACE_MS = 25000;

const clock = (ms: number) => new Date(ms).toLocaleTimeString('en-IN', { hour12: false });

const drawQr = (canvas: HTMLCanvasElement, text: string) => {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 3;
  const cell = Math.max(3, Math.floor(320 / (n + quiet * 2)));
  const size = (n + quiet * 2) * cell;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
};

/** The student's own page: register this phone once, then show a QR that the faculty's scanner reads. */
export const StudentPhone: React.FC = () => {
  const [stage, setStage] = useState<Stage>('checking');
  const [problem, setProblem] = useState('');
  const [roll, setRoll] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [device, setDevice] = useState<StoredDevice | null>(null);
  const [connected, setConnected] = useState(false);
  const [now, setNow] = useState(Date.now());

  const stampRef = useRef<StampInfo | null>(null);
  const offsetRef = useRef(0); // server time minus this phone's clock
  const deviceRef = useRef<StoredDevice | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [stampSeen, setStampSeen] = useState(0);

  deviceRef.current = device;

  const startOver = useCallback(async (message = '') => {
    await forgetDevice().catch(() => undefined);
    setDevice(null);
    setStage('register');
    setError(message);
  }, []);

  const applyStatus = useCallback(
    (status: string) => {
      if (status === 'APPROVED') setStage('ready');
      else if (status === 'PENDING') setStage('waiting');
      else startOver('This phone is no longer approved. Register it again.');
    },
    [startOver]
  );

  // First look: can this phone do it, and is it already registered?
  useEffect(() => {
    const why = unsupportedReason();
    if (why) {
      setProblem(why);
      setStage('unsupported');
      return;
    }
    let live = true;
    (async () => {
      try {
        const saved = await loadDevice();
        if (!live) return;
        if (saved?.keyId && saved.rollNumber) {
          setDevice(saved);
          setRoll(saved.rollNumber);
          const res = await axios.get('/api/student/status', { params: { keyId: saved.keyId } });
          if (live) applyStatus(res.data.data.status);
        } else {
          setStage('register');
        }
      } catch {
        // Offline right now: keep what we know
        if (live) setStage((s) => (s === 'checking' ? 'register' : s));
      }
    })();
    return () => {
      live = false;
    };
  }, [applyStatus]);

  // Live link: the current stamp, and the answer from the faculty
  useEffect(() => {
    if (stage !== 'waiting' && stage !== 'ready') return;
    const socket = io('/student');
    socketRef.current = socket;
    const watch = () => deviceRef.current?.keyId && socket.emit('watch', deviceRef.current.keyId);
    socket.on('connect', () => {
      setConnected(true);
      watch();
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('stamp', (info: StampInfo) => {
      stampRef.current = info;
      offsetRef.current = info.serverTime - Date.now();
      setStampSeen((n) => n + 1);
    });
    socket.on('deviceStatus', (d: { status: string }) => applyStatus(d.status));
    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [stage === 'waiting' || stage === 'ready', applyStatus]); // eslint-disable-line react-hooks/exhaustive-deps

  // If the live link is down, ask now and then
  useEffect(() => {
    if (stage !== 'waiting' && stage !== 'ready') return;
    const t = setInterval(async () => {
      const keyId = deviceRef.current?.keyId;
      if (!keyId) return;
      try {
        const res = await axios.get('/api/student/status', { params: { keyId } });
        applyStatus(res.data.data.status);
      } catch {
        /* try again next time */
      }
    }, POLL_MS);
    return () => clearInterval(t);
  }, [stage, applyStatus]);

  // A running clock, on the server's time, so a screenshot is easy to spot
  useEffect(() => {
    if (stage !== 'ready') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [stage]);

  const serverNow = now + offsetRef.current;
  const info = stampRef.current;
  const fresh = !!info && serverNow - info.issuedAt < info.intervalSec * 1000 + GRACE_MS;

  // Redraw the code every few seconds
  useEffect(() => {
    if (stage !== 'ready' || !device || !device.rollNumber) return;
    let live = true;
    const draw = async () => {
      const s = stampRef.current;
      const canvas = canvasRef.current;
      const d = deviceRef.current;
      if (!s || !canvas || !d?.rollNumber) return;
      try {
        drawQr(canvas, await makeCode(d, d.rollNumber, s.stamp));
      } catch {
        /* the next round will try again */
      }
    };
    draw();
    const t = setInterval(() => live && draw(), REDRAW_MS);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [stage, device, stampSeen, fresh]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rollNumber = roll.trim().toUpperCase();
    if (rollNumber.length < 3) {
      setError('Enter your roll number.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const own = device ?? (await createDevice());
      const res = await axios.post('/api/student/register', { rollNumber, publicKey: own.publicKey });
      const saved: StoredDevice = { ...own, keyId: res.data.data.keyId, rollNumber };
      await saveDevice(saved);
      setDevice(saved);
      setRoll(rollNumber);
      setStage('waiting');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Could not reach the server. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const shell = (children: React.ReactNode) => (
    <div className="flex min-h-screen min-h-[100dvh] w-full flex-col items-center bg-pvpsit-bg px-4 py-6">
      <div className="w-full max-w-sm">
        <Link to="/" className="mb-4 inline-flex items-center text-xs font-semibold text-slate-500 hover:text-pvpsit-blue">
          <ArrowLeft className="mr-1 h-3.5 w-3.5" /> Back
        </Link>
        <div className="rounded-xl border border-pvpsit-border bg-pvpsit-card p-5 shadow-sm">
          <div className="mb-5 flex flex-col items-center">
            <img src="/pvpsit_logo.png" alt="PVPSIT Logo" className="mb-2 h-16 w-16 object-contain" />
            <h1 className="text-lg font-bold text-pvpsit-blue">Student attendance</h1>
          </div>
          {children}
        </div>
      </div>
    </div>
  );

  if (stage === 'checking') return shell(<p className="text-center text-sm text-slate-500">Loading...</p>);

  if (stage === 'unsupported')
    return shell(
      <div role="alert" className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <p className="text-sm font-medium text-amber-900">{problem}</p>
      </div>
    );

  if (stage === 'register')
    return shell(
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-600">
          Register this phone once. Then show its code to the scanner in class. Your faculty will approve it while you stand in front of them.
        </p>
        <div>
          <label htmlFor="roll" className="mb-2 block text-sm font-semibold text-pvpsit-dark">Roll number</label>
          <input
            id="roll"
            value={roll}
            onChange={(e) => setRoll(e.target.value)}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            placeholder="e.g. 23501A0501"
            className="w-full rounded-lg border border-pvpsit-border bg-slate-50 px-4 py-3 text-sm uppercase focus:outline-none focus:border-pvpsit-blue"
          />
        </div>
        {error && (
          <p role="alert" className="text-sm font-semibold text-pvpsit-danger">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-lg bg-pvpsit-blue py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:bg-blue-400"
        >
          {busy ? 'Registering...' : 'REGISTER THIS PHONE'}
        </button>
      </form>
    );

  if (stage === 'waiting')
    return shell(
      <div className="space-y-4 text-center">
        <Clock className="mx-auto h-10 w-10 text-amber-500" />
        <h2 className="text-base font-bold text-pvpsit-dark">Waiting for approval</h2>
        <p className="text-sm text-slate-600">
          Show this screen to your faculty. They will approve <b>{device?.rollNumber}</b> on their side. This page updates by itself.
        </p>
        <button onClick={() => startOver()} className="text-xs font-semibold text-slate-500 underline">
          Not your roll number? Start again
        </button>
      </div>
    );

  return shell(
    <div className="space-y-3 text-center">
      <div className="flex items-center justify-center gap-2 text-sm font-bold text-pvpsit-dark">
        <ShieldCheck className="h-4 w-4 text-pvpsit-success" /> {device?.rollNumber}
      </div>
      {fresh ? (
        <canvas ref={canvasRef} aria-label="Your attendance code" className="mx-auto h-auto w-full max-w-[320px] rounded-lg border border-pvpsit-border" />
      ) : (
        <div role="status" className="mx-auto flex aspect-square w-full max-w-[320px] flex-col items-center justify-center rounded-lg border border-dashed border-pvpsit-border bg-slate-50 p-4">
          <WifiOff className="mb-2 h-8 w-8 text-slate-400" />
          <p className="text-sm font-semibold text-slate-500">Connecting to the server...</p>
          <p className="mt-1 text-xs text-slate-400">The code appears when the phone is online.</p>
        </div>
      )}
      <div className="flex items-center justify-center gap-2 text-xs font-semibold text-slate-500" aria-live="off">
        <Smartphone className="h-3.5 w-3.5" />
        <span>Live {clock(serverNow)}</span>
        <span className={`h-2 w-2 rounded-full ${connected ? 'bg-pvpsit-success' : 'bg-slate-300'}`} title={connected ? 'Connected' : 'Offline'} />
      </div>
      <p className="text-xs text-slate-400">Hold the screen close to the scanner. Turn the brightness up. A screenshot will not work for long.</p>
    </div>
  );
};
