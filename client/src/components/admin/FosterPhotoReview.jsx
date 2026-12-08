import { useState } from 'react';
import { Link } from 'react-router-dom';
import { getFileUrl, reviewFosterPhoto } from '../../services/api';
import { formatPacificDisplay } from '../../utils/pacificDate';
import { useAuth } from '../../context/AuthContext';

// Photos fosters sent through the portal. Nothing here is public until staff
// choose "Add to gallery".
function FosterPhotoReview({ photos = [], showKitten = false, onReviewed }) {
  const { hasPermission } = useAuth();
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const canManage = hasPermission('documents.manage');

  if (photos.length === 0) return null;

  async function handleReview(photo, action) {
    setBusyId(photo.id);
    setError('');
    try {
      await reviewFosterPhoto(photo.kittenId, photo.id, action);
      await onReviewed?.();
    } catch (err) {
      setError(err.message || 'Could not update the photo.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      {error && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {photos.map((photo) => (
          <div key={photo.id} className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            {photo.isHeic ? (
              <div className="flex aspect-square items-center justify-center bg-slate-100 p-3 text-center text-xs text-slate-500">
                HEIC photo. Open it from the Documents tab.
              </div>
            ) : (
              <a href={getFileUrl(photo.fileUrl)} target="_blank" rel="noreferrer">
                <img
                  src={getFileUrl(photo.fileUrl)}
                  alt={`Sent by ${photo.fosterName}`}
                  loading="lazy"
                  className="aspect-square w-full object-cover"
                />
              </a>
            )}
            <div className="space-y-2 p-2.5">
              <div className="text-xs text-slate-500">
                {showKitten && (
                  <Link to={`/admin/kittens/${photo.kittenId}`} className="block truncate text-sm font-semibold text-slate-900 hover:text-brand">
                    {photo.kittenName}
                  </Link>
                )}
                <p className="truncate">{photo.fosterName} · {formatPacificDisplay(photo.uploadedAt)}</p>
                {photo.description && <p className="mt-1 line-clamp-3 text-slate-700">{photo.description}</p>}
              </div>
              {canManage && (
                <div className="flex flex-wrap gap-1.5">
                  {!photo.isHeic && (
                    <button
                      type="button"
                      disabled={busyId != null}
                      onClick={() => handleReview(photo, 'gallery')}
                      className="rounded-md bg-brand px-2 py-1 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
                    >
                      Add to gallery
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyId != null}
                    onClick={() => handleReview(photo, 'private')}
                    className="rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60"
                  >
                    Keep private
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default FosterPhotoReview;
