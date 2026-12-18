'use client';

import jsQR from 'jsqr';
import { useEffect, useRef, useState } from 'react';

export interface ParsedQrResult {
  rawText: string;
  stellarAddress?: string;
  suggestedAmount?: string;
  memoNote?: string;
}

function parsePaymentQrText(rawText: string): ParsedQrResult {
  const trimmed = rawText.trim();
  const result: ParsedQrResult = { rawText: trimmed };

  // Check SEP-0007 web+stellar:pay?destination=G...&amount=...&memo=...
  if (trimmed.toLowerCase().startsWith('web+stellar:')) {
    try {
      const normalized = trimmed.replace(/^web\+stellar:/i, 'https://stellar.invalid/');
      const u = new URL(normalized);
      const dest = u.searchParams.get('destination')?.trim();
      const amount = u.searchParams.get('amount')?.trim();
      const memo = u.searchParams.get('memo')?.trim();
      if (dest && /^G[A-Z2-7]{55}$/.test(dest)) {
        result.stellarAddress = dest;
      }
      if (amount && /^\d+(?:\.\d{1,2})?$/.test(amount)) {
        result.suggestedAmount = amount;
      }
      if (memo) {
        result.memoNote = memo;
      }
      return result;
    } catch {
      // Fall through to regex scan
    }
  }

  const gMatch = trimmed.match(/\b(G[A-Z2-7]{55})\b/);
  if (gMatch?.[1]) {
    result.stellarAddress = gMatch[1];
  }
  return result;
}

export function QrScannerCard({ onDecoded }: { onDecoded: (parsed: ParsedQrResult) => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!cameraActive) return;

    let stopped = false;
    let stream: MediaStream | null = null;
    let rafId = 0;

    async function startCamera() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setStatusMessage('Camera unavailable on this browser. Upload a QR image instead.');
          setCameraActive(false);
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
        });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

        const tick = () => {
          if (stopped) return;
          const v = videoRef.current;
          const c = canvasRef.current;
          if (v && c && v.readyState === v.HAVE_ENOUGH_DATA) {
            c.width = v.videoWidth;
            c.height = v.videoHeight;
            const ctx = c.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, c.width, c.height);
              const imgData = ctx.getImageData(0, 0, c.width, c.height);
              const qr = jsQR(imgData.data, imgData.width, imgData.height);
              if (qr?.data) {
                setStatusMessage('QR scanned cleanly.');
                onDecoded(parsePaymentQrText(qr.data));
                setCameraActive(false);
                return;
              }
            }
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch {
        setStatusMessage('Camera permission denied or unavailable. Upload a QR image instead.');
        setCameraActive(false);
      }
    }

    startCamera();

    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [cameraActive, onDecoded]);

  function handleImageUpload(file: File | undefined) {
    if (!file) return;
    setStatusMessage('Decoding uploaded QR image...');
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        setStatusMessage('Unable to inspect uploaded image.');
        return;
      }
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height);
      if (!decoded?.data) {
        setStatusMessage('No QR code detected in that image. You can still type the address below.');
        return;
      }
      setStatusMessage('QR decoded from image.');
      onDecoded(parsePaymentQrText(decoded.data));
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setStatusMessage('Could not load that image file.');
    };

    img.src = objectUrl;
  }

  return (
    <div className="rounded-2xl border border-[#E5DDD0] bg-[#FFFDF9] p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-[#1C2421]">Scan or upload payment QR (optional)</p>
          <p className="text-xs text-[#5E6D67]">
            Extracts SEP-0007 Stellar payment details or stores an invoice reference privately on server.
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setStatusMessage(null);
            setCameraActive((prev) => !prev);
          }}
          className="rounded-xl border border-[#1D4E3E]/30 bg-[#EEF5F2] px-3.5 py-2 text-sm font-medium text-[#1D4E3E] hover:bg-[#E1EFE9]"
        >
          {cameraActive ? 'Stop camera' : 'Open camera scanner'}
        </button>

        <label className="cursor-pointer rounded-xl border border-[#D8CFC0] bg-white px-3.5 py-2 text-sm font-medium text-[#3E514A] hover:bg-[#F5F0E6]">
          Upload QR image
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handleImageUpload(e.target.files?.[0])}
          />
        </label>
      </div>

      {cameraActive ? (
        <div className="mt-3 overflow-hidden rounded-xl border border-[#D8CFC0] bg-black">
          <video ref={videoRef} playsInline muted className="h-52 w-full object-cover" />
        </div>
      ) : null}
      <canvas ref={canvasRef} className="hidden" />

      {statusMessage ? (
        <p className="mt-2.5 text-xs font-medium text-[#1D4E3E]">{statusMessage}</p>
      ) : null}
    </div>
  );
}
