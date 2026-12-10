import prisma from '../lib/prisma.js';
import { validateUploadedFile } from '../utils/fileValidation.js';
import { parseImageUpload } from '../utils/parseImageUpload.js';
import {
  isPhotoDocument,
  photoDocumentOrderBy,
  photoDocumentSelect,
  DELETED_PHOTO_DOC_TYPE,
  isDeletedPhoto,
  notDeletedPhotoWhere,
} from '../utils/photoDocuments.js';
import {
  deleteStoredFile,
  persistKittenFile,
  isStoredFileUrl,
  resolveStoredFileAbsolutePath,
  streamRemoteFile,
} from '../utils/fileStorage.js';
import { generateThumbnailFromBuffer, generateThumbnailFromUrl } from '../utils/thumbnail.js';
import { invalidateCacheByPrefix } from '../utils/responseCache.js';
import {
  PRIVATE_FOSTER_PHOTO_DOC_TYPE,
  fosterDocumentSelect,
  isHeicDocument,
  isPendingFosterPhoto,
  pendingFosterPhotoWhere,
  serializeFosterDocument,
} from '../utils/fosterSubmissions.js';

const PHOTO_TRANSACTION_OPTIONS = { maxWait: 10000, timeout: 30000 };

async function findKitten(kittenId) {
  return prisma.kitten.findUnique({
    where: { id: kittenId },
    select: { id: true, primaryPhotoUrl: true, createdAt: true },
  });
}

export async function getDocumentsByKitten(req, res, next) {
  try {
    const kittenId = Number.parseInt(req.params.kittenId, 10);

    const kitten = await findKitten(kittenId);
    if (!kitten) return res.status(404).json({ error: 'Kitten not found' });

    const documents = await prisma.document.findMany({
      where: { kittenId, ...notDeletedPhotoWhere },
      orderBy: { uploadedAt: 'desc' },
    });

    res.json(documents);
  } catch (error) {
    next(error);
  }
}

export async function streamDocumentFile(req, res, next) {
  try {
    const kittenId = Number.parseInt(req.params.kittenId, 10);
    const documentId = Number.parseInt(req.params.id, 10);

    const document = await prisma.document.findFirst({
      where: { id: documentId, kittenId },
    });

    if (!document) {
      return res.status(404).json({ error: 'Document not found' });
    }

    const fileUrl = document.fileUrl || '';
    const fileName = document.fileName || 'document';
    const disposition = `inline; filename*=UTF-8''${encodeURIComponent(fileName)}`;

    if (fileUrl.startsWith('data:')) {
      const match = /^data:([^;,]+);base64,(.+)$/s.exec(fileUrl);
      if (!match) {
        return res.status(404).json({ error: 'File not found' });
      }
      res.setHeader('Content-Type', match[1] || 'application/octet-stream');
      res.setHeader('Content-Disposition', disposition);
      res.setHeader('Cache-Control', 'private, no-store');
      return res.send(Buffer.from(match[2], 'base64'));
    }

    if (isStoredFileUrl(fileUrl)) {
      const absolutePath = resolveStoredFileAbsolutePath(fileUrl);
      if (!absolutePath) {
        return res.status(404).json({ error: 'File not found' });
      }
      const ext = fileUrl.split('.').pop()?.toLowerCase();
      const mimeByExt = {
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        png: 'image/png',
        webp: 'image/webp',
        gif: 'image/gif',
        pdf: 'application/pdf',
      };
      return res.sendFile(absolutePath, {
        headers: {
          'Content-Type': mimeByExt[ext] || 'application/octet-stream',
          'Content-Disposition': disposition,
          'Cache-Control': 'private, no-store',
        },
      }, (err) => {
        if (err && !res.headersSent) {
          res.status(404).json({ error: 'File not found' });
        }
      });
    }

    if (/^https?:\/\//i.test(fileUrl)) {
      const ext = fileUrl.split('.').pop()?.toLowerCase();
      const mimeByExt = {
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        png: 'image/png',
        webp: 'image/webp',
        gif: 'image/gif',
        pdf: 'application/pdf',
      };
      try {
        return await streamRemoteFile(res, fileUrl, {
          contentType: mimeByExt[ext],
          disposition,
        });
      } catch (streamError) {
        return res.status(streamError.status || 502).json({ error: 'File could not be retrieved from storage' });
      }
    }

    return res.status(404).json({ error: 'File not found' });
  } catch (error) {
    next(error);
  }
}

export async function getPhotosByKitten(req, res, next) {
  try {
    const kittenId = Number.parseInt(req.params.kittenId, 10);

    const kitten = await findKitten(kittenId);
    if (!kitten) return res.status(404).json({ error: 'Kitten not found' });

    const [documents, fosterDocuments, deletedDocuments] = await Promise.all([
      prisma.document.findMany({
        where: { kittenId },
        orderBy: photoDocumentOrderBy(),
        select: photoDocumentSelect(),
      }),
      prisma.document.findMany({
        where: { kittenId, ...pendingFosterPhotoWhere() },
        orderBy: { uploadedAt: 'desc' },
        select: fosterDocumentSelect,
      }),
      prisma.document.findMany({
        where: { kittenId, docType: DELETED_PHOTO_DOC_TYPE },
        orderBy: { id: 'desc' },
        select: { id: true, fileName: true, fileUrl: true, uploadedAt: true },
      }),
    ]);

    let photos = documents.filter(isPhotoDocument);

    if (kitten.primaryPhotoUrl && !photos.some((photo) => photo.fileUrl === kitten.primaryPhotoUrl)) {
      photos = [
        {
          id: 'legacy-primary',
          fileName: 'Profile photo',
          fileUrl: kitten.primaryPhotoUrl,
          docType: 'Primary Photo',
          isPrimaryPhoto: true,
          sortOrder: 0,
          uploadedAt: kitten.createdAt,
        },
        ...photos,
      ];
    }

    res.json({
      primaryPhotoUrl: kitten.primaryPhotoUrl,
      photos,
      deletedPhotos: deletedDocuments,
      pendingFosterPhotos: fosterDocuments.filter(isPendingFosterPhoto).map(serializeFosterDocument),
    });
  } catch (error) {
    next(error);
  }
}

export async function uploadDocument(req, res, next) {
  try {
    const kittenId = Number.parseInt(req.params.kittenId, 10);

    const fileCheck = validateUploadedFile(req.file);
    if (!fileCheck.ok) {
      return res.status(fileCheck.status).json({ error: fileCheck.error });
    }

    const kitten = await findKitten(kittenId);
    if (!kitten) return res.status(404).json({ error: 'Kitten not found' });

    const { docType, description } = req.body;
    const fileUrl = await persistKittenFile(kittenId, req.file);

    const document = await prisma.document.create({
      data: {
        kittenId,
        fileName: req.file.originalname,
        fileUrl,
        docType: docType ?? '',
        description: description ?? '',
        kind: 'FILE',
      },
    });

    res.status(201).json(document);
  } catch (error) {
    next(error);
  }
}

export async function uploadPhoto(req, res, next) {
  try {
    const kittenId = Number.parseInt(req.params.kittenId, 10);
    const upload = parseImageUpload(req);

    const fileCheck = validateUploadedFile(upload);
    if (!fileCheck.ok) {
      return res.status(fileCheck.status).json({ error: fileCheck.error });
    }

    if (!upload.mimetype?.startsWith('image/')) {
      return res.status(400).json({ error: 'Only image files are allowed' });
    }

    const kitten = await findKitten(kittenId);
    if (!kitten) return res.status(404).json({ error: 'Kitten not found' });

    const fileUrl = await persistKittenFile(kittenId, upload);
    const setAsPrimary = req.body.setAsPrimary === 'true' || req.body.setAsPrimary === true;
    const [hasPrimaryPhotoDoc, photoCount] = await Promise.all([
      prisma.document.count({ where: { kittenId, isPrimaryPhoto: true } }),
      prisma.document.count({
        where: {
          kittenId,
          OR: [
            { kind: 'PHOTO' },
            { isPrimaryPhoto: true },
            { docType: { in: ['Photo', 'Primary Photo', 'Gallery Photo'] } },
          ],
        },
      }),
    ]);
    const hasPrimary = Boolean(kitten.primaryPhotoUrl) || hasPrimaryPhotoDoc > 0;
    const shouldSetPrimary = setAsPrimary || !hasPrimary;
    const thumbnailUrl = shouldSetPrimary ? await generateThumbnailFromBuffer(upload.buffer) : null;

    const document = await prisma.$transaction(async (tx) => {
      if (shouldSetPrimary) {
        await tx.document.updateMany({
          where: { kittenId },
          data: { isPrimaryPhoto: false },
        });
        await tx.kitten.update({
          where: { id: kittenId },
          data: { primaryPhotoUrl: fileUrl, thumbnailUrl },
        });
      }

      return tx.document.create({
        data: {
          kittenId,
          fileName: upload.originalname,
          fileUrl,
          docType: shouldSetPrimary ? 'Primary Photo' : 'Photo',
          description: req.body.description ?? '',
          kind: 'PHOTO',
          isPrimaryPhoto: shouldSetPrimary,
          sortOrder: photoCount,
        },
        select: photoDocumentSelect(),
      });
    }, PHOTO_TRANSACTION_OPTIONS);

    if (shouldSetPrimary) {
      // Bust cached public kittens list/stats - primaryPhotoUrl just changed
      invalidateCacheByPrefix('public-kittens');
      invalidateCacheByPrefix('public-stats');
    }

    const kittenAfter = await findKitten(kittenId);
    res.status(201).json({ photo: document, primaryPhotoUrl: kittenAfter.primaryPhotoUrl });
  } catch (error) {
    next(error);
  }
}

export async function setPrimaryPhoto(req, res, next) {
  try {
    const kittenId = Number.parseInt(req.params.kittenId, 10);
    const id = Number.parseInt(req.params.id, 10);

    const document = await prisma.document.findFirst({
      where: { id, kittenId },
    });

    if (!document) return res.status(404).json({ error: 'Photo not found' });
    if (!isPhotoDocument(document)) {
      return res.status(400).json({ error: 'Document is not a photo' });
    }

    const thumbnailUrl = await generateThumbnailFromUrl(document.fileUrl);

    await prisma.$transaction(async (tx) => {
      await tx.document.updateMany({
        where: { kittenId, isPrimaryPhoto: true },
        data: { isPrimaryPhoto: false, docType: 'Photo' },
      });

      await tx.document.update({
        where: { id },
        data: { isPrimaryPhoto: true, docType: 'Primary Photo' },
      });

      await tx.kitten.update({
        where: { id: kittenId },
        data: { primaryPhotoUrl: document.fileUrl, thumbnailUrl },
      });
    }, PHOTO_TRANSACTION_OPTIONS);

    // Bust cached public kittens list/stats - primaryPhotoUrl just changed
    invalidateCacheByPrefix('public-kittens');
    invalidateCacheByPrefix('public-stats');

    const kitten = await findKitten(kittenId);
    res.json({ primaryPhotoUrl: kitten.primaryPhotoUrl, photoId: id });
  } catch (error) {
    next(error);
  }
}

// Staff decision on a photo sent through the Foster Portal:
// action=gallery publishes it with the cat's photos, action=private keeps it in
// the Documents tab only.
export async function reviewFosterPhoto(req, res, next) {
  try {
    const kittenId = Number.parseInt(req.params.kittenId, 10);
    const id = Number.parseInt(req.params.id, 10);
    const action = req.body?.action;

    if (action !== 'gallery' && action !== 'private') {
      return res.status(400).json({ error: 'action must be "gallery" or "private"' });
    }

    const document = await prisma.document.findFirst({ where: { id, kittenId } });
    if (!document) return res.status(404).json({ error: 'Photo not found' });
    if (!isPendingFosterPhoto(document)) {
      return res.status(409).json({ error: 'This photo has already been reviewed.' });
    }

    if (action === 'private') {
      await prisma.document.update({
        where: { id },
        data: { docType: PRIVATE_FOSTER_PHOTO_DOC_TYPE },
      });
      return res.json({ id, action });
    }

    if (isHeicDocument(document)) {
      return res.status(400).json({
        error: 'This is a HEIC photo, which most browsers cannot show. Download it from the Documents tab, save it as a JPG, and add it to the gallery.',
      });
    }

    const [kitten, primaryCount, photoCount] = await Promise.all([
      findKitten(kittenId),
      prisma.document.count({ where: { kittenId, isPrimaryPhoto: true } }),
      prisma.document.count({ where: { kittenId, kind: 'PHOTO' } }),
    ]);
    const makePrimary = !kitten.primaryPhotoUrl && primaryCount === 0;
    const thumbnailUrl = makePrimary ? await generateThumbnailFromUrl(document.fileUrl) : null;

    await prisma.$transaction(async (tx) => {
      await tx.document.update({
        where: { id },
        data: {
          kind: 'PHOTO',
          docType: makePrimary ? 'Primary Photo' : 'Photo',
          isPrimaryPhoto: makePrimary,
          sortOrder: photoCount,
        },
      });
      if (makePrimary) {
        await tx.kitten.update({
          where: { id: kittenId },
          data: { primaryPhotoUrl: document.fileUrl, thumbnailUrl },
        });
      }
    }, PHOTO_TRANSACTION_OPTIONS);

    invalidateCacheByPrefix('public-kittens');
    invalidateCacheByPrefix('public-stats');

    res.json({ id, action });
  } catch (error) {
    next(error);
  }
}

// After the profile photo leaves the gallery, promote the next gallery photo
// (or clear the profile photo when none is left).
async function replacePrimaryPhoto(kittenId) {
  // Skip documents (vet records, unreviewed foster uploads) that sort ahead
  // of the remaining photos, or the cat would end up with no profile photo.
  const remaining = await prisma.document.findMany({
    where: { kittenId },
    orderBy: photoDocumentOrderBy(),
    select: photoDocumentSelect(),
  });

  const nextPrimary = remaining.find(isPhotoDocument) || null;
  const nextThumbnailUrl = nextPrimary
    ? await generateThumbnailFromUrl(nextPrimary.fileUrl)
    : null;

  await prisma.$transaction(async (tx) => {
    if (nextPrimary) {
      await tx.document.updateMany({
        where: { kittenId, isPrimaryPhoto: true },
        data: { isPrimaryPhoto: false, docType: 'Photo' },
      });
      await tx.document.update({
        where: { id: nextPrimary.id },
        data: { isPrimaryPhoto: true, docType: 'Primary Photo' },
      });
      await tx.kitten.update({
        where: { id: kittenId },
        data: { primaryPhotoUrl: nextPrimary.fileUrl, thumbnailUrl: nextThumbnailUrl },
      });
    } else {
      await tx.kitten.update({
        where: { id: kittenId },
        data: { primaryPhotoUrl: null, thumbnailUrl: null },
      });
    }
  }, PHOTO_TRANSACTION_OPTIONS);
}

// Gallery photos are moved to "Recently deleted" so a mistaken delete can be
// undone. Anything else, or ?permanent=1, is removed for good with its file.
export async function restorePhoto(req, res, next) {
  try {
    const kittenId = Number.parseInt(req.params.kittenId, 10);
    const id = Number.parseInt(req.params.id, 10);

    const document = await prisma.document.findFirst({ where: { id, kittenId } });
    if (!document || !isDeletedPhoto(document)) {
      return res.status(404).json({ error: 'Deleted photo not found' });
    }

    const [kitten, photoCount] = await Promise.all([
      findKitten(kittenId),
      prisma.document.count({ where: { kittenId, kind: 'PHOTO' } }),
    ]);
    const makePrimary = !kitten?.primaryPhotoUrl;
    const thumbnailUrl = makePrimary ? await generateThumbnailFromUrl(document.fileUrl) : null;

    await prisma.$transaction(async (tx) => {
      await tx.document.update({
        where: { id },
        data: {
          kind: 'PHOTO',
          docType: makePrimary ? 'Primary Photo' : 'Photo',
          isPrimaryPhoto: makePrimary,
          sortOrder: photoCount,
        },
      });
      if (makePrimary) {
        await tx.kitten.update({
          where: { id: kittenId },
          data: { primaryPhotoUrl: document.fileUrl, thumbnailUrl },
        });
      }
    }, PHOTO_TRANSACTION_OPTIONS);

    invalidateCacheByPrefix('public-kittens');
    invalidateCacheByPrefix('public-stats');

    res.json({ id, restored: true });
  } catch (error) {
    next(error);
  }
}

export async function deleteDocument(req, res, next) {
  try {
    const kittenId = Number.parseInt(req.params.kittenId, 10);
    const id = Number.parseInt(req.params.id, 10);
    const permanent = req.query.permanent === '1' || req.query.permanent === 'true';

    const document = await prisma.document.findFirst({
      where: { id, kittenId },
    });

    if (!document) return res.status(404).json({ error: 'Document not found' });

    const kitten = await findKitten(kittenId);
    const wasPrimary = document.isPrimaryPhoto
      || Boolean(kitten?.primaryPhotoUrl && document.fileUrl === kitten.primaryPhotoUrl);
    const softDelete = !permanent && isPhotoDocument(document);

    if (softDelete) {
      await prisma.document.update({
        where: { id },
        data: { kind: 'FILE', docType: DELETED_PHOTO_DOC_TYPE, isPrimaryPhoto: false, sortOrder: 0 },
      });
    } else {
      await prisma.document.delete({ where: { id } });
      await deleteStoredFile(document.fileUrl);
    }

    if (wasPrimary && kitten) {
      await replacePrimaryPhoto(kittenId);
    }

    if (softDelete || wasPrimary) {
      // Bust cached public kittens list/stats - the public gallery changed
      invalidateCacheByPrefix('public-kittens');
      invalidateCacheByPrefix('public-stats');
    }

    if (softDelete) return res.json({ id, deleted: 'recoverable' });
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}
