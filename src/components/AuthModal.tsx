import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Trash2,
  X,
} from 'lucide-react';
import { getRememberMePreference } from '../firebase';
import { AuthFlowResult } from '../services/authService';
import { NEPAL_LOCATIONS } from '../services/config';
import { validateProfileImageFile } from '../services/profileImageService';
import { User, UserRole } from '../types/marketplace';
import { BrandLogo } from './BrandLogo';
import { OtpVerificationPanel } from './OtpVerificationPanel';
import { UserAvatar } from './UserAvatar';

interface AuthModalProps {
  onClose: () => void;
  onLoginPassword: (
    email: string,
    password: string,
    rememberMe?: boolean
  ) => Promise<AuthFlowResult>;
  onGoogleSignIn: (rememberMe?: boolean) => Promise<AuthFlowResult>;
  onRegister: (payload: {
    name: string;
    email: string;
    password: string;
    phone: string;
    city: string;
    role: Extract<UserRole, 'customer' | 'owner'>;
    profilePictureFile?: File | null;
    rememberMe?: boolean;
  }) => Promise<AuthFlowResult>;
  onRequestPasswordReset: (email: string) => Promise<{ ok: boolean; error?: string }>;
  onVerifyResetCode: (
    oobCode: string
  ) => Promise<{ valid: boolean; email?: string; error?: string }>;
  onConfirmPasswordReset: (
    oobCode: string,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onOtpVerified: (user: User) => Promise<void> | void;
  onSignOut: () => Promise<void> | void;
  initialResetCode?: string | null;
  onClearResetCode?: () => void;
}

type AuthModalMode =
  | 'login'
  | 'register'
  | 'verify-otp'
  | 'forgot-password'
  | 'reset-password';

export const AuthModal: React.FC<AuthModalProps> = ({
  onClose,
  onLoginPassword,
  onGoogleSignIn,
  onRegister,
  onRequestPasswordReset,
  onVerifyResetCode,
  onConfirmPasswordReset,
  onOtpVerified,
  onSignOut,
  initialResetCode = null,
  onClearResetCode,
}) => {
  const [mode, setMode] = useState<AuthModalMode>(
    initialResetCode ? 'reset-password' : 'login'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+977 98');
  const [city, setCity] = useState('Birgunj');
  const [role, setRole] = useState<'customer' | 'owner'>('customer');
  const [profilePictureFile, setProfilePictureFile] = useState<File | null>(null);
  const [profilePreviewUrl, setProfilePreviewUrl] = useState<string | null>(null);
  const profileFileInputRef = useRef<HTMLInputElement | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => getRememberMePreference());
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Forgot & Reset Password state
  const [resetEmailSentTo, setResetEmailSentTo] = useState<string | null>(null);
  const [resetCodeChecking, setResetCodeChecking] = useState(false);
  const [resetTargetEmail, setResetTargetEmail] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  // OTP state when transitioning to verification screen
  const [otpEmail, setOtpEmail] = useState('');
  const [otpExpiresAt, setOtpExpiresAt] = useState<number | null>(null);
  const [otpCooldown, setOtpCooldown] = useState<number>(0);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [emailProviderConfigured, setEmailProviderConfigured] = useState<boolean>(false);

  useEffect(() => {
    return () => {
      if (profilePreviewUrl) {
        URL.revokeObjectURL(profilePreviewUrl);
      }
    };
  }, [profilePreviewUrl]);

  const handleProfilePictureSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validationErr = validateProfileImageFile(file);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setError(null);
    if (profilePreviewUrl) {
      URL.revokeObjectURL(profilePreviewUrl);
    }
    setProfilePictureFile(file);
    setProfilePreviewUrl(URL.createObjectURL(file));
  };

  const handleRemoveProfilePicture = () => {
    if (profilePreviewUrl) {
      URL.revokeObjectURL(profilePreviewUrl);
    }
    setProfilePictureFile(null);
    setProfilePreviewUrl(null);
    if (profileFileInputRef.current) {
      profileFileInputRef.current.value = '';
    }
  };

  useEffect(() => {
    if (!initialResetCode) return;
    let active = true;
    setMode('reset-password');
    setError(null);
    setSuccessMessage(null);
    setResetCodeChecking(true);

    onVerifyResetCode(initialResetCode)
      .then((res) => {
        if (!active) return;
        if (!res.valid) {
          setResetTargetEmail(null);
          setError(
            res.error ?? 'This password reset link is invalid or has expired.'
          );
        } else {
          setResetTargetEmail(res.email ?? null);
          if (res.email) setEmail(res.email);
        }
      })
      .finally(() => {
        if (active) setResetCodeChecking(false);
      });

    return () => {
      active = false;
    };
  }, [initialResetCode, onVerifyResetCode]);

  const transitionToOtpOrClose = (res: AuthFlowResult, targetEmail: string) => {
    if (res.requiresOtpVerification) {
      setOtpEmail(res.user?.email || targetEmail.trim().toLowerCase());
      setOtpExpiresAt(res.expiresAt ?? null);
      setOtpCooldown(res.cooldownSeconds ?? 0);
      setOtpError(res.error ?? null);
      setEmailProviderConfigured(Boolean(res.emailProviderConfigured));
      setMode('verify-otp');
      return;
    }
    if (res.error) {
      setError(res.error);
      return;
    }
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setIsSubmitting(true);

    try {
      if (mode === 'login') {
        const res = await onLoginPassword(email, password, rememberMe);
        transitionToOtpOrClose(res, email);
      } else if (mode === 'register') {
        if (!name.trim() || !email.trim() || !password) {
          setError('Name, email address, and password are required.');
          return;
        }
        if (password.length < 8) {
          setError('Password must be at least 8 characters long.');
          return;
        }
        const res = await onRegister({
          name,
          email,
          password,
          phone,
          city,
          role,
          profilePictureFile,
          rememberMe,
        });
        transitionToOtpOrClose(res, email);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    const trimmed = email.trim().toLowerCase();
    if (!trimmed) {
      setError('Please enter your registered email address.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await onRequestPasswordReset(trimmed);
      if (!res.ok) {
        setError(res.error ?? 'Unable to send password reset email.');
        return;
      }
      setResetEmailSentTo(trimmed);
      setSuccessMessage(
        `Password reset email sent to ${trimmed}. Open the link in your inbox (or spam folder) to set a new password, then sign in here.`
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (!initialResetCode) {
      setError('Password reset code is missing. Request a new reset email.');
      return;
    }
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Passwords do not match. Please re-enter carefully.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await onConfirmPasswordReset(initialResetCode, newPassword);
      if (!res.ok) {
        setError(res.error ?? 'Could not reset password. Please request a new link.');
        return;
      }
      onClearResetCode?.();
      setPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setMode('login');
      setSuccessMessage(
        'Your password has been updated. You can now sign in with your new password.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleClick = async () => {
    setError(null);
    setSuccessMessage(null);
    setIsSubmitting(true);
    try {
      const res = await onGoogleSignIn(rememberMe);
      transitionToOtpOrClose(res, res.user?.email || '');
    } finally {
      setIsSubmitting(false);
    }
  };

  const modalTitle =
    mode === 'login'
      ? 'Sign in to RentAnything'
      : mode === 'register'
      ? 'Create your account'
      : mode === 'forgot-password'
      ? 'Reset your password'
      : mode === 'reset-password'
      ? 'Create a new password'
      : 'Verify Your Email';

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-6 space-y-5 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo size="md" />
            <div className="min-w-0">
              <h2 className="text-xl font-bold text-slate-950 truncate">{modalTitle}</h2>
              <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
                <Lock className="w-3 h-3 text-rose-600 shrink-0" />
                <span className="truncate">Secured by Firebase Auth &amp; email verification</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onClearResetCode?.();
              onClose();
            }}
            aria-label="Close modal"
            className="min-h-[40px] min-w-[40px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {mode === 'verify-otp' ? (
          <OtpVerificationPanel
            email={otpEmail}
            initialExpiresAt={otpExpiresAt}
            initialCooldownSeconds={otpCooldown}
            initialError={otpError}
            emailProviderConfigured={emailProviderConfigured}
            onVerified={async (verifiedUser) => {
              await onOtpVerified(verifiedUser);
              onClose();
            }}
            onSignOut={async () => {
              await onSignOut();
              setMode('login');
              setError(null);
            }}
          />
        ) : mode === 'forgot-password' ? (
          <div className="space-y-4">
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5" />
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Enter the registered email address for your Renter or Equipment Owner account. Firebase will send you a secure link to create a new password.
              </p>
            </div>

            <form onSubmit={handleForgotPasswordSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="forgot-password-email"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Registered email address
                </label>
                <input
                  id="forgot-password-email"
                  type="email"
                  required
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
                />
              </div>

              {successMessage && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 flex items-start gap-2 leading-relaxed">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  <span>{successMessage}</span>
                </div>
              )}

              {error && (
                <p className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-xl p-2.5 leading-relaxed">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[46px] rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:bg-slate-300 cursor-pointer"
              >
                {isSubmitting
                  ? 'Sending reset email...'
                  : resetEmailSentTo
                  ? 'Resend Password Reset Link'
                  : 'Send Password Reset Link'}
              </button>
            </form>

            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setSuccessMessage(null);
                setResetEmailSentTo(null);
              }}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Sign In</span>
            </button>
          </div>
        ) : mode === 'reset-password' ? (
          <div className="space-y-4">
            {resetCodeChecking ? (
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-5 text-center text-xs text-slate-600">
                Verifying your Firebase password reset link...
              </div>
            ) : !resetTargetEmail ? (
              <div className="space-y-4">
                <p className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-xl p-3 leading-relaxed">
                  {error ?? 'This password reset link is invalid or has expired.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClearResetCode?.();
                    setError(null);
                    setMode('forgot-password');
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 cursor-pointer"
                >
                  Request a new reset email
                </button>
              </div>
            ) : (
              <form onSubmit={handleConfirmResetSubmit} className="space-y-4">
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 text-xs">
                    <div className="text-slate-500">Resetting password for</div>
                    <div className="font-semibold text-slate-900 truncate">
                      {resetTargetEmail}
                    </div>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="new-password-input"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    New password (minimum 8 characters)
                  </label>
                  <div className="relative">
                    <input
                      id="new-password-input"
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Create a strong new password"
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 pl-3.5 pr-11 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showNewPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="confirm-new-password-input"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Confirm new password
                  </label>
                  <input
                    id="confirm-new-password-input"
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="Re-enter your new password"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
                  />
                </div>

                {error && (
                  <p className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-xl p-2.5 leading-relaxed">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full min-h-[46px] rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:bg-slate-300 cursor-pointer"
                >
                  {isSubmitting ? 'Updating password...' : 'Update Password'}
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={() => {
                onClearResetCode?.();
                setError(null);
                setMode('login');
              }}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Sign In</span>
            </button>
          </div>
        ) : (
          <>
            {/* Mode Toggle */}
            <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setSuccessMessage(null);
                }}
                className={`min-h-[38px] text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                  setSuccessMessage(null);
                }}
                className={`min-h-[38px] text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Register
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <>
                  {/* Optional Profile Picture Upload with Preview, Change & Remove */}
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 flex items-center gap-3.5">
                    <UserAvatar
                      src={profilePreviewUrl}
                      name={name || 'New user'}
                      size="lg"
                      className="w-16 h-16 border-2 border-white shadow-sm"
                    />
                    <div className="flex-1 min-w-0 space-y-2">
                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          Profile picture <span className="font-normal text-slate-500">(optional)</span>
                        </p>
                        <p className="text-[11px] text-slate-500">
                          JPG, JPEG, or PNG · Max 5 MB
                        </p>
                      </div>
                      <input
                        ref={profileFileInputRef}
                        id="signup-profile-picture-input"
                        type="file"
                        accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                        onChange={handleProfilePictureSelect}
                        className="sr-only"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        {!profilePreviewUrl ? (
                          <button
                            type="button"
                            onClick={() => profileFileInputRef.current?.click()}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Camera className="w-3.5 h-3.5 text-rose-600" />
                            <span>Upload Profile Picture</span>
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => profileFileInputRef.current?.click()}
                              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Camera className="w-3.5 h-3.5 text-rose-600" />
                              <span>Change</span>
                            </button>
                            <button
                              type="button"
                              onClick={handleRemoveProfilePicture}
                              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Full name
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g., Sita Tamang"
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Phone
                      </label>
                      <input
                        type="text"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        City
                      </label>
                      <select
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm bg-white"
                      >
                        {NEPAL_LOCATIONS.filter(
                          (l) => !['All Nepal', 'Birgunj, Parsa'].includes(l)
                        ).map((loc) => (
                          <option key={loc} value={loc}>
                            {loc}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Account type
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setRole('customer')}
                        className={`min-h-[42px] rounded-xl border text-xs font-semibold cursor-pointer ${
                          role === 'customer'
                            ? 'border-rose-600 bg-rose-50 text-rose-700'
                            : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        Renter / Customer
                      </button>
                      <button
                        type="button"
                        onClick={() => setRole('owner')}
                        className={`min-h-[42px] rounded-xl border text-xs font-semibold cursor-pointer ${
                          role === 'owner'
                            ? 'border-rose-600 bg-rose-50 text-rose-700'
                            : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        Equipment Owner
                      </button>
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Email address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Password {mode === 'register' && '(minimum 8 characters)'}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={mode === 'register' ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'register' ? 'Create a strong password' : 'Enter your password'
                    }
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 pl-3.5 pr-11 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {mode === 'login' && (
                  <div className="flex items-center justify-between gap-3 mt-2">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
                      />
                      <span>Keep me signed in</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setSuccessMessage(null);
                        setResetEmailSentTo(null);
                        setMode('forgot-password');
                      }}
                      className="text-xs font-semibold text-rose-600 hover:text-rose-700 hover:underline cursor-pointer"
                    >
                      Forgot Password?
                    </button>
                  </div>
                )}
              </div>

              {mode === 'register' && (
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  We will send a Firebase email verification link to your email address. Protected features remain locked until you verify your email.
                </p>
              )}

              {successMessage && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 text-xs text-emerald-800 flex items-start gap-2 leading-relaxed">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  <span>{successMessage}</span>
                </div>
              )}

              {error && (
                <p className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-xl p-2.5 leading-relaxed">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[46px] rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:bg-slate-300 cursor-pointer"
              >
                {isSubmitting
                  ? mode === 'login'
                    ? 'Signing in...'
                    : 'Creating account...'
                  : mode === 'login'
                  ? 'Sign In'
                  : 'Register & Verify Email'}
              </button>
            </form>

            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-white px-2 text-slate-400">or</span>
              </div>
            </div>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleGoogleClick}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
};
