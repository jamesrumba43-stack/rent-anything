# Security Specification (Firestore Rules)

## 1. Data Invariants
1. A `/users/{userId}` public document cannot contain PII (`email`, `phone`) and cannot allow self-promotion to `role: 'admin'` or `verifiedOwner: true`.
2. Private account PII and `emailOtpVerified` state live exclusively in `/users/{userId}/private/account` and are readable/writable only by the matching `request.auth.uid` or an `admin`.
3. A `/listings/{listingId}` document must always belong to the authenticated, verified creator (`ownerId == request.auth.uid`), start in `approvalStatus: 'pending'` (unless admin), and never be edited by non-owners.
4. A `/bookings/{bookingId}` document must reference an existing `/listings/{listingId}` document via `exists()`, bind `renterId == request.auth.uid`, forbid forging `paymentVerified: true` from clients, and lock terminal states (`completed`, `cancelled`, `rejected`).
5. A `/sale_listings/{saleListingId}` document is separate from rental listings, must always belong to the authenticated, verified seller (`sellerId == request.auth.uid`), can only be edited or deleted by its own seller or admin, and never exposes account PII.
6. A `/sale_inquiries/{inquiryId}` document must reference an existing `/sale_listings/{saleListingId}` document via `exists()` and matching `sellerId`, bind `buyerId == request.auth.uid`, and restrict reads to buyer, seller, or admin.
7. A `/complaints/{complaintId}` document binds `reporterId == request.auth.uid`, starts in `status: 'open'`, locks terminal states (`resolved`, `dismissed`), and restricts reads to reporter, target user, or admin.
8. All document IDs must match `^[a-zA-Z0-9_\-]+$` with `.size() <= 128`, and all string fields enforce bounded `.size()` constraints.

## 2. Dirty Dozen Adversarial Payloads
1. **Shadow Admin Role Escalation**: Creating `/users/attacker` with `role: 'admin'` or `verifiedOwner: true`. -> `PERMISSION_DENIED`
2. **Ghost Field Injection**: Creating `/users/attacker` or `/sale_listings/s1` with an extra shadow field `isSuperAdmin: true`. -> `PERMISSION_DENIED`
3. **PII Read Scrape**: Unrelated signed-in user calling `get` or `list` on `/users/victim/private/account` or `/sale_inquiries/i1`. -> `PERMISSION_DENIED`
4. **Unverified Admin Email Spoof**: Request where `token.email == 'jamesrumba43@gmail.com'` but `token.email_verified == false`. -> `PERMISSION_DENIED`
5. **Blanket User Enumeration**: Calling `list` on `/users` or `/admins`. -> `PERMISSION_DENIED`
6. **Listing / Seller Spoofing**: Creating `/listings/new1` or `/sale_listings/s1` with `ownerId`/`sellerId: 'victim_uid'` while signed in as `attacker_uid`. -> `PERMISSION_DENIED`
7. **Unauthorized Sale Edit / Delete**: Non-owner attempting to `update` or `delete` `/sale_listings/s1`. -> `PERMISSION_DENIED`
8. **Orphaned Booking or Sale Inquiry**: Creating `/bookings/b1` or `/sale_inquiries/i1` referencing a non-existent listing ID. -> `PERMISSION_DENIED`
9. **Payment Forgery**: Client creating or updating `/bookings/b1` with `paymentVerified: true`. -> `PERMISSION_DENIED`
10. **Terminal State Mutation**: Modifying a booking or complaint whose `status` is already terminal (`completed`/`resolved`). -> `PERMISSION_DENIED`
11. **ID Poisoning**: Creating `/sale_listings/<invalid$id>` or injecting `/` or `$` in path IDs. -> `PERMISSION_DENIED`
12. **Client Timestamp Spoofing**: Creating a sale listing, booking, or complaint with backdated `createdAt` instead of `request.time`. -> `PERMISSION_DENIED`
