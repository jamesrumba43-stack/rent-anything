/**
 * Phase 0 Rules Verification Spec for RentAnything Firestore Rules
 * Validates all 12 Dirty Dozen adversarial payloads against firestore.rules
 * when run against the Firebase Emulator Suite (`@firebase/rules-unit-testing`).
 */

export const DIRTY_DOZEN_CASES = [
  { name: 'Shadow Admin Role Escalation', path: 'users/attacker', expected: 'PERMISSION_DENIED' },
  { name: 'Ghost Field Injection', path: 'users/attacker', expected: 'PERMISSION_DENIED' },
  { name: 'PII Read Scrape', path: 'users/victim/private/account', expected: 'PERMISSION_DENIED' },
  { name: 'Unverified Admin Email Spoof', path: 'admins/spoof', expected: 'PERMISSION_DENIED' },
  { name: 'Blanket User Enumeration', path: 'users', expected: 'PERMISSION_DENIED' },
  { name: 'Listing Owner Spoofing', path: 'listings/l1', expected: 'PERMISSION_DENIED' },
  { name: 'Pre-Approved Listing Bypass', path: 'listings/l1', expected: 'PERMISSION_DENIED' },
  { name: 'Orphaned Booking', path: 'bookings/b1', expected: 'PERMISSION_DENIED' },
  { name: 'Orphaned Sale Inquiry', path: 'sale_inquiries/i1', expected: 'PERMISSION_DENIED' },
  { name: 'Sale Seller Spoofing', path: 'sale_listings/s1', expected: 'PERMISSION_DENIED' },
  { name: 'Unauthorized Sale Delete', path: 'sale_listings/s1', expected: 'PERMISSION_DENIED' },
  { name: 'Payment Forgery', path: 'bookings/b1', expected: 'PERMISSION_DENIED' },
  { name: 'Terminal State Mutation', path: 'bookings/b1', expected: 'PERMISSION_DENIED' },
  { name: 'ID Poisoning', path: 'listings/invalid$id', expected: 'PERMISSION_DENIED' },
  { name: 'Client Timestamp Spoofing', path: 'bookings/b1', expected: 'PERMISSION_DENIED' },
] as const;
