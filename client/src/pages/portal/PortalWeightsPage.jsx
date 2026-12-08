import { useCallback, useEffect, useState } from 'react';
import { Scale } from 'lucide-react';
import PortalNav from '../../components/portal/PortalNav';
import { createMyKittenWeight, fetchMyKittenWeights, fetchMyPlacements } from '../../services/portalDataApi';
import { formatPacificDisplay, toPacificDateTimeLocal } from '../../utils/pacificDate.js';

const GRAMS_PER_UNIT = { g: 1, oz: 28.3495, lb: 453.592 };
const inputClass = 'w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20';

function formatWeight(grams) {
  const value = Number(grams || 0);
  return `${Math.round(value)} g (${(value / GRAMS_PER_UNIT.lb).toFixed(2)} lb)`;
}

function PortalWeightsPage() {
  const [kittens, setKittens] = useState([]);
  const [kittenId, setKittenId] = useState('');
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [weight, setWeight] = useState('');
  const [unit, setUnit] = useState('g');
  const [date, setDate] = useState(() => toPacificDateTimeLocal(new Date()));
  const [notes, setNotes] = useState('');

  useEffect(() => {
    fetchMyPlacements()
      .then((placements) => {
        const current = (Array.isArray(placements) ? placements : [])
          .filter((p) => !p.dischargeDate && p.kitten)
          .map((p) => p.kitten);
        setKittens(current);
        setKittenId(current[0] ? String(current[0].id) : '');
      })
      .catch((err) => setError(err.message || 'Failed to load your kittens.'))
      .finally(() => setLoading(false));
  }, []);

  const loadLogs = useCallback(async (id) => fetchMyKittenWeights(id), []);

  useEffect(() => {
    if (!kittenId) return undefined;
    let cancelled = false;
    setLogs([]);
    loadLogs(kittenId)
      .then((data) => { if (!cancelled) setLogs(data); })
      .catch((err) => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [kittenId, loadLogs]);

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const weightGrams = Number.parseFloat(weight) * GRAMS_PER_UNIT[unit];
      const saved = await createMyKittenWeight(kittenId, { weightGrams, date, notes });
      setSuccess(`Saved: ${formatWeight(saved.weightGrams)}.`);
      setWeight('');
      setNotes('');
      setDate(toPacificDateTimeLocal(new Date()));
      setLogs(await loadLogs(kittenId));
    } catch (err) {
      setError(err.message || 'Failed to save the weight.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-brand-muted">
      <PortalNav />

      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <h1 className="text-2xl font-bold text-slate-900">Weights</h1>
        <p className="mt-1 text-sm text-slate-500">Log weigh-ins for kittens currently in your care.</p>

        {error && <div className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        {success && (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {success}
          </div>
        )}

        {loading ? (
          <p className="mt-6 text-sm text-slate-500">Loading...</p>
        ) : kittens.length === 0 ? (
          <p className="mt-6 text-sm text-slate-500">You don&apos;t have any kittens currently placed with you.</p>
        ) : (
          <div className="mt-6 space-y-6">
            <form onSubmit={handleSubmit} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
              <label className="block max-w-xs">
                <span className="mb-1 block text-sm font-medium text-slate-700">Kitten</span>
                <select
                  value={kittenId}
                  onChange={(e) => { setKittenId(e.target.value); setSuccess(''); setError(''); }}
                  disabled={saving}
                  className={inputClass}
                >
                  {kittens.map((kitten) => (
                    <option key={kitten.id} value={kitten.id}>{kitten.name}</option>
                  ))}
                </select>
              </label>
              <div className="grid max-w-xl grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex gap-2">
                  <label className="block min-w-0 flex-1">
                    <span className="mb-1 block text-sm font-medium text-slate-700">Weight</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      required
                      value={weight}
                      onChange={(e) => setWeight(e.target.value)}
                      className={inputClass}
                    />
                  </label>
                  <label className="block w-24">
                    <span className="mb-1 block text-sm font-medium text-slate-700">Unit</span>
                    <select value={unit} onChange={(e) => setUnit(e.target.value)} className={inputClass}>
                      <option value="g">g</option>
                      <option value="oz">oz</option>
                      <option value="lb">lb</option>
                    </select>
                  </label>
                </div>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-slate-700">Date and time (Pacific)</span>
                  <input type="datetime-local" required value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
                </label>
              </div>
              <label className="block max-w-xl">
                <span className="mb-1 block text-sm font-medium text-slate-700">Notes (optional)</span>
                <input type="text" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
              </label>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
              >
                <Scale className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save weight'}
              </button>
            </form>

            <section>
              <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Weights You Logged</h2>
              {logs.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">No weights logged yet.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {logs.map((log) => (
                    <li key={log.id} className="rounded-lg border border-slate-200 bg-white p-3">
                      <p className="text-sm font-semibold text-slate-900">{formatWeight(log.weightGrams)}</p>
                      <p className="text-xs text-slate-500">
                        {formatPacificDisplay(log.date, { withTime: true })}
                        {log.notes ? ` · ${log.notes}` : ''}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

export default PortalWeightsPage;
