import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { auth } from '../firebase';
import { authService } from '../services/authService';
import { User } from '../types/marketplace';

interface SecuritySettingsPanelProps {
  currentUser: User;
  onRefreshSession: () => Promise<void> | void;
  onSecureLogout: () => Promise<void> | void;
  onNotify: (msg: string) => void;
}

export const SecuritySettingsPanel: React.FC<SecuritySettingsPanelProps> = ({
  currentUser,
  onRefreshSession,
  onSecureLogout,
  onNotify,
}) => {

  // Email verification controls
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [emailFeedback, setEmailFeedback] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  // Change password controls
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [loggingOut, setLoggingOut] = useState(false);

  const isFirebaseVerified = Boolean(
    currentUser.firebaseEmailVerified || auth.currentUser?.emailVerified
  );
  const usesPasswordProvider = Boolean(
    auth.currentUser?.providerData.some((p) => p?.providerId === 'password')
  );

  useEffect(() => {
    if (emailCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setEmailCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [emailCooldown]);

  const handleResendFirebaseEmail = async () => {
    if (emailCooldown > 0 || emailBusy) return;
    setEmailError(null);
    setEmailFeedback(null);
    setEmailBusy(true);
    try {
      const res = await authService.sendFirebaseVerificationEmail();
      if (!res.ok) {
        setEmailError(res.error ?? 'Unable to send Firebase verification email.');
        return;
      }
      if (res.alreadyVerified) {
        await onRefreshSession();
        setEmailFeedback('Your Firebase email is already verified!');
        return;
      }
      setEmailCooldown(60);
      setEmailFeedback(`Verification email sent to ${currentUser.email}.`);
    } finally {
      setEmailBusy(false);
    }
  };

  const handleRefreshEmailStatus = async () => {
    setEmailError(null);
    setEmailFeedback(null);
    setEmailBusy(true);
    try {
      const res = await authService.checkFirebaseEmailVerification();
      await onRefreshSession();
      if (res.user?.firebaseEmailVerified || auth.currentUser?.emailVerified) {
        setEmailFeedback('Email verification confirmed with Firebase Authentication.');
      } else {
        setEmailFeedback(
          'Firebase still reports this email as unverified. Click the link in your inbox, then recheck.'
        );
      }
    } finally {
      setEmailBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordFeedback(null);

    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    setPasswordBusy(true);
    try {
      const res = await authService.changePassword(currentPassword, newPassword);
      if (!res.ok) {
        setPasswordError(res.error ?? 'Unable to update password.');
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordFeedback('Your password has been updated securely.');
      onNotify('Password updated.');
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleSecureLogoutClick = async () => {
    setLoggingOut(true);
    try {
      await onSecureLogout();
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-950">Settings &rarr; Security</h1>
        <p className="text-xs text-slate-500 mt-1">
          Manage email verification, password security, and active session protection.
        </p>
      </div>

      {/* 1. Email Verification Status */}
      <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-rose-600 shrink-0">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-950">Email Verification Status</h2>
              <p className="text-xs text-slate-600 mt-0.5 break-all">{currentUser.email}</p>
            </div>
          </div>
          {isFirebaseVerified && currentUser.emailVerified ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Verified
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
              <ShieldAlert className="w-3.5 h-3.5" />
              {currentUser.emailVerified ? 'Firebase Link Pending' : 'Verification Required'}
            </span>
          )}
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          {isFirebaseVerified
            ? 'Your email address is verified in both Firebase Authentication and RentAnything.'
            : 'Click the verification link sent to your email to unlock full Firebase email-verified status.'}
        </p>

        {!isFirebaseVerified && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={emailBusy || emailCooldown > 0}
              onClick={handleResendFirebaseEmail}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:bg-slate-300 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${emailBusy ? 'animate-spin' : ''}`} />
              <span>
                {emailCooldown > 0
                  ? `Resend in ${emailCooldown}s`
                  : 'Resend Verification Email'}
              </span>
            </button>
            <button
              type="button"
              disabled={emailBusy}
              onClick={handleRefreshEmailStatus}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Refresh Verification Status</span>
            </button>
          </div>
        )}

        {emailFeedback && !emailError && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{emailFeedback}</span>
          </div>
        )}
        {emailError && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{emailError}</span>
          </div>
        )}
      </section>

      {/* 2. Change Password */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-950">Change Password</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Update your Firebase account password (re-authentication required).
            </p>
          </div>
        </div>

        {!usesPasswordProvider ? (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 leading-relaxed">
            Your account currently signs in via Google authentication. Password changes are managed through your Google Account, or you can use <strong>Forgot Password</strong> from the sign-in screen to set an email password.
          </div>
        ) : (
          <form onSubmit={handleChangePassword} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Current password
              </label>
              <div className="relative">
                <input
                  type={showPasswords ? 'text' : 'password'}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter your current password"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 pl-3.5 pr-11 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPasswords((p) => !p)}
                  aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  New password (min 8 chars)
                </label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Confirm new password
                </label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3.5 text-sm"
                />
              </div>
            </div>

            {passwordFeedback && !passwordError && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>{passwordFeedback}</span>
              </div>
            )}
            {passwordError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{passwordError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={passwordBusy}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:bg-slate-300 cursor-pointer"
            >
              {passwordBusy ? 'Updating password...' : 'Change Password'}
            </button>
          </form>
        )}
      </section>

      {/* 3. Session Security & Secure Logout */}
      <section className="rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-950">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Session Security &amp; Logout</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed max-w-xl">
            Your login stays active across app restarts and other signed-in devices. Logging out clears your authentication session on this device only.
          </p>
        </div>

        <button
          type="button"
          disabled={loggingOut}
          onClick={handleSecureLogoutClick}
          className="min-h-[44px] px-4 py-2 rounded-xl border border-rose-300 bg-white text-rose-700 text-xs font-semibold hover:bg-rose-50 inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>{loggingOut ? 'Signing out...' : 'Log Out'}</span>
        </button>
      </section>
    </div>
  );
};
