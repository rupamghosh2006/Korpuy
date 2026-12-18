'use client';

import jsQR from 'jsqr';
import {
  Camera,
  Check,
  ChevronDown,
  Copy,
  MessageCircle,
  QrCode,
  Upload,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

import { AmountInput } from '@/components/AmountInput';
import { AppShell } from '@/components/AppShell';
import { Button, buttonVariants } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { ErrorState } from '@/components/ErrorState';
import { MerchantCard } from '@/components/MerchantCard';
import { usePreviewState } from '@/components/PreviewStateContext';
import { SkeletonBox } from '@/components/Skeletons';
import { formatMessage, getMessages } from '@/lib/i18n';
import {
  CURRENCY_META,
  MOCK_QR_PRESETS,
  VERIFIED_DEMO_STELLAR_ADDRESS,
  formatCurrencyAmount,
  saveStoredMockBill,
  type BillViewModel,
  type SupportedCurrency,
} from '@/lib/mock';
import { cn } from '@/lib/utils';

type Step = 1 | 2 | 3 | 'share';

interface DecodedShopQr {
  rawText: string;
  merchantName: string;
  city: string;
  currency: SupportedCurrency;
  stellarAddress: string;
  hasFixedAmount: boolean;
}

function parseShopQr(rawText: string): DecodedShopQr {
  const trimmed = rawText.trim();
  const base: DecodedShopQr = {
    rawText: trimmed,
    merchantName: 'Hanoi Family Clinic',
    city: 'Hanoi, Vietnam',
    currency: 'VND',
    stellarAddress: VERIFIED_DEMO_STELLAR_ADDRESS,
    hasFixedAmount: false,
  };

  if (!trimmed) return base;

  // Detect fixed amount inside SEP-0007 or generic QR strings
  if (trimmed.toLowerCase().startsWith('web+stellar:') || trimmed.toLowerCase().startsWith('korpuy://')) {
    try {
      const normalized = trimmed.replace(/^[a-z0-9+.-]+:\/\//i, 'https://korpuy.invalid/').replace(/^web\+stellar:/i, 'https://stellar.invalid/');
      const u = new URL(normalized);
      const amountParam = u.searchParams.get('amount')?.trim();
      if (amountParam && Number(amountParam) > 0) {
        base.hasFixedAmount = true;
      }
      const nameParam = u.searchParams.get('name')?.trim();
      const cityParam = u.searchParams.get('city')?.trim();
      const curParam = u.searchParams.get('currency')?.trim().toUpperCase() as SupportedCurrency | undefined;
      const destParam = u.searchParams.get('dest')?.trim() || u.searchParams.get('destination')?.trim();

      if (nameParam) base.merchantName = nameParam;
      if (cityParam) base.city = cityParam;
      if (curParam && curParam in CURRENCY_META) base.currency = curParam;
      if (destParam && /^G[A-Z2-7]{55}$/.test(destParam)) base.stellarAddress = destParam;
      return base;
    } catch {
      // Fallback regex parsing below
    }
  }

  if (/\bamount\s*[=:]\s*\d+/i.test(trimmed)) {
    base.hasFixedAmount = true;
  }

  const gMatch = trimmed.match(/\b(G[A-Z2-7]{55})\b/);
  if (gMatch?.[1]) {
    base.stellarAddress = gMatch[1];
  }
  return base;
}

export default function NewBillPage() {
  const m = getMessages();
  const { previewState, setPreviewState, showToast } = usePreviewState();

  const [step, setStep] = useState<Step>(1);
  const [cameraActive, setCameraActive] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pastedQr, setPastedQr] = useState('');
  const [qrRawText, setQrRawText] = useState('');
  const [qrUnsupported, setQrUnsupported] = useState(false);

  const [merchantName, setMerchantName] = useState('Hanoi Family Clinic');
  const [city, setCity] = useState('Hanoi, Vietnam');
  const [currency, setCurrency] = useState<SupportedCurrency>('VND');
  const [stellarAddress, setStellarAddress] = useState(VERIFIED_DEMO_STELLAR_ADDRESS);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [saveLiveDb, setSaveLiveDb] = useState(false);

  const [totalAmount, setTotalAmount] = useState('4200000');
  const [note, setNote] = useState("Mum's hospital bill");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdSlug, setCreatedSlug] = useState<string>('hanoi-clinic');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const applyQrText = useCallback((raw: string) => {
    const parsed = parseShopQr(raw);
    setQrRawText(parsed.rawText);
    if (parsed.hasFixedAmount) {
      setQrUnsupported(true);
      setCameraActive(false);
      return;
    }
    setQrUnsupported(false);
    setMerchantName(parsed.merchantName);
    setCity(parsed.city);
    setCurrency(parsed.currency);
    setStellarAddress(parsed.stellarAddress);
    setTotalAmount(parsed.currency === 'VND' ? '4200000' : parsed.currency === 'USD' ? '12.00' : '8000');
    setSaveLiveDb(parsed.currency === 'USD');
    setCameraActive(false);
    setStep(2);
  }, []);

  // Camera scanning loop using jsQR
  useEffect(() => {
    if (!cameraActive) return;

    let stopped = false;
    let stream: MediaStream | null = null;
    let rafId = 0;

    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraActive(false);
          setShowPasteBox(true);
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
        });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const v = videoRef.current;
        if (!v) return;
        v.srcObject = stream;
        await v.play();

        const tick = () => {
          if (stopped) return;
          const videoEl = videoRef.current;
          const canvasEl = canvasRef.current;
          if (videoEl && canvasEl && videoEl.readyState === videoEl.HAVE_ENOUGH_DATA) {
            canvasEl.width = videoEl.videoWidth;
            canvasEl.height = videoEl.videoHeight;
            const ctx = canvasEl.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(videoEl, 0, 0, canvasEl.width, canvasEl.height);
              const imgData = ctx.getImageData(0, 0, canvasEl.width, canvasEl.height);
              const decoded = jsQR(imgData.data, imgData.width, imgData.height);
              if (decoded?.data) {
                applyQrText(decoded.data);
                return;
              }
            }
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch {
        setCameraActive(false);
        setShowPasteBox(true);
      }
    }

    start();

    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [applyQrText, cameraActive]);

  function handleImageUpload(file: File | undefined) {
    if (!file) return;
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(data.data, data.width, data.height);
      if (decoded?.data) {
        applyQrText(decoded.data);
      } else {
        showToast('No QR found in image — paste QR text instead.', 'info');
        setShowPasteBox(true);
      }
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  }

  async function handleCreateBill(e: FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    const numericTotal = Number(totalAmount.replace(/,/g, '').trim());
    if (!Number.isFinite(numericTotal) || numericTotal <= 0) {
      setSubmitError('Please enter a valid total bill amount.');
      return;
    }

    setSubmitting(true);
    try {
      // Live Neon Postgres + Stellar Testnet persistence when USD live mode is chosen
      if (currency === 'USD' && saveLiveDb) {
        const res = await fetch('/api/bills', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: note.trim() || `${merchantName} bill`,
            merchantName: merchantName.trim(),
            merchantAddress: stellarAddress.trim(),
            totalAmount: numericTotal.toFixed(2),
            targetShares: 4,
            note: note.trim() || undefined,
            qrString: qrRawText || undefined,
            currency: 'USD',
            country: 'US',
          }),
        });
        const json = (await res.json()) as { token?: string; error?: string };
        if (!res.ok || !json.token) {
          setSubmitError(json.error || 'Could not save live Testnet bill.');
          return;
        }
        setCreatedSlug(json.token);
        setStep('share');
        return;
      }

      // Local mock bill creation (VND / PHP / TRY / offline-safe demo)
      const slugBase = merchantName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 24);
      const slug = `${slugBase || 'family-bill'}-${Math.random().toString(36).slice(2, 6)}`;
      const meta = CURRENCY_META[currency];

      const newBill: BillViewModel = {
        slug,
        source: 'mock',
        title: note.trim() || `${merchantName} bill`,
        merchantName: merchantName.trim(),
        merchantCity: city.trim() || meta.cityDefault,
        merchantAddress: stellarAddress.trim(),
        country: currency === 'VND' ? 'VN' : currency === 'PHP' ? 'PH' : currency === 'TRY' ? 'TR' : 'US',
        currency,
        totalAmount: numericTotal,
        usdcRate: meta.defaultRatePerUsdc,
        note: note.trim() || undefined,
        targetShares: 4,
        status: 'open',
        verifiedMerchant: true,
        createdAtIso: new Date().toISOString(),
        shares: [],
      };
      saveStoredMockBill(newBill);
      setCreatedSlug(slug);
      setStep('share');
    } catch {
      setSubmitError('Could not create the bill right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/b/${createdSlug}`
      : `/b/${createdSlug}`;

  const numericTotal = Number(totalAmount.replace(/,/g, '').trim()) || 0;
  const formattedTotal = formatCurrencyAmount(numericTotal, currency);
  const whatsAppText = formatMessage(m.newBill.share.whatsAppMessage, {
    title: note.trim() || merchantName,
    total: formattedTotal,
    url: shareUrl,
  });

  const stepNumber = step === 'share' ? 3 : step;

  return (
    <AppShell backHref="/" backLabel={m.nav.home}>
      {previewState === 'loading' ? (
        <div className="space-y-4">
          <SkeletonBox className="h-6 w-28" />
          <SkeletonBox className="h-64 w-full rounded-2xl" />
          <SkeletonBox className="h-12 w-full rounded-xl" />
        </div>
      ) : previewState === 'offline' ? (
        <ErrorState kind="offline" onAction={() => setPreviewState('default')} />
      ) : (
        <div className="space-y-5">
          {/* 3-Step progress dots */}
          {step !== 'share' ? (
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#5B6472]">
                {formatMessage(m.newBill.stepLabel, { current: stepNumber, total: 3 })}
              </p>
              <div className="flex items-center gap-2" aria-label={`Step ${stepNumber} of 3`}>
                {[1, 2, 3].map((dot) => (
                  <span
                    key={dot}
                    className={cn(
                      'h-2.5 rounded-full transition-all duration-200',
                      dot === stepNumber
                        ? 'w-7 bg-[#0E7C86]'
                        : dot < stepNumber
                          ? 'w-2.5 bg-[#2E8B57]'
                          : 'w-2.5 bg-[#D4C9B8]',
                    )}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {/* STEP 1: Camera viewfinder + Paste QR */}
          {step === 1 ? (
            <section className="space-y-4">
              <div className="space-y-1">
                <h1 className="font-heading text-2xl font-semibold text-[#1B2433]">
                  {m.newBill.step1.title}
                </h1>
                <p className="text-sm text-[#5B6472]">{m.newBill.step1.subtitle}</p>
              </div>

              {qrUnsupported || previewState === 'error_qr_unsupported' ? (
                <ErrorState
                  kind="qr_unsupported"
                  onAction={() => {
                    setQrUnsupported(false);
                    if (previewState === 'error_qr_unsupported') setPreviewState('default');
                  }}
                />
              ) : null}

              {/* Camera viewfinder with corner guides */}
              <div className="overflow-hidden rounded-[16px] border border-[#E5DDD0] bg-white p-4 shadow-[0_2px_10px_-2px_rgba(27,36,51,0.06)]">
                <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-2xl bg-[#1B2433]">
                  {cameraActive ? (
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-2.5 px-6 text-center text-white/90">
                      <QrCode className="h-10 w-10 text-[#F2A93B]" aria-hidden="true" />
                      <p className="text-xs font-medium text-white/85">
                        {m.newBill.step1.cameraReady}
                      </p>
                    </div>
                  )}

                  {/* 4 Corner guides */}
                  <div className="pointer-events-none absolute inset-6" aria-hidden="true">
                    <span className="absolute top-0 left-0 h-7 w-7 rounded-tl-xl border-t-[3px] border-l-[3px] border-[#0E7C86]" />
                    <span className="absolute top-0 right-0 h-7 w-7 rounded-tr-xl border-t-[3px] border-r-[3px] border-[#0E7C86]" />
                    <span className="absolute bottom-0 left-0 h-7 w-7 rounded-bl-xl border-b-[3px] border-l-[3px] border-[#0E7C86]" />
                    <span className="absolute bottom-0 right-0 h-7 w-7 rounded-br-xl border-b-[3px] border-r-[3px] border-[#0E7C86]" />
                  </div>
                </div>
                <canvas ref={canvasRef} className="hidden" />

                <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                  <Button
                    variant="primary"
                    onClick={() => setCameraActive((prev) => !prev)}
                    fullWidth
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {cameraActive ? m.newBill.step1.stopCamera : m.newBill.step1.startCamera}
                    </span>
                  </Button>

                  <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-[12px] border border-[#D4C9B8] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#1B2433] transition-colors hover:bg-[#F5EFE4] focus-within:ring-2 focus-within:ring-[#0E7C86]">
                    <Upload className="h-4 w-4 text-[#0E7C86]" aria-hidden="true" />
                    <span>{m.newBill.step1.uploadImage}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => handleImageUpload(e.target.files?.[0])}
                    />
                  </label>
                </div>

                {/* Paste QR text link */}
                <div className="mt-3 border-t border-[#E5DDD0] pt-3 text-center">
                  <button
                    type="button"
                    onClick={() => setShowPasteBox((v) => !v)}
                    className="inline-flex min-h-[44px] items-center justify-center px-3 text-sm font-semibold text-[#0E7C86] underline-offset-4 hover:underline cursor-pointer"
                  >
                    {m.newBill.step1.pasteToggle}
                  </button>
                </div>

                {showPasteBox ? (
                  <div className="mt-2 space-y-2.5 rounded-xl bg-[#FAF6EF] p-3">
                    <label
                      htmlFor="paste-qr-input"
                      className="block text-xs font-semibold text-[#1B2433]"
                    >
                      {m.newBill.step1.pasteLabel}
                    </label>
                    <textarea
                      id="paste-qr-input"
                      rows={3}
                      value={pastedQr}
                      onChange={(e) => setPastedQr(e.target.value)}
                      placeholder={m.newBill.step1.pastePlaceholder}
                      className="w-full rounded-xl border border-[#D4C9B8] bg-white px-3 py-2 text-sm text-[#1B2433] focus:border-[#0E7C86] focus:outline-none"
                    />
                    <Button
                      variant="secondary"
                      fullWidth
                      disabled={pastedQr.trim().length === 0}
                      onClick={() => applyQrText(pastedQr)}
                    >
                      {m.newBill.step1.pasteSubmit}
                    </Button>
                  </div>
                ) : null}
              </div>

              {/* Helpful demo shortcuts for easy testing */}
              <div className="space-y-2 rounded-[16px] border border-[#E5DDD0] bg-[#F5EFE4]/70 p-3.5">
                <p className="text-xs font-semibold text-[#5B6472]">Quick demo QR codes</p>
                <div className="flex flex-wrap gap-2">
                  <Chip
                    interactive
                    onClick={() => applyQrText(MOCK_QR_PRESETS.validShopQr.rawText)}
                  >
                    {m.newBill.step1.sampleValid}
                  </Chip>
                  <Chip
                    interactive
                    onClick={() => applyQrText(MOCK_QR_PRESETS.fixedAmountQr.rawText)}
                  >
                    {m.newBill.step1.sampleFixed}
                  </Chip>
                </div>
              </div>
            </section>
          ) : null}

          {/* STEP 2: Confirm merchant card */}
          {step === 2 ? (
            <section className="space-y-4">
              <div className="space-y-1">
                <h1 className="font-heading text-2xl font-semibold text-[#1B2433]">
                  {m.newBill.step2.title}
                </h1>
                <p className="text-sm text-[#5B6472]">{m.newBill.step2.subtitle}</p>
              </div>

              <MerchantCard merchantName={merchantName} city={city} currency={currency} verified />

              <div className="space-y-3.5 rounded-[16px] border border-[#E5DDD0] bg-white p-4 shadow-[0_2px_10px_-2px_rgba(27,36,51,0.05)]">
                {/* Clear mode selector: Simulated Local vs Live Stellar Testnet + Fystack */}
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-[#1B2433]">{m.newBill.step2.modeLabel}</p>
                  <div className="grid grid-cols-1 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSaveLiveDb(true);
                        setCurrency('USD');
                        setCity('San Mateo, US');
                        setTotalAmount('12.00');
                      }}
                      className={cn(
                        'rounded-xl border p-3 text-left transition-colors cursor-pointer',
                        saveLiveDb
                          ? 'border-[#0E7C86] bg-[#E6F4F5]/75'
                          : 'border-[#D4C9B8] bg-white hover:bg-[#FAF6EF]',
                      )}
                    >
                      <p className="text-xs font-bold text-[#1B2433]">
                        {m.newBill.step2.modeLiveTitle}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#5B6472]">
                        {m.newBill.step2.modeLiveDesc}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSaveLiveDb(false);
                        if (currency === 'USD') {
                          setCurrency('VND');
                          setCity(CURRENCY_META.VND.cityDefault);
                          setTotalAmount('4200000');
                        }
                      }}
                      className={cn(
                        'rounded-xl border p-3 text-left transition-colors cursor-pointer',
                        !saveLiveDb
                          ? 'border-[#0E7C86] bg-[#E6F4F5]/75'
                          : 'border-[#D4C9B8] bg-white hover:bg-[#FAF6EF]',
                      )}
                    >
                      <p className="text-xs font-bold text-[#1B2433]">
                        {m.newBill.step2.modeMockTitle}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#5B6472]">
                        {m.newBill.step2.modeMockDesc}
                      </p>
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="merchant-name"
                    className="block text-sm font-semibold text-[#1B2433]"
                  >
                    {m.newBill.step2.merchantNameLabel}
                  </label>
                  <input
                    id="merchant-name"
                    value={merchantName}
                    onChange={(e) => setMerchantName(e.target.value)}
                    className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-[#D4C9B8] bg-white px-3.5 py-2 text-[15px] text-[#1B2433] focus:border-[#0E7C86] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="merchant-city"
                      className="block text-sm font-semibold text-[#1B2433]"
                    >
                      {m.newBill.step2.cityLabel}
                    </label>
                    <input
                      id="merchant-city"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-[#D4C9B8] bg-white px-3.5 py-2 text-[15px] text-[#1B2433] focus:border-[#0E7C86] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="merchant-currency"
                      className="block text-sm font-semibold text-[#1B2433]"
                    >
                      {m.newBill.step2.currencyLabel}
                    </label>
                    <select
                      id="merchant-currency"
                      value={currency}
                      onChange={(e) => {
                        const nextCur = e.target.value as SupportedCurrency;
                        setCurrency(nextCur);
                        setCity(CURRENCY_META[nextCur].cityDefault);
                        setTotalAmount(
                          nextCur === 'VND' ? '4200000' : nextCur === 'USD' ? '12.00' : '8000',
                        );
                        setSaveLiveDb(nextCur === 'USD');
                      }}
                      className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-[#D4C9B8] bg-white px-3 py-2 text-[15px] font-medium text-[#1B2433] focus:border-[#0E7C86] focus:outline-none"
                    >
                      <option value="VND">VND (₫)</option>
                      <option value="USD">USD ($)</option>
                      <option value="PHP">PHP (₱)</option>
                      <option value="TRY">TRY (₺)</option>
                    </select>
                  </div>
                </div>

                {/* Optional developer Testnet address toggle */}
                <div className="border-t border-[#E5DDD0] pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAdvanced((v) => !v)}
                    className="flex min-h-[44px] w-full items-center justify-between text-xs font-semibold text-[#5B6472] cursor-pointer"
                  >
                    <span>{m.newBill.step2.advancedToggle}</span>
                    <ChevronDown
                      className={cn(
                        'h-4 w-4 transition-transform',
                        showAdvanced && 'rotate-180',
                      )}
                      aria-hidden="true"
                    />
                  </button>

                  {showAdvanced ? (
                    <div className="mt-2 space-y-3 rounded-xl bg-[#FAF6EF] p-3">
                      <div>
                        <label
                          htmlFor="stellar-address"
                          className="block text-xs font-semibold text-[#1B2433]"
                        >
                          {m.newBill.step2.stellarAddressLabel}
                        </label>
                        <input
                          id="stellar-address"
                          value={stellarAddress}
                          onChange={(e) => setStellarAddress(e.target.value)}
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-[#D4C9B8] bg-white px-3 py-2 font-mono text-xs text-[#1B2433]"
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="flex gap-2.5">
                <Button variant="outline" onClick={() => setStep(1)}>
                  {m.nav.back}
                </Button>
                <Button
                  variant="primary"
                  fullWidth
                  disabled={merchantName.trim().length < 2}
                  onClick={() => setStep(3)}
                >
                  {m.newBill.step2.confirmButton}
                </Button>
              </div>
            </section>
          ) : null}

          {/* STEP 3: Amount & note */}
          {step === 3 ? (
            <form onSubmit={handleCreateBill} className="space-y-4">
              <div className="space-y-1">
                <h1 className="font-heading text-2xl font-semibold text-[#1B2433]">
                  {m.newBill.step3.title}
                </h1>
                <p className="text-sm text-[#5B6472]">
                  {formatMessage(m.newBill.step3.subtitle, { currency })}
                </p>
              </div>

              <div className="space-y-4 rounded-[16px] border border-[#E5DDD0] bg-white p-4 shadow-[0_2px_10px_-2px_rgba(27,36,51,0.06)]">
                <AmountInput
                  id="new-bill-total"
                  label={m.newBill.step3.totalLabel}
                  value={totalAmount}
                  onChange={setTotalAmount}
                  currency={currency}
                  errorText={submitError ?? undefined}
                />

                <div>
                  <label htmlFor="bill-note" className="block text-sm font-semibold text-[#1B2433]">
                    {m.newBill.step3.noteLabel}
                  </label>
                  <textarea
                    id="bill-note"
                    rows={2}
                    maxLength={240}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={m.newBill.step3.notePlaceholder}
                    className="mt-1.5 w-full rounded-[12px] border border-[#D4C9B8] bg-white px-3.5 py-2.5 text-[15px] text-[#1B2433] focus:border-[#0E7C86] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex gap-2.5">
                <Button variant="outline" onClick={() => setStep(2)}>
                  {m.nav.back}
                </Button>
                <Button type="submit" variant="primary" fullWidth disabled={submitting}>
                  {submitting ? m.newBill.step3.creatingButton : m.newBill.step3.createButton}
                </Button>
              </div>
            </form>
          ) : null}

          {/* SHARE SCREEN */}
          {step === 'share' ? (
            <section className="space-y-4">
              <div className="rounded-[16px] border border-[#B6DEC6] bg-white p-5 shadow-[0_2px_10px_-2px_rgba(27,36,51,0.06)]">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EAF6EE] px-3 py-1 text-xs font-semibold text-[#1E6B42]">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  {m.newBill.share.badge}
                </span>

                <h1 className="font-heading mt-3 text-2xl font-semibold text-[#1B2433]">
                  {m.newBill.share.title}
                </h1>
                <p className="mt-1 text-sm text-[#5B6472]">{m.newBill.share.subtitle}</p>

                <div className="mt-4 rounded-xl border border-[#E5DDD0] bg-[#FAF6EF] p-3.5">
                  <p className="text-xs font-semibold text-[#5B6472]">{merchantName}</p>
                  <p className="tabular-nums mt-0.5 text-lg font-bold text-[#1B2433]">
                    {formattedTotal}
                  </p>
                  <p className="mt-2 break-all rounded-lg bg-white px-2.5 py-2 font-mono text-xs text-[#454E5B]">
                    {shareUrl}
                  </p>
                </div>

                <div className="mt-4 space-y-2.5">
                  <Button
                    variant="outline"
                    fullWidth
                    onClick={async () => {
                      await navigator.clipboard.writeText(shareUrl);
                      showToast(m.common.copied);
                    }}
                  >
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    <span>{m.common.copy}</span>
                  </Button>

                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(whatsAppText)}`}
                    target="_blank"
                    rel="noreferrer"
                    className={buttonVariants({ variant: 'whatsapp', fullWidth: true })}
                  >
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    <span>{m.common.shareWhatsApp}</span>
                  </a>

                  <Link
                    href={`/b/${encodeURIComponent(createdSlug)}`}
                    className={buttonVariants({ variant: 'primary', size: 'lg', fullWidth: true })}
                  >
                    {m.newBill.share.openBill}
                  </Link>
                </div>
              </div>
            </section>
          ) : null}
        </div>
      )}
    </AppShell>
  );
}
