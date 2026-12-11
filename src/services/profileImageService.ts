import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, storage } from '../firebase';
import { getAuthHeaders, parseJsonResponse } from './apiClient';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png']);
const ALLOWED_EXTENSION_REGEX = /\.(jpe?g|png)$/i;
const MAX_INPUT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

export interface UploadedProfilePicture {
  url: string;
  firebasePhotoUrl: string;
  source: 'firebase-storage' | 'server-storage';
}

export function validateProfileImageFile(file: File | null | undefined): string | null {
  if (!file) return null;
  const mime = (file.type || '').toLowerCase();
  const hasValidMime = ALLOWED_MIME_TYPES.has(mime);
  const hasValidExt = ALLOWED_EXTENSION_REGEX.test(file.name || '');

  if (!hasValidMime && !hasValidExt) {
    return 'Unsupported file format. Please choose a JPG, JPEG, or PNG image.';
  }
  if (mime && !hasValidMime) {
    return 'Unsupported file format. Please choose a JPG, JPEG, or PNG image.';
  }
  if (file.size <= 0) {
    return 'The selected image file appears to be empty.';
  }
  if (file.size > MAX_INPUT_FILE_BYTES) {
    return 'Profile picture must be smaller than 5 MB.';
  }
  return null;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read selected profile image.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read selected profile image.'));
    reader.readAsDataURL(file);
  });
}

async function compressProfileImage(
  file: File
): Promise<{
  blob: Blob;
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/png';
  ext: 'jpg' | 'png';
}> {
  const isPng =
    file.type.toLowerCase() === 'image/png' || /\.png$/i.test(file.name || '');
  const targetMime: 'image/jpeg' | 'image/png' = isPng ? 'image/png' : 'image/jpeg';
  const ext: 'jpg' | 'png' = isPng ? 'png' : 'jpg';

  const rawDataUrl = await readFileAsDataUrl(file);

  const compressedDataUrl = await new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 512;
      const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
      const width = Math.max(1, Math.round(img.width * ratio));
      const height = Math.max(1, Math.round(img.height * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(
        targetMime === 'image/png'
          ? canvas.toDataURL('image/png')
          : canvas.toDataURL('image/jpeg', 0.88)
      );
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });

  const response = await fetch(compressedDataUrl);
  const blob = await response.blob();
  return {
    blob,
    dataUrl: compressedDataUrl,
    mimeType: targetMime,
    ext,
  };
}

async function uploadToFirebaseStorageWithTimeout(
  uid: string,
  blob: Blob,
  mimeType: 'image/jpeg' | 'image/png',
  ext: 'jpg' | 'png',
  timeoutMs = 7000
): Promise<string> {
  const objectPath = `profile-pictures/${uid}/avatar_${Date.now()}.${ext}`;
  const storageRef = ref(storage, objectPath);

  const uploadPromise = (async () => {
    await uploadBytes(storageRef, blob, {
      contentType: mimeType,
      customMetadata: {
        ownerUid: uid,
      },
    });
    return await getDownloadURL(storageRef);
  })();

  const timeoutPromise = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error('Firebase Storage upload timed out')), timeoutMs);
  });

  return await Promise.race([uploadPromise, timeoutPromise]);
}

export async function uploadUserProfilePicture(
  uid: string,
  file: File
): Promise<UploadedProfilePicture> {
  const validationError = validateProfileImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    throw new Error('You must be signed in as this account to upload a profile picture.');
  }

  const prepared = await compressProfileImage(file);

  // 1. Primary: Store directly in Firebase Storage under profile-pictures/{uid}/
  try {
    const firebaseUrl = await uploadToFirebaseStorageWithTimeout(
      uid,
      prepared.blob,
      prepared.mimeType,
      prepared.ext
    );
    if (firebaseUrl) {
      return {
        url: firebaseUrl,
        firebasePhotoUrl: firebaseUrl,
        source: 'firebase-storage',
      };
    }
  } catch {
    // Firebase Storage bucket may not be activated yet on Starter projects; fall through to authenticated avatar storage
  }

  // 2. Fallback: Authenticated, UID-bound server avatar upload (supports Sign-Up before OTP verification & anytime changes)
  const headers = await getAuthHeaders(true, false);
  const res = await fetch('/api/uploads/avatar', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      dataUrl: prepared.dataUrl,
      mimeType: prepared.mimeType,
    }),
  });

  const parsed = await parseJsonResponse<{ url?: string; error?: string }>(
    res,
    '/api/uploads/avatar'
  );

  if (!res.ok || !parsed.data?.url) {
    throw new Error(
      parsed.data?.error ??
        parsed.errorMessage ??
        'Unable to upload profile picture. Please try again.'
    );
  }

  const relativeUrl = parsed.data.url;
  const absoluteUrl =
    relativeUrl.startsWith('http://') || relativeUrl.startsWith('https://')
      ? relativeUrl
      : `${window.location.origin}${relativeUrl}`;

  return {
    url: relativeUrl,
    firebasePhotoUrl: absoluteUrl,
    source: 'server-storage',
  };
}
