import prisma from '../lib/prisma.js';
import { notDeletedPhotoWhere } from '../utils/photoDocuments.js';
import {
  fosterDocumentSelect,
  isFosterLoggedWeight,
  isPendingFosterPhoto,
  ownedKittenRelationWhere,
  pendingFosterPhotoWhere,
  serializeFosterDocument,
} from '../utils/fosterSubmissions.js';

const RECENT_DAYS = 30;
const PENDING_LIMIT = 24;
const RECENT_LIMIT = 15;

// Dashboard "Foster updates": photos waiting for review, plus weights and other
// files fosters sent through the portal in the last 30 days.
export async function getFosterUpdates(req, res, next) {
  try {
    const kittenScope = ownedKittenRelationWhere(req);
    const since = new Date(Date.now() - RECENT_DAYS * 24 * 60 * 60 * 1000);
    const canSeeWeights = (req.permissions || []).includes('medical.view');

    const [pendingRows, documents, weights] = await Promise.all([
      prisma.document.findMany({
        where: { ...pendingFosterPhotoWhere(), ...kittenScope },
        orderBy: { uploadedAt: 'desc' },
        select: fosterDocumentSelect,
      }),
      prisma.document.findMany({
        where: { submittedByFosterId: { not: null }, uploadedAt: { gte: since }, ...notDeletedPhotoWhere, ...kittenScope },
        orderBy: { uploadedAt: 'desc' },
        take: RECENT_LIMIT * 4,
        select: fosterDocumentSelect,
      }),
      canSeeWeights
        ? prisma.weightLog.findMany({
            where: { loggedBy: { contains: '(foster #' }, date: { gte: since }, ...kittenScope },
            orderBy: { date: 'desc' },
            take: RECENT_LIMIT,
            select: {
              id: true,
              date: true,
              weightGrams: true,
              loggedBy: true,
              notes: true,
              kitten: { select: { id: true, name: true } },
            },
          })
        : [],
    ]);

    const pending = pendingRows.filter(isPendingFosterPhoto);
    const recent = [
      ...weights.filter(isFosterLoggedWeight).map((log) => ({
        key: `weight-${log.id}`,
        type: 'weight',
        kittenId: log.kitten.id,
        kittenName: log.kitten.name,
        fosterName: log.loggedBy.replace(/\s*\(foster #\d+\)$/, ''),
        weightGrams: log.weightGrams,
        detail: log.notes,
        date: log.date,
      })),
      ...documents.filter((document) => !isPendingFosterPhoto(document)).map((document) => ({
        key: `document-${document.id}`,
        type: 'document',
        kittenId: document.kitten.id,
        kittenName: document.kitten.name,
        fosterName: document.submittedByFoster?.name || 'Foster',
        docType: document.docType || 'Document',
        detail: document.description,
        date: document.uploadedAt,
      })),
    ]
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .slice(0, RECENT_LIMIT);

    res.json({
      pendingPhotoCount: pending.length,
      pendingPhotos: pending.slice(0, PENDING_LIMIT).map(serializeFosterDocument),
      recent,
    });
  } catch (error) {
    next(error);
  }
}
