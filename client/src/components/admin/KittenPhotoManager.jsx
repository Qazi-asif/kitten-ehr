import { useEffect, useState } from 'react';
import { Camera, Star, Trash2, Upload } from 'lucide-react';
import KittenPhoto from '../KittenPhoto';
import { getFileUrl } from '../../services/api';

function KittenPhotoManager({
  kitten,
  photos = [],
  editMode = false,
  uploading = false,
  onUploadFiles,
  onSetPrimary,
  onDeletePhoto,
  deletedPhotos = [],
  onRestorePhoto,
  onDeletePhotoForever,
}) {
  const galleryPhotos = photos.length > 0 ? photos : [];
  // Deleting is permanent, so it takes a second, deliberate tap on a separate
  // "Delete" button. Re-ordering after "Set Profile" can then never turn a
  // repeated tap into a delete.
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const [confirmForeverId, setConfirmForeverId] = useState(null);

  useEffect(() => {
    setConfirmDeleteId(null);
    setConfirmForeverId(null);
  }, [photos, deletedPhotos]);

  return (
    <div className="space-y-4">
      <div className="max-w-sm overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
        <KittenPhoto kitten={kitten} allowFallback className="aspect-square w-full" />
        {editMode && (
          <div className="border-t border-slate-200 bg-white px-4 py-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
              <Upload className="h-4 w-4" />
              {uploading ? 'Uploading...' : 'Add Photos'}
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={uploading}
                onChange={(event) => {
                  const files = Array.from(event.target.files || []);
                  if (files.length > 0) onUploadFiles?.(files);
                  event.target.value = '';
                }}
                className="sr-only"
              />
            </label>
            <p className="mt-2 text-xs text-slate-500">
              Upload one or more photos. Choose which image is the public profile photo below.
            </p>
          </div>
        )}
      </div>

      {galleryPhotos.length > 0 ? (
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Photo Gallery ({galleryPhotos.length})
            </h3>
            {!editMode && (
              <span className="text-xs text-slate-400">Shown on website and social posts</span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {galleryPhotos.map((photo) => {
              const isPrimary =
                photo.isPrimaryPhoto || photo.fileUrl === kitten?.primaryPhotoUrl;
              return (
                <div
                  key={photo.id}
                  className={`group relative overflow-hidden rounded-lg border ${
                    isPrimary ? 'border-brand ring-2 ring-brand/30' : 'border-slate-200'
                  }`}
                >
                  <img
                    src={getFileUrl(photo.fileUrl)}
                    alt=""
                    className="aspect-square w-full object-cover"
                  />
                  {isPrimary && (
                    <span className="absolute left-1 top-1 inline-flex items-center gap-0.5 rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                      <Star className="h-3 w-3 fill-white" />
                      Profile
                    </span>
                  )}
                  {editMode && photo.id !== 'primary' && photo.id !== 'legacy-primary' && (
                    confirmDeleteId === photo.id ? (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/75 p-2 text-center">
                        <p className="text-xs font-semibold text-white">Delete this photo? You can restore it under Recently deleted.</p>
                        <div className="flex w-full gap-1.5">
                          <button
                            type="button"
                            disabled={uploading}
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-9 flex-1 rounded bg-white px-2 text-xs font-semibold text-slate-800"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={uploading}
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onDeletePhoto?.(photo.id);
                            }}
                            className="min-h-9 flex-1 rounded bg-red-600 px-2 text-xs font-semibold text-white disabled:opacity-60"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => setConfirmDeleteId(photo.id)}
                          className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-red-600 disabled:opacity-60"
                          title="Delete photo"
                          aria-label="Delete photo"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                        {!isPrimary && (
                          <button
                            type="button"
                            disabled={uploading}
                            onClick={() => onSetPrimary?.(photo.id)}
                            className="absolute inset-x-1 bottom-1 min-h-8 rounded bg-white/95 px-1 text-xs font-semibold text-slate-800 shadow hover:bg-white disabled:opacity-60"
                          >
                            {uploading ? 'Saving...' : 'Set Profile'}
                          </button>
                        )}
                      </>
                    )
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        !editMode && (
            <div className="flex items-center gap-2 rounded-lg border border-dashed border-slate-200 px-4 py-3 text-sm text-slate-500">
            <Camera className="h-4 w-4 shrink-0" />
            No gallery photos yet. Click Edit to add photos.
          </div>
        )
      )}
      {editMode && deletedPhotos.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Recently deleted ({deletedPhotos.length})
          </h3>
          <p className="mb-2 mt-1 text-xs text-slate-500">
            Not shown on the website. Restore a photo to put it back in the gallery.
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {deletedPhotos.map((photo) => (
              <div key={photo.id} className="relative overflow-hidden rounded-lg border border-slate-200 bg-white">
                <img src={getFileUrl(photo.fileUrl)} alt="" className="aspect-square w-full object-cover opacity-60" />
                {confirmForeverId === photo.id ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/75 p-2 text-center">
                    <p className="text-xs font-semibold text-white">Delete forever? This can&apos;t be undone.</p>
                    <div className="flex w-full gap-1.5">
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => setConfirmForeverId(null)}
                        className="min-h-9 flex-1 rounded bg-white px-2 text-xs font-semibold text-slate-800"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => {
                          setConfirmForeverId(null);
                          onDeletePhotoForever?.(photo.id);
                        }}
                        className="min-h-9 flex-1 rounded bg-red-600 px-2 text-xs font-semibold text-white disabled:opacity-60"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="absolute inset-x-1 bottom-1 flex gap-1">
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => onRestorePhoto?.(photo.id)}
                      className="min-h-8 flex-1 rounded bg-brand px-1 text-xs font-semibold text-white shadow hover:bg-brand-dark disabled:opacity-60"
                    >
                      Restore
                    </button>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => setConfirmForeverId(photo.id)}
                      className="flex h-8 w-8 items-center justify-center rounded bg-white/95 text-red-600 shadow disabled:opacity-60"
                      title="Delete forever"
                      aria-label="Delete forever"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default KittenPhotoManager;
