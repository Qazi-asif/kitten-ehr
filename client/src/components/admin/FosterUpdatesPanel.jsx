import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchFosterUpdates } from '../../services/dashboardApi';
import { formatPacificDisplay } from '../../utils/pacificDate';
import { useAuth } from '../../context/AuthContext';
import FosterPhotoReview from './FosterPhotoReview';

function FosterUpdatesPanel() {
  const { hasPermission } = useAuth();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const canView = hasPermission('documents.view');

  const load = useCallback(async () => {
    try {
      setData(await fetchFosterUpdates());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    if (canView) load();
  }, [canView, load]);

  if (!canView) return null;

  const pendingPhotos = data?.pendingPhotos ?? [];
  const recent = data?.recent ?? [];
  const pendingCount = data?.pendingPhotoCount ?? 0;

  return (
    <div className="rounded-xl border border-slate-100 bg-white p-5 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
      <h2 className="text-base font-bold text-slate-900">Foster Updates</h2>
      {failed ? (
        <p className="mt-3 text-sm text-red-700">Foster updates could not be loaded. Refresh to try again.</p>
      ) : !data ? (
        <p className="mt-3 text-sm text-slate-500">Loading…</p>
      ) : pendingPhotos.length === 0 && recent.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">
          No foster updates in the last 30 days. Photos and weights sent through the foster portal appear here.
        </p>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-6 xl:grid-cols-3">
          <section className="xl:col-span-2">
            <h3 className="mb-3 text-sm font-semibold text-slate-700">
              Photos to review ({pendingCount})
              {pendingCount > pendingPhotos.length && (
                <span className="font-normal text-slate-500"> · showing the newest {pendingPhotos.length}</span>
              )}
            </h3>
            {pendingPhotos.length === 0
              ? <p className="text-sm text-slate-500">All foster photos are reviewed.</p>
              : <FosterPhotoReview photos={pendingPhotos} showKitten onReviewed={load} />}
          </section>
          <section>
            <h3 className="mb-3 text-sm font-semibold text-slate-700">Recent weights and files</h3>
            {recent.length === 0 ? (
              <p className="text-sm text-slate-500">Nothing in the last 30 days.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {recent.map((item) => (
                  <li key={item.key} className="py-2 text-sm">
                    <Link to={`/admin/kittens/${item.kittenId}`} className="font-semibold text-slate-900 hover:text-brand">
                      {item.kittenName}
                    </Link>
                    <span className="text-slate-700">
                      {' · '}
                      {item.type === 'weight' ? `${Math.round(item.weightGrams)} g` : item.docType}
                    </span>
                    <p className="text-xs text-slate-500">{item.fosterName} · {formatPacificDisplay(item.date)}</p>
                    {item.detail && <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{item.detail}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default FosterUpdatesPanel;
