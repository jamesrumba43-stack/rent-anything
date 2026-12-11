import {
  EmailAuthProvider,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  reauthenticateWithCredential,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updatePassword,
  updateProfile,
  verifyPasswordResetCode,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  applyAuthPersistence,
  auth,
  db,
  getRememberMePreference,
  googleProvider,
  setRememberMePreference,
} from '../firebase';
import { User, UserRole } from '../types/marketplace';
import {
  getAuthHeaders,
  getFirebaseErrorCode,
  isNetworkFirebaseError,
  isTerminalFirebaseAuthError,
  notifySessionExpired,
  parseJsonResponse,
} from './apiClient';
import { uploadUserProfilePicture, validateProfileImageFile } from './profileImageService';
import {
  clearCachedUserProfile,
  loadCachedUserProfile,
  loadSnapshot,
  saveCachedUserProfile,
  saveSnapshot,
} from './storageEngine';

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  phone: string;
  city: string;
  role: Extract<UserRole, 'customer' | 'owner'>;
  profilePictureFile?: File | null;
  rememberMe?: boolean;
}

export interface OtpStatusInfo {
  hasPendingChallenge: boolean;
  expiresAt: number | null;
  cooldownRemainingSeconds: number;
  attemptsRemaining: number;
}

export interface AuthFlowResult {
  user: User | null;
  requiresOtpVerification?: boolean;
  expiresAt?: number | null;
  cooldownSeconds?: number;
  attemptsRemaining?: number;
  emailProviderConfigured?: boolean;
  firebaseVerificationSent?: boolean;
  offlineRestored?: boolean;
  error?: string;
}

let activeRegistrationPromise: Promise<AuthFlowResult> | null = null;

function mapFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: string }).code)
      : '';

  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in with your password instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters (8+ recommended).';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/requires-recent-login':
      return 'For security, please sign out and sign in again with your current password before changing your password.';
    case 'auth/user-token-expired':
    case 'auth/invalid-user-token':
      return 'Your session has expired. Please sign in again to continue.';
    case 'auth/too-many-requests':
      return 'Too many attempts or email requests. Please wait a few minutes before retrying.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication -> Sign-in method -> Email/Password). Enable it or use Continue with Google.';
    case 'auth/expired-action-code':
      return 'This password reset link has expired. Please request a new password reset email.';
    case 'auth/invalid-action-code':
      return 'This password reset link is invalid or has already been used. Please request a new link.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact RentAnything support.';
    case 'auth/missing-email':
      return 'Please enter your registered email address.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed.';
  }
}

async function syncFirestoreUserDocs(user: User, emailOtpVerified: boolean): Promise<void> {
  if (!auth.currentUser) return;
  const uid = auth.currentUser.uid;
  try {
    await setDoc(
      doc(db, 'users', uid),
      {
        uid,
        name: user.name,
        city: user.city || 'Birgunj',
        country: user.country || 'Nepal',
        role: user.role === 'admin' ? 'admin' : user.role === 'staff' ? 'owner' : user.role,
        verifiedOwner: Boolean(user.verifiedOwner),
        ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
        joinedAt: user.joinedAt,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await setDoc(
      doc(db, 'users', uid, 'private', 'account'),
      {
        uid,
        email: user.email,
        phone: user.phone || '',
        emailOtpVerified,
        suspended: Boolean(user.suspended),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    // Non-blocking for OTP flow if rules reject pending update before verification
    if (process.env.NODE_ENV === 'development') {
      console.warn('Firestore profile mirror skipped:', err);
    }
  }
}

export const authService = {
  getCurrentUser(): User | null {
    const snap = loadSnapshot();
    if (!snap.currentUserId) return null;
    return snap.users.find((u) => u.id === snap.currentUserId) ?? null;
  },

  async checkEmailAvailable(
    email: string
  ): Promise<{ available: boolean; emailProviderConfigured?: boolean; error?: string }> {
    try {
      const res = await fetch('/api/auth/check-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const parsed = await parseJsonResponse<{
        available?: boolean;
        emailProviderConfigured?: boolean;
        error?: string;
      }>(res, '/api/auth/check-email');

      if (!parsed.isJson || !parsed.data) {
        return {
          available: false,
          error: parsed.errorMessage ?? 'Unable to verify email availability.',
        };
      }

      return {
        available: Boolean(res.ok && parsed.data.available),
        emailProviderConfigured: parsed.data.emailProviderConfigured,
        error: parsed.data.error,
      };
    } catch {
      return {
        available: false,
        error: 'Unable to reach verification server. Please try again.',
      };
    }
  },

  async registerWithEmailOtp(payload: RegisterPayload): Promise<AuthFlowResult> {
    const run = async (): Promise<AuthFlowResult> => {
      const cleanEmail = payload.email.trim().toLowerCase();
      const cleanName = payload.name.trim();

      if (!cleanName || cleanName.length < 2) {
        return { user: null, error: 'Please enter your full name (at least 2 characters).' };
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return { user: null, error: 'Please enter a valid email address.' };
      }
      if (!payload.password || payload.password.length < 8) {
        return { user: null, error: 'Password must be at least 8 characters long.' };
      }
      if (payload.profilePictureFile) {
        const imgErr = validateProfileImageFile(payload.profilePictureFile);
        if (imgErr) {
          return { user: null, error: imgErr };
        }
      }

      // 1. Prevent duplicate registrations on server before creating Firebase Auth account
      const check = await this.checkEmailAvailable(cleanEmail);
      if (!check.available) {
        return {
          user: null,
          emailProviderConfigured: check.emailProviderConfigured,
          error: check.error ?? 'An account with this email already exists.',
        };
      }

      // 2. Apply explicit persistence (default: persistent local) & create user in Firebase Auth
      try {
        const shouldPersist = payload.rememberMe ?? getRememberMePreference();
        setRememberMePreference(shouldPersist);
        await applyAuthPersistence(shouldPersist);

        const credential = await createUserWithEmailAndPassword(
          auth,
          cleanEmail,
          payload.password
        );

        let uploadedAvatarUrl: string | undefined;
        let uploadedFirebasePhotoUrl: string | undefined;
        if (payload.profilePictureFile) {
          try {
            const uploaded = await uploadUserProfilePicture(
              credential.user.uid,
              payload.profilePictureFile
            );
            uploadedAvatarUrl = uploaded.url;
            uploadedFirebasePhotoUrl = uploaded.firebasePhotoUrl;
          } catch (uploadErr) {
            await credential.user.delete().catch(() => {});
            return {
              user: null,
              error:
                uploadErr instanceof Error
                  ? uploadErr.message
                  : 'Unable to upload profile picture. Please try a JPG or PNG image.',
            };
          }
        }

        await updateProfile(credential.user, {
          displayName: cleanName,
          ...(uploadedFirebasePhotoUrl ? { photoURL: uploadedFirebasePhotoUrl } : {}),
        });

        // 2b. Send official Firebase email verification link immediately after registration
        let firebaseVerificationSent = false;
        let firebaseVerifyErr: string | undefined;
        try {
          await sendEmailVerification(credential.user);
          firebaseVerificationSent = true;
        } catch (verifyErr) {
          firebaseVerifyErr = mapFirebaseAuthError(verifyErr);
        }

        // 3. Register unverified profile on server (and send optional 6-digit OTP email if configured)
        const headers = await getAuthHeaders(true, true);
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            name: cleanName,
            phone: payload.phone.trim(),
            city: payload.city,
            role: payload.role,
            ...(uploadedAvatarUrl ? { avatarUrl: uploadedAvatarUrl } : {}),
          }),
        });

        const parsed = await parseJsonResponse<{
          user?: User;
          requiresOtpVerification?: boolean;
          expiresAt?: number;
          cooldownSeconds?: number;
          attemptsRemaining?: number;
          emailProviderConfigured?: boolean;
          firebaseVerificationRequired?: boolean;
          error?: string;
        }>(res, '/api/auth/register');

        if (!parsed.isJson || !parsed.data) {
          return {
            user: null,
            error:
              parsed.errorMessage ??
              'Registration API returned an invalid response. Please try again.',
          };
        }

        const data = parsed.data;
        if (data.user) {
          await syncFirestoreUserDocs(data.user, false);
        }

        if (!res.ok) {
          return {
            user: data.user ?? null,
            requiresOtpVerification: Boolean(data.requiresOtpVerification ?? data.user),
            emailProviderConfigured: data.emailProviderConfigured,
            firebaseVerificationSent,
            error: data.error ?? firebaseVerifyErr ?? 'Registration could not complete verification setup.',
          };
        }

        return {
          user: data.user ?? null,
          requiresOtpVerification: true,
          expiresAt: data.expiresAt ?? null,
          cooldownSeconds: data.cooldownSeconds ?? (firebaseVerificationSent ? 60 : 0),
          attemptsRemaining: data.attemptsRemaining ?? 5,
          emailProviderConfigured: Boolean(data.emailProviderConfigured),
          firebaseVerificationSent,
          error: !firebaseVerificationSent && !data.emailProviderConfigured ? firebaseVerifyErr : undefined,
        };
      } catch (err) {
        return { user: null, error: mapFirebaseAuthError(err) };
      }
    };

    const promise = run();
    activeRegistrationPromise = promise;
    try {
      return await promise;
    } finally {
      if (activeRegistrationPromise === promise) {
        activeRegistrationPromise = null;
      }
    }
  },

  async signInWithPassword(
    email: string,
    password: string,
    rememberMe = true
  ): Promise<AuthFlowResult> {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      return { user: null, error: 'Email and password are required.' };
    }

    try {
      setRememberMePreference(rememberMe);
      await applyAuthPersistence(rememberMe);
      await signInWithEmailAndPassword(auth, cleanEmail, password);
      if (auth.currentUser) {
        await reload(auth.currentUser).catch(() => {});
      }
      return await this.syncAuthenticatedSession({ forceRefreshToken: true });
    } catch (err) {
      return { user: null, error: mapFirebaseAuthError(err) };
    }
  },

  async signInWithGoogle(rememberMe = true): Promise<AuthFlowResult> {
    try {
      setRememberMePreference(rememberMe);
      await applyAuthPersistence(rememberMe);
      await signInWithPopup(auth, googleProvider);
      return await this.syncAuthenticatedSession({ forceRefreshToken: true });
    } catch (err) {
      return { user: null, error: mapFirebaseAuthError(err) };
    }
  },

  async sendFirebaseVerificationEmail(): Promise<{
    ok: boolean;
    alreadyVerified?: boolean;
    error?: string;
  }> {
    if (!auth.currentUser) {
      return { ok: false, error: 'Please sign in first to send a verification email.' };
    }
    try {
      await reload(auth.currentUser);
      if (auth.currentUser.emailVerified) {
        await this.syncAuthenticatedSession({ forceRefreshToken: true });
        return { ok: true, alreadyVerified: true };
      }
      await sendEmailVerification(auth.currentUser);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: mapFirebaseAuthError(err) };
    }
  },

  async checkFirebaseEmailVerification(): Promise<AuthFlowResult> {
    if (!auth.currentUser) {
      return { user: null, error: 'Please sign in first to check verification status.' };
    }
    try {
      await reload(auth.currentUser);
      await auth.currentUser.getIdToken(true);
      return await this.syncAuthenticatedSession({ forceRefreshToken: true });
    } catch (err) {
      return { user: null, error: mapFirebaseAuthError(err) };
    }
  },

  async changePassword(
    currentPassword: string,
    newPassword: string
  ): Promise<{ ok: boolean; error?: string }> {
    const current = auth.currentUser;
    if (!current || !current.email) {
      return { ok: false, error: 'Please sign in first before changing your password.' };
    }

    const usesPasswordProvider = current.providerData.some(
      (p) => p?.providerId === 'password'
    );
    if (!usesPasswordProvider) {
      return {
        ok: false,
        error:
          'This account uses Google sign-in without a local password. Use Forgot Password on the sign-in screen if you want to add an email password, or manage security in Google Account.',
      };
    }

    if (!currentPassword) {
      return { ok: false, error: 'Please enter your current password.' };
    }
    if (!newPassword || newPassword.length < 8) {
      return { ok: false, error: 'New password must be at least 8 characters long.' };
    }
    if (newPassword === currentPassword) {
      return {
        ok: false,
        error: 'New password must be different from your current password.',
      };
    }

    try {
      const credential = EmailAuthProvider.credential(current.email, currentPassword);
      await reauthenticateWithCredential(current, credential);
      await updatePassword(current, newPassword);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: mapFirebaseAuthError(err) };
    }
  },

  async requestPasswordReset(email: string): Promise<{ ok: boolean; error?: string }> {
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { ok: false, error: 'Please enter a valid registered email address.' };
    }

    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: mapFirebaseAuthError(err) };
    }
  },

  async verifyResetPasswordLink(
    oobCode: string
  ): Promise<{ valid: boolean; email?: string; error?: string }> {
    const trimmed = oobCode.trim();
    if (!trimmed) {
      return { valid: false, error: 'Missing password reset code.' };
    }

    try {
      const email = await verifyPasswordResetCode(auth, trimmed);
      return { valid: true, email };
    } catch (err) {
      return { valid: false, error: mapFirebaseAuthError(err) };
    }
  },

  async completePasswordReset(
    oobCode: string,
    newPassword: string
  ): Promise<{ ok: boolean; error?: string }> {
    const trimmed = oobCode.trim();
    if (!trimmed) {
      return { ok: false, error: 'Missing password reset code.' };
    }
    if (!newPassword || newPassword.length < 8) {
      return { ok: false, error: 'New password must be at least 8 characters long.' };
    }

    try {
      await confirmPasswordReset(auth, trimmed, newPassword);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: mapFirebaseAuthError(err) };
    }
  },

  async restoreOfflineUserProfile(): Promise<User | null> {
    const fbUser = auth.currentUser;
    if (!fbUser) return null;

    const snap = loadSnapshot();
    const fromSnap = snap.users.find(
      (u) =>
        u.firebaseUid === fbUser.uid ||
        u.id === fbUser.uid ||
        (fbUser.email && u.email.toLowerCase() === fbUser.email.toLowerCase())
    );
    const fromCache = loadCachedUserProfile({
      uid: fbUser.uid,
      email: fbUser.email,
    });
    let restored: User | null = fromCache ?? fromSnap ?? null;

    if (!restored) {
      try {
        const publicSnap = await getDoc(doc(db, 'users', fbUser.uid));
        if (publicSnap.exists()) {
          const d = publicSnap.data();
          restored = {
            id: fbUser.uid,
            firebaseUid: fbUser.uid,
            name:
              (typeof d.name === 'string' && d.name.trim()) ||
              fbUser.displayName ||
              fbUser.email?.split('@')[0] ||
              'RentAnything Member',
            email: fbUser.email || '',
            phone: '',
            province: 'Madhesh Province',
            district: 'Parsa',
            city: (typeof d.city === 'string' && d.city.trim()) || 'Birgunj',
            country: (typeof d.country === 'string' && d.country.trim()) || 'Nepal',
            role: d.role === 'admin' ? 'admin' : d.role === 'owner' ? 'owner' : 'customer',
            verifiedOwner: Boolean(d.verifiedOwner),
            emailVerified: Boolean(fbUser.emailVerified),
            firebaseEmailVerified: Boolean(fbUser.emailVerified),
            avatarUrl:
              (typeof d.avatarUrl === 'string' && d.avatarUrl.trim()) ||
              fbUser.photoURL ||
              undefined,
            bio: typeof d.bio === 'string' ? d.bio : undefined,
            joinedAt:
              (typeof d.joinedAt === 'string' && d.joinedAt) ||
              new Date().toISOString().slice(0, 10),
            responseRate: 100,
            ownerRating: 0,
            ownerReviewCount: 0,
          };
        }
      } catch {
        // Offline Firestore read may fail if doc wasn't cached yet
      }
    }

    if (!restored && fbUser.emailVerified && fbUser.email) {
      restored = {
        id: fbUser.uid,
        firebaseUid: fbUser.uid,
        name: fbUser.displayName || fbUser.email.split('@')[0] || 'RentAnything Member',
        email: fbUser.email,
        phone: '',
        province: 'Madhesh Province',
        district: 'Parsa',
        city: 'Birgunj',
        country: 'Nepal',
        role: 'customer',
        verifiedOwner: false,
        emailVerified: true,
        firebaseEmailVerified: true,
        avatarUrl: fbUser.photoURL || undefined,
        joinedAt: new Date().toISOString().slice(0, 10),
        responseRate: 100,
        ownerRating: 0,
        ownerReviewCount: 0,
      };
    }

    if (restored) {
      if (fbUser.emailVerified && !restored.emailVerified) {
        restored = {
          ...restored,
          emailVerified: true,
          firebaseEmailVerified: true,
        };
      }
      if (restored.emailVerified) {
        const idx = snap.users.findIndex((u) => u.id === restored!.id);
        if (idx === -1) snap.users.unshift(restored);
        else snap.users[idx] = restored;
        snap.currentUserId = restored.id;
        saveSnapshot(snap);
        saveCachedUserProfile(restored);
      }
    }

    return restored;
  },

  async syncAuthenticatedSession(options?: {
    forceRefreshToken?: boolean;
  }): Promise<AuthFlowResult> {
    if (activeRegistrationPromise) {
      try {
        return await activeRegistrationPromise;
      } catch {
        // Fall through to standard session sync
      }
    }

    if (!auth.currentUser) {
      return { user: null, error: 'Not signed in.' };
    }

    const handleOfflineFallback = async (): Promise<AuthFlowResult> => {
      const offlineUser = await this.restoreOfflineUserProfile();
      if (offlineUser) {
        return {
          user: offlineUser,
          requiresOtpVerification: offlineUser.emailVerified !== true,
          offlineRestored: true,
        };
      }
      return {
        user: null,
        offlineRestored: true,
        requiresOtpVerification: !auth.currentUser?.emailVerified,
        error: 'Connectivity unavailable. Your sign-in session is saved and will sync automatically when back online.',
      };
    };

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return await handleOfflineFallback();
    }

    try {
      const attemptSessionFetch = async (forceRefresh: boolean) => {
        const headers = await getAuthHeaders(true, forceRefresh);
        if (!headers['Authorization'] && auth.currentUser) {
          // Could not retrieve token right now (likely network outage)
          return { res: null as Response | null, parsed: null };
        }
        const res = await fetch('/api/auth/session', {
          method: 'POST',
          headers,
        });
        const parsed = await parseJsonResponse<{
          user?: User;
          requiresOtpVerification?: boolean;
          otpStatus?: OtpStatusInfo | null;
          emailProviderConfigured?: boolean;
          error?: string;
        }>(res, '/api/auth/session');
        return { res, parsed };
      };

      let { res, parsed } = await attemptSessionFetch(Boolean(options?.forceRefreshToken));

      // If 401 happened because a cached 1-hour ID token expired after sleep/restart,
      // silently force-refresh the Firebase ID token once and retry.
      if (res && res.status === 401 && !options?.forceRefreshToken && auth.currentUser) {
        try {
          await auth.currentUser.getIdToken(true);
          const retried = await attemptSessionFetch(true);
          res = retried.res;
          parsed = retried.parsed;
        } catch (refreshErr) {
          const code = getFirebaseErrorCode(refreshErr);
          if (isTerminalFirebaseAuthError(code)) {
            const msg = mapFirebaseAuthError(refreshErr);
            notifySessionExpired(msg);
            return { user: null, error: msg };
          }
          if (isNetworkFirebaseError(refreshErr)) {
            return await handleOfflineFallback();
          }
        }
      }

      if (!res || !parsed) {
        return await handleOfflineFallback();
      }

      if (!parsed.isJson || !parsed.data) {
        if (res.status >= 500) {
          return await handleOfflineFallback();
        }
        return {
          user: null,
          error: parsed.errorMessage ?? 'Unable to verify session.',
        };
      }

      const data = parsed.data;
      if (!res.ok || !data.user) {
        if (res.status === 401 && data.error && /suspended|disabled/i.test(data.error)) {
          notifySessionExpired(data.error);
        }
        return { user: null, error: data.error ?? 'Unable to verify session.' };
      }

      if (!data.requiresOtpVerification) {
        let hydratedUser = data.user;
        if (!hydratedUser.avatarUrl && auth.currentUser) {
          let fallbackAvatar = auth.currentUser.photoURL || undefined;
          if (!fallbackAvatar) {
            try {
              const publicSnap = await getDoc(doc(db, 'users', auth.currentUser.uid));
              const docAvatar = publicSnap.exists() ? publicSnap.data()?.avatarUrl : undefined;
              if (typeof docAvatar === 'string' && docAvatar.trim()) {
                fallbackAvatar = docAvatar.trim();
              }
            } catch {
              // ignore Firestore read error
            }
          }
          if (fallbackAvatar) {
            hydratedUser = { ...hydratedUser, avatarUrl: fallbackAvatar };
          }
        }
        const snap = loadSnapshot();
        const idx = snap.users.findIndex((u) => u.id === hydratedUser.id);
        if (idx === -1) snap.users.unshift(hydratedUser);
        else snap.users[idx] = hydratedUser;
        snap.currentUserId = hydratedUser.id;
        saveSnapshot(snap);
        saveCachedUserProfile(hydratedUser);
        return {
          user: hydratedUser,
          requiresOtpVerification: false,
          otpStatus: undefined,
          expiresAt: null,
          cooldownSeconds: 0,
          attemptsRemaining: 5,
          emailProviderConfigured: data.emailProviderConfigured,
        } as AuthFlowResult;
      }

      saveCachedUserProfile(data.user);
      return {
        user: data.user,
        requiresOtpVerification: Boolean(data.requiresOtpVerification),
        expiresAt: data.otpStatus?.expiresAt ?? null,
        cooldownSeconds: data.otpStatus?.cooldownRemainingSeconds ?? 0,
        attemptsRemaining: data.otpStatus?.attemptsRemaining ?? 5,
        emailProviderConfigured: data.emailProviderConfigured,
      };
    } catch {
      return await handleOfflineFallback();
    }
  },

  async sendOtp(): Promise<{
    sent?: boolean;
    alreadyVerified?: boolean;
    expiresAt?: number;
    cooldownSeconds?: number;
    attemptsRemaining?: number;
    retryAfterSeconds?: number;
    emailProviderConfigured?: boolean;
    error?: string;
  }> {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/auth/otp/send', {
        method: 'POST',
        headers,
      });
      const parsed = await parseJsonResponse<{
        sent?: boolean;
        alreadyVerified?: boolean;
        expiresAt?: number;
        cooldownSeconds?: number;
        attemptsRemaining?: number;
        retryAfterSeconds?: number;
        emailProviderConfigured?: boolean;
        error?: string;
      }>(res, '/api/auth/otp/send');

      if (!parsed.isJson || !parsed.data) {
        return {
          sent: false,
          error: parsed.errorMessage ?? 'Unable to reach verification server.',
        };
      }

      const data = parsed.data;
      if (!res.ok) {
        return {
          sent: false,
          retryAfterSeconds: data.retryAfterSeconds,
          emailProviderConfigured: data.emailProviderConfigured,
          error: data.error ?? 'Failed to send verification code.',
        };
      }
      return data;
    } catch {
      return { sent: false, error: 'Unable to reach verification server.' };
    }
  },

  async verifyOtp(code: string): Promise<{
    verified: boolean;
    user?: User;
    attemptsRemaining?: number;
    locked?: boolean;
    error?: string;
  }> {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/auth/otp/verify', {
        method: 'POST',
        headers,
        body: JSON.stringify({ code }),
      });
      const parsed = await parseJsonResponse<{
        verified?: boolean;
        user?: User;
        attemptsRemaining?: number;
        locked?: boolean;
        error?: string;
      }>(res, '/api/auth/otp/verify');

      if (!parsed.isJson || !parsed.data) {
        return {
          verified: false,
          error: parsed.errorMessage ?? 'Unable to reach verification server.',
        };
      }

      const data = parsed.data;
      if (!res.ok || !data.verified || !data.user) {
        return {
          verified: false,
          attemptsRemaining: data.attemptsRemaining,
          locked: data.locked,
          error: data.error ?? 'Verification failed.',
        };
      }

      const snap = loadSnapshot();
      const idx = snap.users.findIndex((u) => u.id === data.user!.id);
      if (idx === -1) snap.users.unshift(data.user);
      else snap.users[idx] = data.user;
      snap.currentUserId = data.user.id;
      saveSnapshot(snap);

      return {
        verified: true,
        user: data.user,
      };
    } catch {
      return { verified: false, error: 'Unable to reach verification server.' };
    }
  },

  async signOut(): Promise<void> {
    clearCachedUserProfile();
    try {
      await firebaseSignOut(auth);
    } catch {
      // ignore firebase signout error
    }
    const snap = loadSnapshot();
    snap.currentUserId = null;
    snap.bookings = [];
    snap.complaints = [];
    snap.saleInquiries = [];
    saveSnapshot(snap);
  },

  async updateProfile(
    userId: string,
    updates: Partial<
      Pick<
        User,
        'name' | 'phone' | 'city' | 'bio' | 'avatarUrl' | 'role' | 'verificationPending'
      >
    >
  ): Promise<User | null> {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/users/${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(updates),
      });
      const parsed = await parseJsonResponse<{ user?: User }>(
        res,
        `/api/users/${encodeURIComponent(userId)}`
      );
      if (!res.ok || !parsed.data?.user) return null;

      const updatedUser = parsed.data.user;
      const fresh = loadSnapshot();
      const uIdx = fresh.users.findIndex((u) => u.id === userId);
      if (uIdx !== -1) fresh.users[uIdx] = updatedUser;
      saveSnapshot(fresh);

      if (auth.currentUser && auth.currentUser.uid === userId) {
        if (updates.avatarUrl !== undefined || updates.name !== undefined) {
          try {
            const rawAvatar =
              updates.avatarUrl !== undefined ? updates.avatarUrl.trim() : undefined;
            const photoURL =
              rawAvatar === undefined
                ? undefined
                : rawAvatar === ''
                ? ''
                : rawAvatar.startsWith('/')
                ? `${window.location.origin}${rawAvatar}`
                : rawAvatar;
            await updateProfile(auth.currentUser, {
              ...(updates.name !== undefined ? { displayName: updatedUser.name } : {}),
              ...(photoURL !== undefined ? { photoURL } : {}),
            });
          } catch {
            // Non-blocking if Auth profile mirror fails
          }
        }
        try {
          await setDoc(
            doc(db, 'users', userId),
            {
              name: updatedUser.name,
              city: updatedUser.city,
              avatarUrl: updatedUser.avatarUrl || '',
              bio: updatedUser.bio || '',
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } catch {
          // Non-blocking for OTP-verified email/password accounts under Firestore token rules
        }
      }
      return updatedUser;
    } catch {
      return null;
    }
  },
};
