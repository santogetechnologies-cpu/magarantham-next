'use client';

import { Icon } from "@/components/icon";
import React, { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import { money } from '@/lib/core';
import { createSupabaseBrowserClient } from '@/lib/supabase-browser';
import { api } from '../api';

const SUPPORTED_FORMATS = [
  BarcodeFormat.CODE_128,
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
];

function playBeep(success = true) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (success) {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1760, ctx.currentTime);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.12);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.25);
    }
  } catch {}
}

function getDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Mobile Phone';
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return 'iPhone Camera';
  if (/iPad/i.test(ua)) return 'iPad Camera';
  if (/Android/i.test(ua)) return 'Android Phone Camera';
  return 'Mobile Browser Scanner';
}

function friendlyCameraError(err: unknown): string {
  const e = err as { name?: string; message?: string };
  const name = e?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Camera permission was denied. Allow camera access in browser settings and tap Start Camera Scanner again.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No camera found on this device. You can still enter barcodes manually below.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Camera is in use by another app. Close other apps and try again.';
  }
  return e?.message || 'Unable to start camera. Check camera permissions or use manual input.';
}

type LastProduct = {
  name: string;
  sku: string;
  barcode: string;
  price_paise: number;
};

export function MobileScannerClient({
  initialToken = '',
  initialCode = '',
}: {
  initialToken?: string;
  initialCode?: string;
}) {
  const [connState, setConnState] = useState<'disconnected' | 'connecting' | 'connected'>(
    initialToken || initialCode ? 'connecting' : 'disconnected',
  );
  const [token, setToken] = useState(initialToken);
  const [sessionId, setSessionId] = useState('');
  const [staffName, setStaffName] = useState('');
  const [codeInput, setCodeInput] = useState(initialCode);
  const [pairError, setPairError] = useState('');

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const [manualBarcode, setManualBarcode] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [lastProduct, setLastProduct] = useState<LastProduct | null>(null);
  const [lastBarcode, setLastBarcode] = useState('');
  const [scanCount, setScanCount] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const processingRef = useRef(false);
  const lastDetectedRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const tokenRef = useRef(token);
  tokenRef.current = token;

  function stopCamera() {
    if (resumeTimerRef.current) {
      clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    try {
      controlsRef.current?.stop();
    } catch {}
    controlsRef.current = null;
    if (streamRef.current) {
      for (const t of streamRef.current.getTracks()) {
        try {
          t.stop();
        } catch {}
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.srcObject = null;
      } catch {}
    }
    processingRef.current = false;
    setCameraActive(false);
    setCameraStarting(false);
    setTorchOn(false);
    setTorchSupported(false);
  }

  async function pairSession(opts: { token?: string; shortCode?: string }) {
    setConnState('connecting');
    setPairError('');
    try {
      const res = await api<{
        ok: boolean;
        sessionId: string;
        token: string;
        staffName: string;
      }>('/api/erp/mobile-scanner', {
        action: 'pair',
        token: opts.token || undefined,
        shortCode: opts.shortCode || undefined,
        deviceLabel: getDeviceLabel(),
      });
      setSessionId(res.sessionId);
      setToken(res.token);
      setStaffName(res.staffName || 'Laptop POS');
      setConnState('connected');
      setFeedback({ ok: true, text: 'Paired with Laptop POS! Tap Start Camera Scanner to begin.' });
    } catch (e) {
      setConnState('disconnected');
      setPairError((e as Error).message || 'Could not connect to Laptop POS.');
    }
  }

  // Auto-pair when opened via QR code URL (?token=...) or ?code=...
  useEffect(() => {
    if (initialToken) {
      void pairSession({ token: initialToken });
    } else if (initialCode) {
      void pairSession({ shortCode: initialCode });
    }
  }, [initialToken, initialCode]);

  // Listen for laptop-initiated disconnect via Supabase Realtime
  useEffect(() => {
    if (!sessionId || connState !== 'connected') return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    const channel = supabase.channel(`pos-scanner:${sessionId}`);
    channel
      .on('broadcast', { event: 'scanner_status' }, ({ payload }) => {
        if (payload?.revoked || payload?.connected === false) {
          stopCamera();
          setConnState('disconnected');
          setToken('');
          setSessionId('');
          setPairError('Disconnected by Laptop POS. Scan a new QR code to reconnect.');
        }
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [sessionId, connState]);

  // Clean up camera on unmount or tab hide
  useEffect(() => {
    function onHide() {
      if (document.hidden && cameraActive) {
        stopCamera();
      }
    }
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      stopCamera();
    };
  }, [cameraActive]);

  async function sendBarcodeToLaptop(rawBarcode: string) {
    const code = rawBarcode.replace(/[\x00-\x1f\x7f]/g, '').trim();
    if (!code || !tokenRef.current) return;

    setSending(true);
    setLastBarcode(code);
    try {
      const eventId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

      const res = await api<{
        ok: boolean;
        product: {
          name?: string;
          sku?: string;
          barcode?: string;
          price_paise?: number;
        };
      }>('/api/erp/mobile-scanner', {
        action: 'scan',
        token: tokenRef.current,
        barcode: code,
        eventId,
        deviceLabel: getDeviceLabel(),
      });

      playBeep(true);
      const prod: LastProduct = {
        name: String(res.product?.name || code),
        sku: String(res.product?.sku || ''),
        barcode: String(res.product?.barcode || code),
        price_paise: Number(res.product?.price_paise || 0),
      };
      setLastProduct(prod);
      setScanCount((c) => c + 1);
      setFeedback({
        ok: true,
        text: `✓ Sent "${prod.name}" to Laptop POS`,
      });
    } catch (e) {
      playBeep(false);
      const msg = (e as Error).message || `Barcode "${code}" not found.`;
      setFeedback({ ok: false, text: msg });
      if (msg.toLowerCase().includes('disconnected') || msg.toLowerCase().includes('expired')) {
        stopCamera();
        setConnState('disconnected');
        setPairError(msg);
      }
    } finally {
      setSending(false);
    }
  }

  async function startCamera() {
    setCameraError('');
    if (typeof window === 'undefined') return;
    if (!window.isSecureContext) {
      setCameraError('Camera access requires HTTPS or localhost.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera is not supported in this browser. Use manual barcode input below.');
      return;
    }

    setCameraStarting(true);
    setCameraActive(true);

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
    } catch {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' } },
        });
      } catch (err) {
        setCameraActive(false);
        setCameraStarting(false);
        setCameraError(friendlyCameraError(err));
        return;
      }
    }

    streamRef.current = stream;
    const track = stream.getVideoTracks()[0];
    if (track && typeof track.getCapabilities === 'function') {
      const caps = track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
      setTorchSupported(Boolean(caps?.torch));
    }

    // Wait a tick for videoRef to mount if just turned active
    await new Promise((r) => setTimeout(r, 40));
    const videoEl = videoRef.current;
    if (!videoEl) {
      stopCamera();
      return;
    }

    const hints = new Map<DecodeHintType, unknown>();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, SUPPORTED_FORMATS);
    hints.set(DecodeHintType.TRY_HARDER, true);

    const reader = new BrowserMultiFormatReader(hints, {
      delayBetweenScanAttempts: 180,
      delayBetweenScanSuccess: 1500,
    });

    try {
      const controls = await reader.decodeFromStream(stream, videoEl, async (result) => {
        if (!result || processingRef.current) return;
        const code = result.getText().trim();
        if (!code) return;

        const now = Date.now();
        if (
          code === lastDetectedRef.current.code &&
          now - lastDetectedRef.current.at < 2200
        ) {
          return;
        }

        processingRef.current = true;
        lastDetectedRef.current = { code, at: now };
        await sendBarcodeToLaptop(code);

        resumeTimerRef.current = setTimeout(() => {
          processingRef.current = false;
        }, 1600);
      });
      controlsRef.current = controls;
      setCameraStarting(false);
    } catch (err) {
      stopCamera();
      setCameraError(friendlyCameraError(err));
    }
  }

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  }

  async function handleDisconnect() {
    stopCamera();
    const curToken = token;
    setConnState('disconnected');
    setToken('');
    setSessionId('');
    setFeedback(null);
    if (curToken) {
      try {
        await api('/api/erp/mobile-scanner', {
          action: 'disconnect',
          token: curToken,
        });
      } catch {}
    }
  }

  return (
    <div className="ms-mob-wrap">
      {/* Magarantham Brand Header */}
      <header className="ms-mob-header">
        <div className="ms-mob-brand">
          <span className="ms-mob-mark">M</span>
          <div>
            <h1>Magarantham Silks</h1>
            <small>Mobile POS Barcode Scanner</small>
          </div>
        </div>
        <div className={`ms-mob-pill ${connState}`}>
          <span className="ms-mob-dot" />
          <span>
            {connState === 'connected'
              ? 'Connected'
              : connState === 'connecting'
                ? 'Connecting…'
                : 'Disconnected'}
          </span>
        </div>
      </header>

      <main className="ms-mob-main">
        {connState !== 'connected' ? (
          <section className="ms-mob-card">
            <h2>Pair with Laptop POS</h2>
            <p className="ms-mob-sub">
              Scan the QR code on the Laptop POS screen, or enter the 6-digit pairing code below.
            </p>
            {pairError && (
              <div className="ms-mob-alert err" role="alert">
                {pairError}
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!codeInput.trim()) return;
                void pairSession({ shortCode: codeInput.trim() });
              }}
              className="ms-mob-pair-form"
            >
              <label htmlFor="pairing-code-input">6-Digit Pairing Code</label>
              <input
                id="pairing-code-input"
                type="text"
                inputMode="numeric"
                maxLength={8}
                placeholder="e.g. 482913"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                disabled={connState === 'connecting'}
              />
              <button
                type="submit"
                className="ms-mob-primary-btn"
                disabled={connState === 'connecting' || !codeInput.trim()}
              >
                {connState === 'connecting' ? 'Connecting…' : 'Connect to Laptop POS'}
              </button>
            </form>
          </section>
        ) : (
          <>
            {/* Connection Summary + Stats */}
            <section className="ms-mob-status-bar">
              <div>
                <strong>Paired to {staffName || 'Laptop POS'}</strong>
                <small>Total scanned: {scanCount} {scanCount === 1 ? 'saree' : 'sarees'}</small>
              </div>
              <button
                type="button"
                className="ms-mob-disconnect-btn"
                onClick={() => void handleDisconnect()}
              >
                Disconnect
              </button>
            </section>

            {/* Camera Controls & Live Preview */}
            <section className="ms-mob-card">
              <div className="ms-mob-cam-actions">
                {!cameraActive ? (
                  <button
                    type="button"
                    className="ms-mob-primary-btn"
                    onClick={() => void startCamera()}
                  >
                    <Icon name="camera" /> Start Camera Scanner
                  </button>
                ) : (
                  <div className="ms-mob-cam-btn-row">
                    <button
                      type="button"
                      className="ms-mob-stop-btn"
                      onClick={stopCamera}
                    >
                      ⏹ Stop Camera
                    </button>
                    {torchSupported && (
                      <button
                        type="button"
                        className={`ms-mob-torch-btn ${torchOn ? 'on' : ''}`}
                        onClick={() => void toggleTorch()}
                      >
                        <Icon name="zap" /> {torchOn ? 'Flash On' : 'Flash'}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {cameraError && (
                <div className="ms-mob-alert err" role="alert">
                  {cameraError}
                </div>
              )}

              {cameraActive && (
                <div className="ms-mob-viewport">
                  <video
                    ref={videoRef}
                    className="ms-mob-video"
                    playsInline
                    muted
                    autoPlay
                  />
                  <div className="pos-cam-overlay" aria-hidden="true">
                    <div className={`pos-cam-frame ${sending ? 'detected' : ''}`}>
                      <span className="pos-cam-corner tl" />
                      <span className="pos-cam-corner tr" />
                      <span className="pos-cam-corner bl" />
                      <span className="pos-cam-corner br" />
                      <div className="pos-cam-laser" />
                    </div>
                  </div>
                  {cameraStarting && (
                    <div className="pos-cam-starting">Opening rear camera…</div>
                  )}
                </div>
              )}

              {/* Feedback Banner */}
              {feedback && (
                <div
                  className={`ms-mob-alert ${feedback.ok ? 'ok' : 'err'}`}
                  role="status"
                >
                  {feedback.text}
                </div>
              )}

              {/* Manual Barcode Fallback */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!manualBarcode.trim() || sending) return;
                  const code = manualBarcode.trim();
                  setManualBarcode('');
                  await sendBarcodeToLaptop(code);
                }}
                className="ms-mob-manual-form"
              >
                <input
                  type="text"
                  placeholder="Manual barcode or SKU fallback…"
                  value={manualBarcode}
                  onChange={(e) => setManualBarcode(e.target.value)}
                  disabled={sending}
                />
                <button type="submit" disabled={sending || !manualBarcode.trim()}>
                  {sending ? 'Sending…' : 'Send'}
                </button>
              </form>
            </section>

            {/* Last Scanned Product Card */}
            {(lastProduct || lastBarcode) && (
              <section className="ms-mob-card ms-mob-last-card">
                <div className="ms-mob-last-head">
                  <span>Last Scanned</span>
                  <code>{lastBarcode}</code>
                </div>
                {lastProduct && (
                  <div className="ms-mob-last-body">
                    <strong>{lastProduct.name}</strong>
                    <div className="ms-mob-last-meta">
                      {lastProduct.sku && <span>SKU: {lastProduct.sku}</span>}
                      <span>{money(lastProduct.price_paise)}</span>
                    </div>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
