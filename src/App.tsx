import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, onIdTokenChanged } from 'firebase/auth';
import { AlertTriangle, Loader2, LogOut, ShieldCheck, WifiOff } from 'lucide-react';
import { AccountView } from './components/AccountView';
import { AdminPanelView } from './components/AdminPanelView';
import { AuthModal } from './components/AuthModal';
import { BookingsView } from './components/BookingsView';
import { BrandLogo } from './components/BrandLogo';
import { Header } from './components/Header';
import { HomeView } from './components/HomeView';
import { MapsProvider } from './components/MapsProvider';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OtpVerificationPanel } from './components/OtpVerificationPanel';
import { OwnerDashboardView } from './components/OwnerDashboardView';
import { OwnerProfileModal } from './components/OwnerProfileModal';
import { ProductDetailView } from './components/ProductDetailView';
import { SaleProductDetailView } from './components/SaleProductDetailView';
import { StaffDashboardView } from './components/StaffDashboardView';
import { auth, testFirestoreConnection } from './firebase';
import {
  AppLanguage,
  loadSavedLanguage,
  saveLanguagePreference,
} from './i18n/translations';
import { adminService } from './services/adminService';
import {
  checkActiveFirebaseSessionHealth,
  notifySessionExpired,
} from './services/apiClient';
import { authService, RegisterPayload } from './services/authService';
import { bookingService } from './services/bookingService';
import {
  CreateListingInput,
  listingService,
  UpdateListingInput,
} from './services/listingService';
import { BuyerLocationState } from './services/locationService';
import {
  CreateSaleListingInput,
  saleListingService,
  UpdateSaleListingInput,
} from './services/saleListingService';
import {
  loadCachedUserProfile,
  loadSnapshot,
  syncSnapshotFromServer,
} from './services/storageEngine';
import {
  AppView,
  AvailabilityStatus,
  BookingStatus,
  ComplaintStatus,
  ListingApprovalStatus,
  MarketplaceMode,
  RefundStatus,
  RentalItem,
  SaleListing,
  User,
} from './types/marketplace';

export default function App() {
  const [snapshot, setSnapshot] = useState(() => loadSnapshot());
  const [language, setLanguage] = useState<AppLanguage>(() => loadSavedLanguage());
  const [authReady, setAuthReady] = useState(false);
  const [pendingOtpUser, setPendingOtpUser] = useState<User | null>(null);
  const [activeView, setActiveView] = useState<AppView>('home');
  const [marketplaceMode, setMarketplaceMode] = useState<MarketplaceMode>('rent');
  const [selectedListingId, setSelectedListingId] = useState<string | null>(null);
  const [selectedSaleListingId, setSelectedSaleListingId] = useState<string | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [resetOobCode, setResetOobCode] = useState<string | null>(null);
  const [inspectedOwner, setInspectedOwner] = useState<User | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [buyerLocation, setBuyerLocation] = useState<BuyerLocationState | null>(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [offlineSessionRestored, setOfflineSessionRestored] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const authSyncSeqRef = useRef(0);

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const handleChangeLanguage = useCallback((nextLang: AppLanguage) => {
    setLanguage(nextLang);
    saveLanguagePreference(nextLang);
  }, []);

  const refresh = useCallback(() => {
    setSnapshot(loadSnapshot());
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3400);
  }, []);

  const syncFromBackend = useCallback(async () => {
    const synced = await syncSnapshotFromServer();
    if (synced) {
      setSnapshot(synced.snapshot);
      setPendingOtpUser(synced.pendingUser);
      setOfflineSessionRestored(false);
    } else {
      setSnapshot(loadSnapshot());
    }
  }, []);

  useEffect(() => {
    testFirestoreConnection();

    const params = new URLSearchParams(window.location.search);
    const actionMode = params.get('mode');
    const oobCode = params.get('oobCode');
    if (actionMode === 'resetPassword' && oobCode) {
      setResetOobCode(oobCode);
      setShowAuthModal(true);
      window.history.replaceState({}, '', window.location.pathname);
    }

    let active = true;
    let unsubscribeAuth: (() => void) | undefined;
    let unsubscribeToken: (() => void) | undefined;

    const initPersistentAuth = async () => {
      try {
        await auth.authStateReady();
      } catch {
        // Continue to listener even if authStateReady rejects
      }
      if (!active) return;

      unsubscribeAuth = onAuthStateChanged(auth, async (firebaseUser) => {
        if (!active) return;
        const seq = ++authSyncSeqRef.current;

        if (firebaseUser) {
          const sessionRes = await authService.syncAuthenticatedSession();
          if (!active || seq !== authSyncSeqRef.current) return;
          setOfflineSessionRestored(Boolean(sessionRes.offlineRestored));
          if (sessionRes.requiresOtpVerification && sessionRes.user) {
            setPendingOtpUser(sessionRes.user);
          } else {
            setPendingOtpUser(null);
          }
        } else {
          setPendingOtpUser(null);
          setOfflineSessionRestored(false);
        }

        await syncFromBackend();
        if (active && seq === authSyncSeqRef.current) {
          setAuthReady(true);
        }
      });

      // Keep automatic Firebase token refreshes silently synced without logging out
      unsubscribeToken = onIdTokenChanged(auth, () => {
        // Token refresh handled by Firebase SDK automatically
      });
    };

    void initPersistentAuth();

    return () => {
      active = false;
      unsubscribeAuth?.();
      unsubscribeToken?.();
    };
  }, [syncFromBackend]);

  // Handle network recovery & app foreground resume without ever signing out in background
  useEffect(() => {
    const resyncIfSignedIn = async (notifyOnRecover: boolean) => {
      if (!auth.currentUser) {
        await syncFromBackend();
        return;
      }
      const health = await checkActiveFirebaseSessionHealth();
      if (health.status === 'revoked') {
        notifySessionExpired(health.message);
        return;
      }
      if (health.status === 'valid') {
        const sessionRes = await authService.syncAuthenticatedSession({ forceRefreshToken: true });
        setOfflineSessionRestored(Boolean(sessionRes.offlineRestored));
        if (sessionRes.requiresOtpVerification && sessionRes.user) {
          setPendingOtpUser(sessionRes.user);
        } else if (sessionRes.user) {
          setPendingOtpUser(null);
        }
        await syncFromBackend();
        if (notifyOnRecover) {
          showToast('Back online — your session has been synced.');
        }
      }
    };

    const handleOnline = () => {
      setIsOnline(true);
      void resyncIfSignedIn(Boolean(auth.currentUser));
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void resyncIfSignedIn(false);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [showToast, syncFromBackend]);

  useEffect(() => {
    const onSessionExpired = async (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      await authService.signOut();
      setPendingOtpUser(null);
      setOfflineSessionRestored(false);
      setShowLogoutConfirm(false);
      await syncFromBackend();
      setShowAuthModal(true);
      showToast(detail?.message || 'Your session expired. Please sign in again.');
    };
    window.addEventListener('rentanything-session-expired', onSessionExpired);
    return () => window.removeEventListener('rentanything-session-expired', onSessionExpired);
  }, [showToast, syncFromBackend]);

  const currentUser = useMemo(() => {
    if (snapshot.currentUserId) {
      const found = snapshot.users.find((u) => u.id === snapshot.currentUserId) ?? null;
      if (found) {
        return found.emailVerified === false ? null : found;
      }
    }
    const fbUser = auth.currentUser;
    if (fbUser) {
      const cached = loadCachedUserProfile({ uid: fbUser.uid, email: fbUser.email });
      if (cached && cached.emailVerified !== false) {
        return cached;
      }
    }
    return null;
  }, [snapshot.users, snapshot.currentUserId]);

  const currentFavorites = useMemo(() => {
    if (!currentUser) return [];
    return snapshot.favorites[currentUser.id] ?? [];
  }, [snapshot.favorites, currentUser]);

  const selectedListing = useMemo(() => {
    if (!selectedListingId) return null;
    const found = snapshot.listings.find((l) => l.id === selectedListingId) ?? null;
    if (!found) return null;
    if (found.approvalStatus !== 'approved') {
      const canInspect =
        currentUser &&
        (currentUser.id === found.ownerId ||
          currentUser.role === 'admin' ||
          (currentUser.role === 'staff' &&
            (found.createdByUserId === currentUser.id ||
              (currentUser.assignedOwnerIds ?? []).includes(found.ownerId))));
      if (!canInspect) return null;
    }
    return found;
  }, [snapshot.listings, selectedListingId, currentUser]);

  const selectedSaleListing = useMemo(() => {
    if (!selectedSaleListingId) return null;
    const found =
      snapshot.saleListings.find((s) => s.id === selectedSaleListingId) ?? null;
    if (!found) return null;
    if (found.approvalStatus !== 'approved') {
      const canInspect =
        currentUser &&
        (currentUser.id === found.sellerId || currentUser.role === 'admin');
      if (!canInspect) return null;
    }
    return found;
  }, [snapshot.saleListings, selectedSaleListingId, currentUser]);

  const pendingAdminCount = useMemo(() => {
    const pendingListings = snapshot.listings.filter(
      (l) => l.approvalStatus === 'pending'
    ).length;
    const pendingOwners = snapshot.users.filter(
      (u) => u.ownerVerification?.status === 'pending' || u.verificationPending
    ).length;
    const openComplaints = snapshot.complaints.filter(
      (c) => c.status === 'open' || c.status === 'owner_responded' || c.status === 'investigating'
    ).length;
    return pendingListings + pendingOwners + openComplaints;
  }, [snapshot.listings, snapshot.users, snapshot.complaints]);

  const pendingOwnerRequests = useMemo(() => {
    if (!currentUser) return 0;
    return snapshot.bookings.filter(
      (b) => b.ownerId === currentUser.id && b.status === 'pending'
    ).length;
  }, [snapshot.bookings, currentUser]);

  const handleNavigate = (view: AppView) => {
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectMode = (mode: MarketplaceMode) => {
    setMarketplaceMode(mode);
  };

  const handleSelectListing = (item: RentalItem) => {
    setSelectedListingId(item.id);
    setActiveView('detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenListingById = (listingId: string) => {
    setSelectedListingId(listingId);
    setActiveView('detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectSaleListing = (item: SaleListing) => {
    setSelectedSaleListingId(item.id);
    setActiveView('sale-detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleFavorite = (listingId: string) => {
    if (!currentUser) {
      setShowAuthModal(true);
      return;
    }
    listingService.toggleFavorite(currentUser.id, listingId);
    refresh();
  };

  const handleCreateListing = async (input: CreateListingInput) => {
    const created = await listingService.createListing(input);
    await syncFromBackend();
    showToast(
      created.approvalStatus === 'approved'
        ? 'Listing published to Explore marketplace.'
        : 'Listing submitted and saved. Pending admin approval to appear in Explore.'
    );
  };

  const handleUpdateListing = async (listingId: string, updates: UpdateListingInput) => {
    await listingService.updateListing(listingId, updates);
    await syncFromBackend();
    showToast('Listing changes saved.');
  };

  const handleUpdateAvailability = async (listingId: string, status: AvailabilityStatus) => {
    await listingService.updateAvailability(listingId, status);
    await syncFromBackend();
    showToast(`Availability updated to ${status}.`);
  };

  const handleDeleteListing = async (listingId: string) => {
    await listingService.deleteListing(listingId);
    await syncFromBackend();
    showToast('Listing permanently removed.');
  };

  const handleCreateSaleListing = async (input: CreateSaleListingInput) => {
    await saleListingService.createSaleListing(input);
    await syncFromBackend();
    showToast('Product published to the Buy marketplace!');
  };

  const handleUpdateSaleListing = async (id: string, updates: UpdateSaleListingInput) => {
    await saleListingService.updateSaleListing(id, updates);
    await syncFromBackend();
    showToast('Sale listing updated.');
  };

  const handleDeleteSaleListing = async (id: string) => {
    await saleListingService.deleteSaleListing(id);
    await syncFromBackend();
    showToast('Sale listing deleted.');
  };

  const handleReplySaleInquiry = async (inquiryId: string, sellerReply: string) => {
    await saleListingService.replyInquiry(inquiryId, sellerReply);
    await syncFromBackend();
    showToast('Reply sent to buyer.');
  };

  const handleUpdateBookingStatus = async (
    bookingId: string,
    status: BookingStatus,
    options?: { cancellationReason?: string; refundStatus?: RefundStatus }
  ) => {
    await bookingService.updateBookingStatus(bookingId, status, options);
    await syncFromBackend();
    showToast(
      status === 'confirmed'
        ? 'Booking accepted!'
        : status === 'completed'
        ? 'Rental marked completed & commission calculated.'
        : `Booking ${status}.`
    );
  };

  const handleCancelBooking = async (bookingId: string, reason?: string) => {
    await bookingService.cancelBooking(bookingId, reason);
    await syncFromBackend();
    showToast('Booking cancelled and refund status updated.');
  };

  const handleUpdateRefundStatus = async (
    bookingId: string,
    refundStatus: RefundStatus
  ) => {
    await bookingService.updateRefundStatus(bookingId, refundStatus);
    await syncFromBackend();
    showToast('Deposit refund status updated.');
  };

  const handleReviewAdded = async (listingId: string, rating: number, comment: string) => {
    if (!currentUser) return;
    await bookingService.addReview({
      listingId,
      authorId: currentUser.id,
      authorName: currentUser.name,
      rating,
      comment,
    });
    await syncFromBackend();
    showToast('Thank you! Your verified rental review is live.');
  };

  const handleSubmitComplaint = async (
    listing: RentalItem,
    reason: string,
    details: string,
    evidenceUrls?: string[]
  ) => {
    if (!currentUser) return;
    const owner = snapshot.users.find((u) => u.id === listing.ownerId);
    await adminService.submitComplaint({
      reporterId: currentUser.id,
      reporterName: currentUser.name,
      listingId: listing.id,
      listingType: 'rental',
      listingTitle: listing.title,
      targetUserId: owner?.id,
      targetUserName: owner?.name,
      reason,
      details,
      evidenceUrls,
    });
    await syncFromBackend();
    showToast('Report submitted to Trust & Safety.');
  };

  const handleSubmitSaleComplaint = async (
    item: SaleListing,
    reason: string,
    details: string,
    evidenceUrls?: string[]
  ) => {
    if (!currentUser) return;
    const seller = snapshot.users.find((u) => u.id === item.sellerId);
    await adminService.submitComplaint({
      reporterId: currentUser.id,
      reporterName: currentUser.name,
      listingId: item.id,
      listingType: 'sale',
      listingTitle: item.title,
      targetUserId: seller?.id,
      targetUserName: seller?.name,
      reason,
      details,
      evidenceUrls,
    });
    await syncFromBackend();
    showToast('Suspicious sale listing reported to Trust & Safety.');
  };

  const handleSuspendUser = async (userId: string, suspended: boolean) => {
    await adminService.toggleSuspendUser(userId, suspended);
    await syncFromBackend();
    showToast(suspended ? 'User account suspended.' : 'User account reinstated.');
  };

  const handleModerateListing = async (
    listingId: string,
    status: ListingApprovalStatus,
    reason?: string
  ) => {
    await adminService.moderateListing(listingId, status, reason);
    await syncFromBackend();
    showToast(
      status === 'approved'
        ? 'Listing approved and now visible in Explore.'
        : status === 'rejected'
        ? 'Listing rejected and hidden from public view.'
        : status === 'suspended'
        ? 'Suspicious listing suspended and hidden from Explore.'
        : `Listing marked as ${status}.`
    );
  };

  const handleModerateSaleListing = async (
    saleListingId: string,
    status: ListingApprovalStatus,
    reason?: string
  ) => {
    await adminService.moderateSaleListing(saleListingId, status, reason);
    await syncFromBackend();
    showToast(
      status === 'approved'
        ? 'Sale listing restored to Buy marketplace.'
        : 'Suspicious sale listing suspended and hidden.'
    );
  };

  const handleDeleteSaleListingAdmin = async (saleListingId: string) => {
    await adminService.deleteSaleListingPermanent(saleListingId);
    await syncFromBackend();
    showToast('Sale listing permanently deleted.');
  };

  const handleUpdateComplaint = async (
    complaintId: string,
    status: ComplaintStatus,
    resolutionNote?: string
  ) => {
    await adminService.updateComplaintStatus(complaintId, status, resolutionNote);
    await syncFromBackend();
    showToast(`Dispute updated to ${status}.`);
  };

  const handleRegister = async (payload: RegisterPayload) => {
    const res = await authService.registerWithEmailOtp(payload);
    if (res.requiresOtpVerification && res.user) {
      setPendingOtpUser(res.user);
      await syncFromBackend();
    }
    return res;
  };

  const handleLoginPassword = async (
    email: string,
    password: string,
    rememberMe = true
  ) => {
    const res = await authService.signInWithPassword(email, password, rememberMe);
    if (res.requiresOtpVerification && res.user) {
      setPendingOtpUser(res.user);
      await syncFromBackend();
    } else if (!res.error && res.user) {
      setPendingOtpUser(null);
      await syncFromBackend();
      showToast(`Welcome back, ${res.user.name}!`);
    }
    return res;
  };

  const handleGoogleSignIn = async (rememberMe = true) => {
    const res = await authService.signInWithGoogle(rememberMe);
    if (!res.error && res.user && !res.requiresOtpVerification) {
      setPendingOtpUser(null);
      await syncFromBackend();
      showToast(`Welcome, ${res.user.name}!`);
    }
    return res;
  };

  const handleOtpVerified = async (verifiedUser: User) => {
    setPendingOtpUser(null);
    await syncFromBackend();
    showToast(`Email verified! Welcome to RentAnything, ${verifiedUser.name}.`);
  };

  const handleSignOut = async () => {
    setLoggingOut(true);
    try {
      await authService.signOut();
      setPendingOtpUser(null);
      setOfflineSessionRestored(false);
      setShowLogoutConfirm(false);
      setActiveView('home');
      await syncFromBackend();
      showToast('You have been logged out.');
    } finally {
      setLoggingOut(false);
    }
  };

  const requestSignOutConfirmation = () => {
    setShowLogoutConfirm(true);
  };

  // Startup Restoration Gate: Always restore Firebase Auth & profile before rendering login/marketplace
  if (!authReady) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-white px-6 text-center">
        <div className="w-full max-w-xs space-y-5">
          <div className="flex justify-center">
            <BrandLogo size="lg" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold tracking-tight text-slate-950">RentAnything</h1>
            <div className="inline-flex items-center justify-center gap-2 text-xs font-medium text-slate-600">
              <Loader2 className="w-4 h-4 animate-spin text-rose-600" />
              <span>Restoring your session...</span>
            </div>
          </div>
          {!isOnline && (
            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 flex items-center justify-center gap-1.5">
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
              <span>Offline — checking saved credentials</span>
            </p>
          )}
        </div>
      </div>
    );
  }

  // Strict Access Gate: Unverified authenticated users CANNOT access marketplace, bookings, or owner dashboard
  if (authReady && pendingOtpUser && !showAuthModal) {
    return (
      <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BrandLogo size="sm" />
            <span className="text-lg font-bold tracking-tight text-slate-950">
              RentAnything
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleSignOut()}
            className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-sm space-y-5">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600">
                <ShieldCheck className="w-4 h-4" />
                <span>Mandatory Email Verification</span>
              </div>
              <h1 className="text-xl font-bold text-slate-950">
                Verify your email to continue
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                Unverified accounts cannot access the RentAnything marketplace, bookings, or owner dashboard until your email address is verified.
              </p>
            </div>

            <OtpVerificationPanel
              email={pendingOtpUser.email}
              initialExpiresAt={snapshot.otpStatus?.expiresAt ?? null}
              initialCooldownSeconds={snapshot.otpStatus?.cooldownRemainingSeconds ?? 0}
              emailProviderConfigured={snapshot.emailProviderConfigured ?? false}
              onVerified={handleOtpVerified}
              onSignOut={() => handleSignOut()}
            />
          </div>
        </main>
      </div>
    );
  }

  return (
    <MapsProvider quotaExceeded={quotaExceeded}>
      <div className="min-h-screen flex flex-col bg-white text-slate-900">
        {quotaExceeded && (
          <div className="sticky top-0 z-50 bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs sm:text-sm text-amber-800 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
              <span>
                The free daily map quota has been reached for today. List search and GPS filters remain available, or{' '}
                <a
                  href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-medium"
                >
                  switch to your own Google Cloud project
                </a>
                .
              </span>
            </span>
            <button
              type="button"
              onClick={() => setQuotaExceeded(false)}
              className="text-amber-700 hover:text-amber-900 text-xs font-medium shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
        <Header
        activeView={activeView}
        marketplaceMode={marketplaceMode}
        currentUser={currentUser}
        pendingAdminCount={pendingAdminCount}
        pendingOwnerRequests={pendingOwnerRequests}
        language={language}
        onChangeLanguage={handleChangeLanguage}
        onNavigate={handleNavigate}
        onSelectMode={handleSelectMode}
        onOpenAuth={() => setShowAuthModal(true)}
      />

      <main className="flex-1">
        {(activeView === 'home' ||
          (activeView === 'detail' && !selectedListing) ||
          (activeView === 'sale-detail' && !selectedSaleListing)) && (
          <HomeView
            marketplaceMode={marketplaceMode}
            onChangeMode={handleSelectMode}
            listings={snapshot.listings}
            saleListings={snapshot.saleListings}
            saleInquiries={snapshot.saleInquiries}
            users={snapshot.users}
            currentUser={currentUser}
            categories={snapshot.categories}
            favorites={currentFavorites}
            language={language}
            buyerLocation={buyerLocation}
            onChangeBuyerLocation={setBuyerLocation}
            onSelectListing={handleSelectListing}
            onSelectSaleListing={handleSelectSaleListing}
            onViewUserProfile={(u) => setInspectedOwner(u)}
            onToggleFavorite={handleToggleFavorite}
            onNavigateHost={() => handleNavigate('owner')}
            onCreateSaleListing={handleCreateSaleListing}
            onUpdateSaleListing={handleUpdateSaleListing}
            onDeleteSaleListing={handleDeleteSaleListing}
            onReplySaleInquiry={handleReplySaleInquiry}
            onRequireAuth={() => setShowAuthModal(true)}
          />
        )}

        {activeView === 'detail' && selectedListing && (
          <ProductDetailView
            item={selectedListing}
            owner={snapshot.users.find((u) => u.id === selectedListing.ownerId)}
            categories={snapshot.categories}
            currentUser={currentUser}
            reviews={snapshot.reviews.filter((r) => r.listingId === selectedListing.id)}
            existingBookings={snapshot.bookings}
            buyerLocation={buyerLocation}
            isFavorite={currentFavorites.includes(selectedListing.id)}
            onBack={() => {
              setMarketplaceMode('rent');
              handleNavigate('home');
            }}
            onToggleFavorite={handleToggleFavorite}
            onBookingCreated={async () => {
              await syncFromBackend();
              showToast('Booking request sent to owner!');
            }}
            onReviewAdded={handleReviewAdded}
            onSubmitComplaint={handleSubmitComplaint}
            onViewOwnerProfile={(owner) => setInspectedOwner(owner)}
            onRequireAuth={() => setShowAuthModal(true)}
            onNavigateBookings={() => handleNavigate('bookings')}
          />
        )}

        {activeView === 'sale-detail' && selectedSaleListing && (
          <SaleProductDetailView
            item={selectedSaleListing}
            seller={snapshot.users.find((u) => u.id === selectedSaleListing.sellerId)}
            categories={snapshot.categories}
            currentUser={currentUser}
            inquiries={snapshot.saleInquiries}
            isFavorite={currentFavorites.includes(selectedSaleListing.id)}
            onBack={() => {
              setMarketplaceMode('buy');
              handleNavigate('home');
            }}
            onToggleFavorite={handleToggleFavorite}
            onInquirySent={syncFromBackend}
            onSubmitComplaint={handleSubmitSaleComplaint}
            onViewSellerProfile={(seller) => setInspectedOwner(seller)}
            onManageInSellDashboard={() => {
              setMarketplaceMode('sell');
              handleNavigate('home');
            }}
            onRequireAuth={() => setShowAuthModal(true)}
          />
        )}

        {activeView === 'bookings' && (
          <BookingsView
            currentUser={currentUser}
            bookings={snapshot.bookings}
            listings={snapshot.listings}
            complaints={snapshot.complaints}
            onCancelBooking={handleCancelBooking}
            onBookingUpdated={syncFromBackend}
            onNotify={showToast}
            onOpenListing={handleOpenListingById}
            onRequireAuth={() => setShowAuthModal(true)}
          />
        )}

        {activeView === 'owner' && (
          <OwnerDashboardView
            currentUser={currentUser}
            listings={snapshot.listings}
            bookings={snapshot.bookings}
            reviews={snapshot.reviews}
            complaints={snapshot.complaints}
            categories={snapshot.categories}
            commissionConfig={snapshot.commissionConfig}
            onCreateListing={handleCreateListing}
            onUpdateListing={handleUpdateListing}
            onUpdateAvailability={handleUpdateAvailability}
            onDeleteListing={handleDeleteListing}
            onUpdateBookingStatus={handleUpdateBookingStatus}
            onUpdateRefundStatus={handleUpdateRefundStatus}
            onRefreshState={syncFromBackend}
            onOpenListing={handleOpenListingById}
            onRequireAuth={() => setShowAuthModal(true)}
            onNotify={showToast}
          />
        )}

        {activeView === 'staff' && (
          <StaffDashboardView
            currentUser={currentUser}
            users={snapshot.users}
            listings={snapshot.listings}
            categories={snapshot.categories}
            staffActivityLogs={snapshot.staffActivityLogs}
            onRefreshState={syncFromBackend}
            onOpenListing={handleOpenListingById}
            onReturnExplore={() => handleNavigate('home')}
            onNotify={showToast}
          />
        )}

        {activeView === 'admin' && (
          <AdminPanelView
            currentUser={currentUser}
            users={snapshot.users}
            listings={snapshot.listings}
            saleListings={snapshot.saleListings}
            bookings={snapshot.bookings}
            reviews={snapshot.reviews}
            complaints={snapshot.complaints}
            categories={snapshot.categories}
            commissionConfig={snapshot.commissionConfig}
            staffActivityLogs={snapshot.staffActivityLogs}
            analytics={snapshot.analytics ?? null}
            onModerateListing={handleModerateListing}
            onDeleteListingPermanent={handleDeleteListing}
            onModerateSaleListing={handleModerateSaleListing}
            onDeleteSaleListingPermanent={handleDeleteSaleListingAdmin}
            onSuspendUser={handleSuspendUser}
            onUpdateBookingStatus={handleUpdateBookingStatus}
            onUpdateRefundStatus={handleUpdateRefundStatus}
            onUpdateComplaint={handleUpdateComplaint}
            onRefreshState={syncFromBackend}
            onNotify={showToast}
            onReturnExplore={() => handleNavigate('home')}
          />
        )}

        {activeView === 'account' && (
          <AccountView
            currentUser={currentUser}
            bookings={snapshot.bookings}
            listings={snapshot.listings}
            onUpdateProfile={async (updates) => {
              if (!currentUser) return;
              const updated = await authService.updateProfile(currentUser.id, updates);
              await syncFromBackend();
              showToast(updated ? 'Profile saved.' : 'Could not update profile.');
            }}
            onSignOut={requestSignOutConfirmation}
            onSecureLogout={requestSignOutConfirmation}
            onRefreshSession={async () => {
              await syncFromBackend();
            }}
            onNotify={showToast}
            onOpenAuth={() => setShowAuthModal(true)}
            onNavigateAdmin={() => handleNavigate('admin')}
            onNavigateStaff={() => handleNavigate('staff')}
            onNavigateOwner={() => handleNavigate('owner')}
            onNavigateBookings={() => handleNavigate('bookings')}
          />
        )}
      </main>

      <footer className="hidden md:block border-t border-slate-200 bg-slate-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2.5">
            <BrandLogo size="xs" />
            <span className="font-semibold text-slate-900">RentAnything</span>
            <span>·</span>
            <span>Peer-to-Peer Rent, Buy &amp; Sell Marketplace for Nepal (NPR · 77 Districts)</span>
          </div>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => {
                setMarketplaceMode('rent');
                handleNavigate('home');
              }}
              className="hover:text-slate-900 cursor-pointer"
            >
              Rent
            </button>
            <button
              type="button"
              onClick={() => {
                setMarketplaceMode('buy');
                handleNavigate('home');
              }}
              className="hover:text-slate-900 cursor-pointer"
            >
              Buy
            </button>
            <button
              type="button"
              onClick={() => {
                setMarketplaceMode('sell');
                handleNavigate('home');
              }}
              className="hover:text-slate-900 cursor-pointer"
            >
              Sell
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('owner')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Host Dashboard
            </button>
            {currentUser?.role === 'staff' && (
              <button
                type="button"
                onClick={() => handleNavigate('staff')}
                className="hover:text-slate-900 cursor-pointer"
              >
                Staff Console
              </button>
            )}
            {currentUser?.role === 'admin' && (
              <button
                type="button"
                onClick={() => handleNavigate('admin')}
                className="hover:text-slate-900 cursor-pointer"
              >
                Admin Dashboard
              </button>
            )}
          </div>
        </div>
      </footer>

      <MobileBottomNav
        activeView={activeView}
        marketplaceMode={marketplaceMode}
        onNavigate={handleNavigate}
        onSelectMode={handleSelectMode}
      />

      {showAuthModal && (
        <AuthModal
          onClose={() => {
            setResetOobCode(null);
            setShowAuthModal(false);
          }}
          onLoginPassword={handleLoginPassword}
          onGoogleSignIn={handleGoogleSignIn}
          onRegister={handleRegister}
          onRequestPasswordReset={(targetEmail) =>
            authService.requestPasswordReset(targetEmail)
          }
          onVerifyResetCode={(code) => authService.verifyResetPasswordLink(code)}
          onConfirmPasswordReset={(code, newPass) =>
            authService.completePasswordReset(code, newPass)
          }
          onOtpVerified={handleOtpVerified}
          onSignOut={() => handleSignOut()}
          initialResetCode={resetOobCode}
          onClearResetCode={() => setResetOobCode(null)}
        />
      )}

      {inspectedOwner && (
        <OwnerProfileModal
          owner={inspectedOwner}
          ownerListings={snapshot.listings.filter(
            (l) => l.ownerId === inspectedOwner.id && l.approvalStatus === 'approved'
          )}
          sellerSaleListings={snapshot.saleListings.filter(
            (s) => s.sellerId === inspectedOwner.id && s.approvalStatus === 'approved'
          )}
          onClose={() => setInspectedOwner(null)}
          onSelectListing={handleSelectListing}
          onSelectSaleListing={handleSelectSaleListing}
        />
      )}

      {showLogoutConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="logout-confirm-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto sm:hidden" />
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <LogOut className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 id="logout-confirm-title" className="text-base font-bold text-slate-950">
                  Log out of RentAnything?
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  You will be signed out on this device and will need to sign in again to access your account. Other signed-in devices stay authenticated.
                </p>
              </div>
            </div>
            <div className="flex flex-col-reverse sm:flex-row gap-2 pt-1">
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => setShowLogoutConfirm(false)}
                className="flex-1 min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => handleSignOut()}
                className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:bg-slate-300 cursor-pointer"
              >
                {loggingOut ? 'Logging out...' : 'Log Out'}
              </button>
            </div>
          </div>
        </div>
      )}

      {offlineSessionRestored && !isOnline && currentUser && (
        <div
          role="status"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-40 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-medium shadow-md flex items-center gap-2 max-w-[92vw]"
        >
          <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="truncate">
            Signed in as {currentUser.name} (offline mode — will sync when reconnected)
          </span>
        </div>
      )}

      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-950 text-white text-xs sm:text-sm font-medium shadow-lg whitespace-nowrap"
        >
          {toastMessage}
        </div>
      )}

      <OfflineIndicator />
      </div>
    </MapsProvider>
  );
}
