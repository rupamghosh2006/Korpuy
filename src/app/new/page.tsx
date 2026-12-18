'use client';

import jsQR from 'jsqr';
import {
  Camera,
  Check,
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
import { KorpuyLogo } from '@/components/KorpuyLogo';
import { MerchantCard } from '@/components/MerchantCard';
import { usePreviewState } from '@/components/PreviewStateContext';
import { SkeletonBox } from '@/components/Skeletons';
import { formatMessage, getMessages } from '@/lib/i18n';
import {
  CURRENCY_META,
  MOCK_QR_PRESETS,
  VERIFIED_DEMO_STELLAR_ADDRESS,
  formatCurrencyAmount,
} from '@/lib/mock';
import { parsePaymentQrLocally } from '@/lib/qr-parser';
import { cn } from '@/lib/utils';

type Step = 1 | 2 | 3 | 'share';
type LiveCurrency = 'USD' | 'VND' | 'PHP';

const SAMPLE_VIETQR =
  '00020101021238600010A00000072701300006970407011697040000000000180208QRIBFTTA53037045802VN63047A5B';

export default function NewBillPage() {
  const m = getMessages();
  const { previewState, setPreviewState, showToast } = usePreviewState();

  const [step, setStep] = useState<Step>(1);
  const [cameraActive, setCameraActive] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pastedQr, setPastedQr] = useState('');
  const [qrRawText, setQrRawText] = useState('');
  const [qrUnsupported, setQrUnsupported] = useState(false);
  const [parsingQr, setParsingQr] = useState(false);
  const [qrVerificationNote, setQrVerificationNote] = useState<string | null>(null);

  const [merchantName, setMerchantName] = useState('San Mateo Community Clinic');
  const [city, setCity] = useState('San Mateo, US');
  const [currency, setCurrency] = useState<LiveCurrency>('USD');
  const [country, setCountry] = useState('US');
  const [stellarAddress, setStellarAddress] = useState(VERIFIED_DEMO_STELLAR_ADDRESS);

  const [totalAmount, setTotalAmount] = useState('3.00');
  const [targetShares, setTargetShares] = useState(2);
  const [note, setNote] = useState("Mum's clinic bill");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [readinessSteps, setReadinessSteps] = useState<string[]>([]);
  const [createdSlug, setCreatedSlug] = useState<string>('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const applyQrText = useCallback(async (raw: string) => {
    setParsingQr(true);
    setCameraActive(false);
    try {
      const res = await fetch('/api/qr/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ qrString: raw }),
      });

      const parsed = res.ok
        ? ((await res.json()) as ReturnType<typeof parsePaymentQrLocally> & {
            verificationSource?: string;
          })
        : { ...parsePaymentQrLocally(raw), verificationSource: 'local' };

      setQrRawText(parsed.rawText);
      if (parsed.hasFixedAmount) {
        setQrUnsupported(true);
        return;
      }

      setQrUnsupported(false);
      setMerchantName(parsed.merchantName);
      setCity(parsed.city);
      setCountry(parsed.country);

      const nextCur: LiveCurrency =
        parsed.currency === 'VND' ? 'VND' : parsed.currency === 'PHP' ? 'PHP' : 'USD';
      setCurrency(nextCur);
      setTotalAmount(nextCur === 'VND' ? '250000' : nextCur === 'PHP' ? '500.00' : '3.00');
      setStellarAddress(parsed.stellarAddress);
      setQrVerificationNote(
        parsed.verificationSource === 'gaian'
          ? 'Verified via Gaian QR API'
          : parsed.format === 'emvco'
            ? 'Verified EMVCo VietQR / QR Ph format (Gaian fallback active)'
            : null,
      );
      setStep(2);
    } finally {
      setParsingQr(false);
    }
  }, []);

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
                void applyQrText(decoded.data);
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
        void applyQrText(decoded.data);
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
    setReadinessSteps([]);

    const numericTotal = Number(totalAmount.replace(/,/g, '').trim());
    if (!Number.isFinite(numericTotal) || numericTotal <= 0) {
      setSubmitError('Enter a valid total bill amount.');
      return;
    }

    const formattedAmount =
      currency === 'VND' ? String(Math.round(numericTotal)) : numericTotal.toFixed(2);

    setSubmitting(true);
    try {
      const res = await fetch('/api/bills', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: note.trim() || `${merchantName.trim()} bill`,
          merchantName: merchantName.trim(),
          merchantAddress: stellarAddress.trim(),
          totalAmount: formattedAmount,
          targetShares,
          note: note.trim() || undefined,
          qrString: qrRawText || undefined,
          currency,
          country,
        }),
      });
      const json = (await res.json()) as {
        token?: string;
        error?: string;
        readiness?: { fixSteps?: string[] };
      };
      if (!res.ok || !json.token) {
        setSubmitError(json.error || 'Could not create bill on Stellar Testnet.');
        if (json.readiness?.fixSteps?.length) {
          setReadinessSteps(json.readiness.fixSteps);
        }
        return;
      }

      setCreatedSlug(json.token);
      setStep('share');
    } catch {
      setSubmitError('Network error creating bill. Check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const shareUrl =
    typeof window !== 'undefined' && createdSlug
      ? `${window.location.origin}/b/${createdSlug}`
      : createdSlug
        ? `/b/${createdSlug}`
        : '';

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
          {step !== 'share' ? (
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#5B6472] dark:text-[#A8B2C1]">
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
                          : 'w-2.5 bg-[#D4C9B8] dark:bg-[#3A475E]',
                    )}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {step === 1 ? (
            <section className="space-y-4">
              <div className="space-y-1">
                <h1 className="font-heading text-2xl font-semibold text-[#1B2433] dark:text-[#F3EFE6]">
                  {m.newBill.step1.title}
                </h1>
                <p className="text-sm text-[#5B6472] dark:text-[#A8B2C1]">{m.newBill.step1.subtitle}</p>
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

              <div className="overflow-hidden rounded-[16px] border border-[#E5DDD0] bg-white p-4 shadow-[0_2px_10px_-2px_rgba(27,36,51,0.06)] dark:border-[#2B3648] dark:bg-[#1A2230]">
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
                        {parsingQr ? 'Checking QR with Gaian & EMVCo...' : m.newBill.step1.cameraReady}
                      </p>
                    </div>
                  )}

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

                  <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-[12px] border border-[#D4C9B8] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#1B2433] transition-colors hover:bg-[#F5EFE4] focus-within:ring-2 focus-within:ring-[#0E7C86] dark:border-[#3A475E] dark:bg-[#222B3B] dark:text-[#F3EFE6] dark:hover:bg-[#283346]">
                    <Upload className="h-4 w-4 text-[#0E7C86] dark:text-[#45BFC9]" aria-hidden="true" />
                    <span>{m.newBill.step1.uploadImage}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => handleImageUpload(e.target.files?.[0])}
                    />
                  </label>
                </div>

                <div className="mt-3 border-t border-[#E5DDD0] pt-3 text-center dark:border-[#2B3648]">
                  <button
                    type="button"
                    onClick={() => setShowPasteBox((v) => !v)}
                    className="inline-flex min-h-[44px] items-center justify-center px-3 text-sm font-semibold text-[#0E7C86] underline-offset-4 hover:underline dark:text-[#45BFC9] cursor-pointer"
                  >
                    {m.newBill.step1.pasteToggle}
                  </button>
                </div>

                {showPasteBox ? (
                  <div className="mt-2 space-y-2.5 rounded-xl bg-[#FAF6EF] p-3 dark:bg-[#121821]">
                    <label
                      htmlFor="paste-qr-input"
                      className="block text-xs font-semibold text-[#1B2433] dark:text-[#F3EFE6]"
                    >
                      {m.newBill.step1.pasteLabel}
                    </label>
                    <textarea
                      id="paste-qr-input"
                      rows={3}
                      value={pastedQr}
                      onChange={(e) => setPastedQr(e.target.value)}
                      placeholder={m.newBill.step1.pastePlaceholder}
                      className="w-full rounded-xl border border-[#D4C9B8] bg-white px-3 py-2 text-sm text-[#1B2433] focus:border-[#0E7C86] focus:outline-none dark:border-[#3A475E] dark:bg-[#1A2230] dark:text-[#F3EFE6]"
                    />
                    <Button
                      variant="secondary"
                      fullWidth
                      disabled={parsingQr || pastedQr.trim().length === 0}
                      onClick={() => void applyQrText(pastedQr)}
                    >
                      {m.newBill.step1.pasteSubmit}
                    </Button>
                  </div>
                ) : null}
              </div>

              <div className="space-y-2 rounded-[16px] border border-[#E5DDD0] bg-[#F5EFE4]/70 p-3.5 dark:border-[#2B3648] dark:bg-[#1A2230]/85">
                <p className="text-xs font-semibold text-[#5B6472] dark:text-[#A8B2C1]">
                  Quick Testnet QR samples
                </p>
                <div className="flex flex-wrap gap-2">
                  <Chip interactive onClick={() => void applyQrText(SAMPLE_VIETQR)}>
                    Try Hanoi VietQR (VND)
                  </Chip>
                  <Chip
                    interactive
                    onClick={() => {
                      setQrRawText('');
                      setQrVerificationNote(null);
                      setMerchantName('San Mateo Community Clinic');
                      setCity('San Mateo, US');
                      setCountry('US');
                      setCurrency('USD');
                      setTotalAmount('3.00');
                      setStellarAddress(VERIFIED_DEMO_STELLAR_ADDRESS);
                      setStep(2);
                    }}
                  >
                    Use US clinic (USD)
                  </Chip>
                  <Chip
                    interactive
                    onClick={() => void applyQrText(MOCK_QR_PRESETS.fixedAmountQr.rawText)}
                  >
                    {m.newBill.step1.sampleFixed}
                  </Chip>
                </div>
              </div>
            </section>
          ) : null}

          {step === 2 ? (
            <section className="space-y-4">
              <div className="space-y-1">
                <h1 className="font-heading text-2xl font-semibold text-[#1B2433] dark:text-[#F3EFE6]">
                  {m.newBill.step2.title}
                </h1>
                <p className="text-sm text-[#5B6472] dark:text-[#A8B2C1]">{m.newBill.step2.subtitle}</p>
              </div>

              <MerchantCard
                merchantName={merchantName}
                city={city}
                currency={currency}
                note={qrVerificationNote ?? undefined}
                verified
              />

              <div className="space-y-3.5 rounded-[16px] border border-[#E5DDD0] bg-white p-4 shadow-[0_2px_10px_-2px_rgba(27,36,51,0.05)] dark:border-[#2B3648] dark:bg-[#1A2230]">
                <div className="rounded-xl border border-[#BDE0E4] bg-[#E6F4F5]/70 px-3 py-2.5 text-xs text-[#0A5A62] dark:border-[#1F5E66] dark:bg-[#13353D] dark:text-[#6ED6DF]">
                  <strong>Live Stellar Testnet + Fystack MPC:</strong> Saves to Neon Postgres and
                  settles Circle Testnet USDC on-chain.
                </div>

                <div>
                  <label
                    htmlFor="merchant-name"
                    className="block text-sm font-semibold text-[#1B2433] dark:text-[#F3EFE6]"
                  >
                    {m.newBill.step2.merchantNameLabel}
                  </label>
                  <input
                    id="merchant-name"
                    value={merchantName}
                    onChange={(e) => setMerchantName(e.target.value)}
                    className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-[#D4C9B8] bg-white px-3.5 py-2 text-[15px] text-[#1B2433] focus:border-[#0E7C86] focus:outline-none dark:border-[#3A475E] dark:bg-[#121821] dark:text-[#F3EFE6]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="merchant-city"
                      className="block text-sm font-semibold text-[#1B2433] dark:text-[#F3EFE6]"
                    >
                      {m.newBill.step2.cityLabel}
                    </label>
                    <input
                      id="merchant-city"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-[#D4C9B8] bg-white px-3.5 py-2 text-[15px] text-[#1B2433] focus:border-[#0E7C86] focus:outline-none dark:border-[#3A475E] dark:bg-[#121821] dark:text-[#F3EFE6]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="merchant-currency"
                      className="block text-sm font-semibold text-[#1B2433] dark:text-[#F3EFE6]"
                    >
                      {m.newBill.step2.currencyLabel}
                    </label>
                    <select
                      id="merchant-currency"
                      value={currency}
                      onChange={(e) => {
                        const nextCur = e.target.value as LiveCurrency;
                        setCurrency(nextCur);
                        setCountry(nextCur === 'VND' ? 'VN' : nextCur === 'PHP' ? 'PH' : 'US');
                        setCity(CURRENCY_META[nextCur].cityDefault);
                        setTotalAmount(
                          nextCur === 'VND' ? '250000' : nextCur === 'PHP' ? '500.00' : '3.00',
                        );
                      }}
                      className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-[#D4C9B8] bg-white px-3 py-2 text-[15px] font-medium text-[#1B2433] focus:border-[#0E7C86] focus:outline-none dark:border-[#3A475E] dark:bg-[#121821] dark:text-[#F3EFE6]"
                    >
                      <option value="USD">USD ($)</option>
                      <option value="VND">VND (₫)</option>
                      <option value="PHP">PHP (₱)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="stellar-address"
                      className="block text-xs font-semibold text-[#1B2433] dark:text-[#F3EFE6]"
                    >
                      {m.newBill.step2.stellarAddressLabel}
                    </label>
                    <button
                      type="button"
                      onClick={() => setStellarAddress(VERIFIED_DEMO_STELLAR_ADDRESS)}
                      className="text-xs font-semibold text-[#0E7C86] underline hover:opacity-80 dark:text-[#45BFC9] cursor-pointer"
                    >
                      Use Testnet demo recipient
                    </button>
                  </div>
                  <input
                    id="stellar-address"
                    required
                    minLength={56}
                    maxLength={56}
                    value={stellarAddress}
                    onChange={(e) => setStellarAddress(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#D4C9B8] bg-white px-3 py-2 font-mono text-xs text-[#1B2433] dark:border-[#3A475E] dark:bg-[#121821] dark:text-[#F3EFE6]"
                  />
                </div>
              </div>

              <div className="flex gap-2.5">
                <Button variant="outline" onClick={() => setStep(1)}>
                  {m.nav.back}
                </Button>
                <Button
                  variant="primary"
                  fullWidth
                  disabled={merchantName.trim().length < 2 || stellarAddress.trim().length !== 56}
                  onClick={() => setStep(3)}
                >
                  {m.newBill.step2.confirmButton}
                </Button>
              </div>
            </section>
          ) : null}

          {step === 3 ? (
            <form onSubmit={handleCreateBill} className="space-y-4">
              <div className="space-y-1">
                <h1 className="font-heading text-2xl font-semibold text-[#1B2433] dark:text-[#F3EFE6]">
                  {m.newBill.step3.title}
                </h1>
                <p className="text-sm text-[#5B6472] dark:text-[#A8B2C1]">
                  {formatMessage(m.newBill.step3.subtitle, { currency })}
                </p>
              </div>

              <div className="space-y-4 rounded-[16px] border border-[#E5DDD0] bg-white p-4 shadow-[0_2px_10px_-2px_rgba(27,36,51,0.06)] dark:border-[#2B3648] dark:bg-[#1A2230]">
                <AmountInput
                  id="new-bill-total"
                  label={m.newBill.step3.totalLabel}
                  value={totalAmount}
                  onChange={setTotalAmount}
                  currency={currency}
                  helperText={
                    currency === 'USD'
                      ? '1.00 USD = 1.00 Circle Testnet USDC on Stellar'
                      : `Settled on Stellar Testnet in USDC (1 USDC = ${CURRENCY_META[currency].defaultRatePerUsdc.toLocaleString('en-US')} ${currency})`
                  }
                  errorText={submitError ?? undefined}
                />

                {readinessSteps.length > 0 ? (
                  <ul className="list-disc space-y-1 rounded-xl bg-[#FCECE8] p-3 pl-6 text-xs text-[#A83E28] dark:bg-[#361C19] dark:text-[#F29582]">
                    {readinessSteps.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                ) : null}

                <div>
                  <span className="block text-sm font-semibold text-[#1B2433] dark:text-[#F3EFE6]">
                    Suggested family shares
                  </span>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {[1, 2, 3, 4].map((count) => (
                      <Chip
                        key={count}
                        interactive
                        selected={targetShares === count}
                        onClick={() => setTargetShares(count)}
                      >
                        {count} {count === 1 ? 'share' : 'shares'}
                      </Chip>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="bill-note"
                    className="block text-sm font-semibold text-[#1B2433] dark:text-[#F3EFE6]"
                  >
                    {m.newBill.step3.noteLabel}
                  </label>
                  <textarea
                    id="bill-note"
                    rows={2}
                    maxLength={240}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={m.newBill.step3.notePlaceholder}
                    className="mt-1.5 w-full rounded-[12px] border border-[#D4C9B8] bg-white px-3.5 py-2.5 text-[15px] text-[#1B2433] focus:border-[#0E7C86] focus:outline-none dark:border-[#3A475E] dark:bg-[#121821] dark:text-[#F3EFE6]"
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

          {step === 'share' ? (
            <section className="space-y-4">
              <div className="rounded-[16px] border border-[#B6DEC6] bg-white p-5 shadow-[0_2px_10px_-2px_rgba(27,36,51,0.06)] dark:border-[#255B3F] dark:bg-[#1A2230]">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EAF6EE] px-3 py-1 text-xs font-semibold text-[#1E6B42] dark:bg-[#133324] dark:text-[#7CE0A6]">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    {m.newBill.share.badge}
                  </span>
                  <KorpuyLogo size="xs" />
                </div>

                <h1 className="font-heading mt-3 text-2xl font-semibold text-[#1B2433] dark:text-[#F3EFE6]">
                  {m.newBill.share.title}
                </h1>
                <p className="mt-1 text-sm text-[#5B6472] dark:text-[#A8B2C1]">
                  {m.newBill.share.subtitle}
                </p>

                <div className="mt-4 rounded-xl border border-[#E5DDD0] bg-[#FAF6EF] p-3.5 dark:border-[#2B3648] dark:bg-[#121821]">
                  <p className="text-xs font-semibold text-[#5B6472] dark:text-[#A8B2C1]">
                    {merchantName}
                  </p>
                  <p className="tabular-nums mt-0.5 text-lg font-bold text-[#1B2433] dark:text-[#F3EFE6]">
                    {formattedTotal}
                  </p>
                  <p className="mt-2 break-all rounded-lg bg-white px-2.5 py-2 font-mono text-xs text-[#454E5B] dark:bg-[#1A2230] dark:text-[#D5DCE6]">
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
