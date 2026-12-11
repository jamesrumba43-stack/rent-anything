import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { authService } from '../services/authService';
import { User } from '../types/marketplace';

interface OtpVerificationPanelProps {
  email: string;
  initialExpiresAt?: number | null;
  initialCooldownSeconds?: number;
  initialError?: string | null;
  emailProviderConfigured?: boolean;
  onVerified: (user: User) => Promise<void> | void;
  onSignOut: () => Promise<void> | void;
  signOutLabel?: string;
}

function formatSecondsMMSS(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const OtpVerificationPanel: React.FC<OtpVerificationPanelProps> = ({
  email,
  initialExpiresAt = null,
  initialCooldownSeconds = 0,
  initialError = null,
  emailProviderConfigured = false,
  onVerified,
  onSignOut,
  signOutLabel = 'Sign out & use another email',
}) => {
  const [code, setCode] = useState('');
  const [expiresAt, setExpiresAt] = useState<number | null>(initialExpiresAt);
  const [cooldownLeft, setCooldownLeft] = useState<number>(initialCooldownSeconds);
  const [firebaseCooldown, setFirebaseCooldown] = useState<number>(initialCooldownSeconds);
  const [expiryLeft, setExpiryLeft] = useState<number>(() =>
    initialExpiresAt ? Math.max(0, Math.ceil((initialExpiresAt - Date.now()) / 1000)) : 0
  );
  const [attemptsRemaining, setAttemptsRemaining] = useState<number | null>(5);
  const [error, setError] = useState<string | null>(initialError);
  const [statusMessage, setStatusMessage] = useState<string | null>(
    !initialError
      ? 'We sent a Firebase verification link to your email inbox. Click the link, then tap "I\'ve Verified My Email".'
      : null
  );
  const [isCheckingLink, setIsCheckingLink] = useState(false);
  const [isSendingLink, setIsSendingLink] = useState(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [isResendingOtp, setIsResendingOtp] = useState(false);

  useEffect(() => {
    setExpiresAt(initialExpiresAt);
    setExpiryLeft(
      initialExpiresAt ? Math.max(0, Math.ceil((initialExpiresAt - Date.now()) / 1000)) : 0
    );
  }, [initialExpiresAt]);

  useEffect(() => {
    setCooldownLeft(initialCooldownSeconds);
    setFirebaseCooldown(initialCooldownSeconds);
  }, [initialCooldownSeconds]);

  useEffect(() => {
    if (initialError) setError(initialError);
  }, [initialError]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCooldownLeft((prev) => (prev > 0 ? prev - 1 : 0));
      setFirebaseCooldown((prev) => (prev > 0 ? prev - 1 : 0));
      if (expiresAt) {
        const secs = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
        setExpiryLeft(secs);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  const handleCheckFirebaseVerification = async () => {
    setError(null);
    setStatusMessage(null);
    setIsCheckingLink(true);
    try {
      const res = await authService.checkFirebaseEmailVerification();
      if (res.error) {
        setError(res.error);
        return;
      }
      if (res.user && !res.requiresOtpVerification) {
        await onVerified(res.user);
        return;
      }
      setError(
        'Email verification is still pending. Please open the Firebase verification email sent to your inbox (and check Spam), click the link, then press Check Verification Status again.'
      );
    } finally {
      setIsCheckingLink(false);
    }
  };

  const handleResendFirebaseVerification = async () => {
    if (firebaseCooldown > 0 || isSendingLink) return;
    setError(null);
    setStatusMessage(null);
    setIsSendingLink(true);
    try {
      const res = await authService.sendFirebaseVerificationEmail();
      if (!res.ok) {
        setError(res.error ?? 'Could not send Firebase verification email right now.');
        return;
      }
      if (res.alreadyVerified) {
        const refreshed = await authService.checkFirebaseEmailVerification();
        if (refreshed.user && !refreshed.requiresOtpVerification) {
          await onVerified(refreshed.user);
          return;
        }
      }
      setFirebaseCooldown(60);
      setStatusMessage(
        `A fresh Firebase verification link has been sent to ${email}. Check your inbox or spam folder.`
      );
    } finally {
      setIsSendingLink(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);

    const cleaned = code.replace(/\D/g, '').slice(0, 6);
    if (cleaned.length !== 6) {
      setError('Enter the complete 6-digit numeric verification code.');
      return;
    }

    setIsVerifyingOtp(true);
    const res = await authService.verifyOtp(cleaned);
    setIsVerifyingOtp(false);

    if (!res.verified || !res.user) {
      if (typeof res.attemptsRemaining === 'number') {
        setAttemptsRemaining(res.attemptsRemaining);
      }
      setError(res.error ?? 'Incorrect or expired verification code.');
      return;
    }

    await onVerified(res.user);
  };

  const handleResendOtp = async () => {
    if (cooldownLeft > 0 || isResendingOtp) return;
    setError(null);
    setStatusMessage(null);
    setIsResendingOtp(true);

    const res = await authService.sendOtp();
    setIsResendingOtp(false);

    if (res.alreadyVerified) {
      const refreshed = await authService.syncAuthenticatedSession({ forceRefreshToken: true });
      if (refreshed.user && !refreshed.requiresOtpVerification) {
        await onVerified(refreshed.user);
      }
      return;
    }

    if (!res.sent) {
      if (typeof res.retryAfterSeconds === 'number') {
        setCooldownLeft(res.retryAfterSeconds);
      }
      setError(res.error ?? 'Could not send a new verification code.');
      return;
    }

    setCode('');
    setExpiresAt(res.expiresAt ?? Date.now() + 5 * 60 * 1000);
    setExpiryLeft(300);
    setCooldownLeft(res.cooldownSeconds ?? 60);
    setAttemptsRemaining(res.attemptsRemaining ?? 5);
    setStatusMessage('A fresh 6-digit OTP has been sent to your email.');
  };

  return (
    <div className="space-y-4">
      {/* Status Banner */}
      <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
          <Mail className="w-5 h-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-900">
              Email verification required
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
              <Clock className="w-3 h-3" />
              Pending Verification
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-1 break-all">
            Destination: <span className="font-semibold text-slate-900">{email}</span>
          </p>
          <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
            Renting, buying, selling, messaging, and account security actions stay locked until your email address is verified.
          </p>
        </div>
      </div>

      {/* Primary Firebase Email Verification Actions */}
      <div className="space-y-2.5">
        <button
          type="button"
          onClick={handleCheckFirebaseVerification}
          disabled={isCheckingLink}
          className="w-full min-h-[46px] rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:bg-slate-300 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <ShieldCheck className="w-4 h-4" />
          <span>
            {isCheckingLink
              ? 'Checking Firebase verification...'
              : "I've Verified My Email (Continue)"}
          </span>
        </button>

        <button
          type="button"
          onClick={handleResendFirebaseVerification}
          disabled={firebaseCooldown > 0 || isSendingLink}
          className="w-full min-h-[42px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isSendingLink ? 'animate-spin' : ''}`} />
          <span>
            {isSendingLink
              ? 'Sending Firebase verification email...'
              : firebaseCooldown > 0
              ? `Resend Verification Email in ${firebaseCooldown}s`
              : 'Resend Verification Email'}
          </span>
        </button>
      </div>

      {statusMessage && !error && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 text-xs text-emerald-800 flex items-start gap-2 leading-relaxed">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
          <span>{statusMessage}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs font-medium text-rose-700 flex items-start gap-2 leading-relaxed">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Optional 6-digit OTP Section when Email Provider is configured */}
      {emailProviderConfigured && (
        <form onSubmit={handleVerifyOtp} className="space-y-3 pt-3 border-t border-slate-200">
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="otp-code-input" className="font-medium text-slate-700">
                Or enter 6-digit email OTP code
              </label>
              {expiresAt && (
                <span
                  className={`inline-flex items-center gap-1 font-mono tabular-nums ${
                    expiryLeft > 0 ? 'text-slate-600' : 'text-rose-600 font-semibold'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  {expiryLeft > 0 ? `Expires in ${formatSecondsMMSS(expiryLeft)}` : 'Expired'}
                </span>
              )}
            </div>
            <input
              id="otp-code-input"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              className="w-full min-h-[48px] rounded-xl border border-slate-300 px-4 text-center text-xl font-mono font-bold tracking-[0.4em] text-slate-950 focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
            {attemptsRemaining !== null && attemptsRemaining < 5 && (
              <p className="mt-1 text-[11px] text-slate-500">
                Remaining attempts: {attemptsRemaining} of 5
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="submit"
              disabled={isVerifyingOtp || code.length !== 6}
              className="flex-1 min-h-[42px] rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {isVerifyingOtp ? 'Verifying code...' : 'Verify 6-Digit Code'}
            </button>
            <button
              type="button"
              onClick={handleResendOtp}
              disabled={cooldownLeft > 0 || isResendingOtp}
              className="min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isResendingOtp ? 'animate-spin' : ''}`} />
              <span>
                {isResendingOtp
                  ? 'Sending...'
                  : cooldownLeft > 0
                  ? `OTP ${cooldownLeft}s`
                  : 'Send OTP'}
              </span>
            </button>
          </div>
        </form>
      )}

      <div className="flex justify-center pt-2 border-t border-slate-100">
        <button
          type="button"
          onClick={onSignOut}
          className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{signOutLabel}</span>
        </button>
      </div>
    </div>
  );
};
