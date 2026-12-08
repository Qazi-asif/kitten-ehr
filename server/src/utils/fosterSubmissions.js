// Foster Portal submissions, as staff see them.
//
// A portal "Photo Update" is stored as kind=FILE, so it stays off the public
// website until staff add it to the gallery (kind=PHOTO) or keep it private.
import { kittenOwnerWhere } from './kittenScope.js';

const IMAGE_EXTENSION_PATTERN = /\.(jpe?g|png|webp|gif|heic|heif)$/i;
const HEIC_EXTENSION_PATTERN = /\.(heic|heif)$/i;

export const FOSTER_PHOTO_DOC_TYPE = 'Photo Update';
export const PRIVATE_FOSTER_PHOTO_DOC_TYPE = 'Foster Photo (private)';

// 'Photo' is included because "Set Profile" used to relabel every document on
// the cat, so older portal uploads may carry that type instead.
const PENDING_DOC_TYPES = [FOSTER_PHOTO_DOC_TYPE, 'Photo'];

function matchesExtension(document, pattern) {
  const url = String(document?.fileUrl || '').split(/[?#]/)[0];
  return pattern.test(url) || pattern.test(String(document?.fileName || ''));
}

export function isHeicDocument(document) {
  const url = String(document?.fileUrl || '').split(/[?#]/)[0];
  // The stored file decides: a HEIC converted to .jpg may keep its old name.
  if (/\.[a-z0-9]+$/i.test(url)) return HEIC_EXTENSION_PATTERN.test(url);
  return HEIC_EXTENSION_PATTERN.test(String(document?.fileName || ''));
}

export function isPendingFosterPhoto(document) {
  return Boolean(
    document
    && document.kind === 'FILE'
    && document.submittedByFosterId != null
    && PENDING_DOC_TYPES.includes(String(document.docType || '').trim())
    && (String(document.fileUrl || '').startsWith('data:image/') || matchesExtension(document, IMAGE_EXTENSION_PATTERN)),
  );
}

export function pendingFosterPhotoWhere() {
  return {
    kind: 'FILE',
    submittedByFosterId: { not: null },
    docType: { in: PENDING_DOC_TYPES },
  };
}

export const fosterDocumentSelect = {
  id: true,
  kittenId: true,
  fileName: true,
  fileUrl: true,
  docType: true,
  description: true,
  kind: true,
  uploadedAt: true,
  submittedByFosterId: true,
  submittedByFoster: { select: { id: true, name: true } },
  kitten: { select: { id: true, name: true } },
};

export function serializeFosterDocument(document) {
  return {
    id: document.id,
    kittenId: document.kittenId,
    kittenName: document.kitten?.name || '',
    fosterName: document.submittedByFoster?.name || 'Foster',
    fileName: document.fileName,
    fileUrl: document.fileUrl,
    docType: document.docType,
    description: document.description,
    uploadedAt: document.uploadedAt,
    isHeic: isHeicDocument(document),
  };
}

// WeightLog has no foster column, so the id is part of loggedBy. That keeps a
// foster's own entries findable after a name change, with no schema change.
const FOSTER_TAG_PATTERN = /\(foster #\d+\)$/;

export function fosterWeightTag(fosterId) {
  return `(foster #${fosterId})`;
}

export function fosterWeightLoggedBy(foster) {
  return `${String(foster?.name || 'Foster').trim()} ${fosterWeightTag(foster.id)}`;
}

export function isFosterLoggedWeight(log) {
  return FOSTER_TAG_PATTERN.test(String(log?.loggedBy || ''));
}

export const MIN_WEIGHT_GRAMS = 30;
export const MAX_WEIGHT_GRAMS = 15000;

export function parseFosterWeightGrams(value) {
  const grams = typeof value === 'number' ? value : Number(String(value ?? '').trim() || NaN);
  if (!Number.isFinite(grams) || grams < MIN_WEIGHT_GRAMS || grams > MAX_WEIGHT_GRAMS) return null;
  return grams;
}

export function ownedKittenRelationWhere(req) {
  return { kitten: { isActive: true, ...kittenOwnerWhere(req) } };
}
