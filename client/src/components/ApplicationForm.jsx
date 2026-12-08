import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import HouseholdPetsSection from './HouseholdPetsSection';
import AdoptionApplicationFields, { NOT_LISTED, NO_CATS_NOW } from './AdoptionApplicationFields';
import PhoneInput from './PhoneInput';
import { fetchApplyStatus, submitApplication } from '../services/publicApi';
import { MAX_UPLOAD_BYTES, prepareImageForUpload } from '../utils/prepareImage';
import { CheckCircle2, ImagePlus, Send, X } from 'lucide-react';

const OWN_OR_RENT_OPTIONS = ['', 'Own', 'Rent'];
const FOSTER_EXPERIENCE_OPTIONS = [
  '',
  'None (first-time foster)',
  'Some (I\'ve had cats of my own)',
  'Experienced (I\'ve fostered before)',
  'Advanced (comfortable with bottle babies / medical cases)',
  'Other',
];
const FOSTER_AVAILABILITY_OPTIONS = [
  '',
  'Work from home / home most of the day',
  'Set my own schedule / flexible',
  'Part-time work, partial availability',
  'Full-time work, limited daytime availability',
  'Away for long stretches / very limited',
];
const FOSTER_CAPACITY_OPTIONS = [
  '1 adult cat',
  'Bonded pair (adults)',
  'Senior cat',
  'Mom + kittens (she does most of the work)',
  'Neonate kittens (bottle-feeding every 2 to 4 hours)',
  'Kittens (weaned)',
  'Special needs / medical cats',
];
// CR-106: the same option list backs both "supplies you have" and "supplies
// you need", so a foster's answers line up field for field.
const FOSTER_SUPPLY_OPTIONS = [
  'Crate / dog kennel / catio',
  'Litter',
  'Milk replacement / formula (if bottle-feeding)',
  'Dry food (age-appropriate)',
  'Wet food (age-appropriate)',
  'Bottles & nipples (if bottle-feeding)',
  'Toys',
];
const MEDICATION_EXPERIENCE_OPTIONS = ['Pills', 'Liquid'];
const BOTTLE_FEEDING_OPTIONS = ['', 'Yes', 'No'];

/** Checkbox groups whose value is an array rather than a scalar. */
const MULTI_SELECT_FIELDS = new Set([
  'capacity',
  'suppliesHave',
  'suppliesNeeded',
  'medicationExperience',
]);

const ISOLATION_ROOM_OPTIONS = ['', 'Yes', 'No', 'Not sure'];
const VEHICLE_ACCESS_OPTIONS = ['', 'Yes', 'No', 'Sometimes / shared vehicle'];
const FOSTER_PHOTO_ACCEPT = 'image/jpeg,image/png,image/heic,image/heif,.jpg,.jpeg,.png,.heic,.heif';
const FOSTER_PHOTO_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/heic',
  'image/heif',
]);
const FORM_COPY = {
  Adoption: {
    title: 'Adoption Application',
    subtitle: 'Tell us about yourself and the forever home you can provide.',
    submitLabel: 'Submit Adoption Application',
    successMessage: 'Thank you! Our team will review your adoption application and be in touch soon.',
  },
  Foster: {
    title: 'Foster Application',
    subtitle: 'Tell us about yourself, your home, and your availability to foster.',
    submitLabel: 'Submit Foster Application',
    successMessage: 'Thank you for wanting to foster! We will review your application and contact you.',
  },
};

function getPrefilledKittenInterest(params) {
  return params.get('kitten') || params.get('name') || params.get('kittenId') || params.get('id') || params.get('cat') || '';
}

function getApplyStatusLookup(params) {
  return params.get('cat') || params.get('kittenId') || params.get('kitten') || params.get('id') || params.get('name') || '';
}

function firstSelectedKittenId(selectedCatIds) {
  const ids = Array.isArray(selectedCatIds) ? selectedCatIds : [];
  for (const id of ids) {
    if (id === NOT_LISTED) continue;
    const parsed = Number.parseInt(id, 10);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  return undefined;
}

function adoptionCatChoices(availableKittens, lockedCatId, fallbackName, fallbackStatus) {
  const list = Array.isArray(availableKittens) ? availableKittens : [];
  if (!lockedCatId || list.some((kitten) => String(kitten.id) === String(lockedCatId))) {
    return list;
  }
  return [
    {
      id: lockedCatId,
      name: fallbackName || `Cat #${lockedCatId}`,
      status: fallbackStatus || '',
    },
    ...list,
  ];
}

function kittenNamesFromSelection(selectedCatIds, cats) {
  const ids = Array.isArray(selectedCatIds) ? selectedCatIds : [];
  const labels = ids.map((id) => {
    if (id === NOT_LISTED) return 'Not listed';
    const kitten = cats.find((item) => String(item.id) === String(id));
    return kitten?.name || '';
  }).filter(Boolean);
  return labels.join(', ').slice(0, 200);
}

function ApplicationForm({
  defaultType = 'Adoption',
  lockType = true,
  allowPhotoUpload = false,
  maxPhotos = 3,
  availableKittens = [],
}) {
  const [params] = useSearchParams();
  const prefilledKitten = getPrefilledKittenInterest(params);
  const lockedKitten = Boolean(prefilledKitten);
  const prefilledKittenId = Number.parseInt(params.get('kittenId'), 10) || undefined;
  const applicationType = defaultType === 'Foster' ? 'Foster' : 'Adoption';
  const copy = FORM_COPY[applicationType];
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [photoFiles, setPhotoFiles] = useState([]);
  const [preparingPhotos, setPreparingPhotos] = useState(false);
  const [photoPreviews, setPhotoPreviews] = useState([]);
  const [applyStatus, setApplyStatus] = useState(null);
  const [form, setForm] = useState({
    fullName: '',
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    address: '',
    confirmAge18: false,
    kittenOfInterest: prefilledKitten,
    selectedCatIds: prefilledKittenId ? [String(prefilledKittenId)] : [],
    lockedCatId: prefilledKittenId ? String(prefilledKittenId) : '',
    unlistedCatDescription: '',
    whyThisCat: '',
    bondedPair: '',
    householdMembers: '',
    allergicToCats: '',
    allergyPlan: '',
    primaryCaregiver: '',
    hoursHomeAlone: '',
    travelCare: '',
    unableToCarePlan: '',
    ownOrRent: '',
    landlordContact: '',
    leaseAllowsCats: '',
    ifMovePlan: '',
    hasCurrentPets: '',
    vetContact: '',
    hadPastPets: '',
    pastPetsDetails: '',
    lastVetVisit: '',
    vetContactConsent: false,
    indoorOutdoor: '',
    newCatOutside: '',
    declawing: '',
    litterBoxPlan: '',
    scratchingPlan: '',
    otherPetsConflictPlan: '',
    canCoverVetBill: '',
    agreeHomeCheck: false,
    agreeSpayNeuter: false,
    agreeTruthful: false,
    agreeMayDecline: false,
    currentPets: [],
    experience: '',
    experienceLevel: '',
    experienceOther: '',
    homeType: '',
    availability: '',
    capacity: [],
    maxKittens: '',
    isolationRoom: '',
    vehicleAccess: '',
    unexpectedStopPlan: '',
    suppliesHave: [],
    suppliesNeeded: [],
    medicationExperience: [],
    bottleFeedingExperience: '',
    bottleFeedingAge: '',
    message: '',
  });

  useEffect(() => {
    const lookup = getApplyStatusLookup(params);
    if (applicationType !== 'Adoption' || !lookup) return undefined;
    let cancelled = false;
    fetchApplyStatus(lookup)
      .then((status) => {
        if (!cancelled) setApplyStatus(status);
      })
      .catch(() => {
        if (!cancelled) setApplyStatus(null);
      });
    return () => {
      cancelled = true;
    };
  }, [applicationType, params]);

  useEffect(() => {
    if (applicationType !== 'Adoption' || !lockedKitten) return undefined;
    const idFromQuery = prefilledKittenId ? String(prefilledKittenId) : '';
    const matched = availableKittens.find((kitten) => {
      if (idFromQuery && String(kitten.id) === idFromQuery) return true;
      if (prefilledKitten && kitten.name?.toLowerCase() === String(prefilledKitten).toLowerCase()) return true;
      if (prefilledKitten && String(kitten.id) === String(prefilledKitten)) return true;
      return false;
    });
    const statusId = applyStatus?.kitten?.id ? String(applyStatus.kitten.id) : '';
    const resolvedId = idFromQuery || (matched ? String(matched.id) : '') || statusId;
    if (!resolvedId) return undefined;
    setForm((prev) => {
      if (prev.lockedCatId === resolvedId && (prev.selectedCatIds || []).includes(resolvedId)) {
        return prev;
      }
      const rest = (prev.selectedCatIds || []).filter((item) => item !== resolvedId);
      return {
        ...prev,
        lockedCatId: resolvedId,
        selectedCatIds: [resolvedId, ...rest],
      };
    });
    return undefined;
  }, [applicationType, lockedKitten, prefilledKittenId, prefilledKitten, availableKittens, applyStatus]);

  function toggleCat(id, checked) {
    setForm((prev) => {
      if (!checked && prev.lockedCatId && id === String(prev.lockedCatId)) return prev;
      const current = Array.isArray(prev.selectedCatIds) ? prev.selectedCatIds : [];
      const next = checked
        ? (current.includes(id) ? current : [...current, id])
        : current.filter((item) => item !== id);
      return { ...prev, selectedCatIds: next };
    });
  }

  function handleChange(e) {
    const { name, value, type, checked } = e.target;
    if (type === 'checkbox' && MULTI_SELECT_FIELDS.has(name)) {
      setForm((prev) => {
        const current = prev[name] || [];
        return {
          ...prev,
          [name]: checked
            ? [...current, value]
            : current.filter((item) => item !== value),
        };
      });
      return;
    }
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  useEffect(() => {
    const previews = photoFiles.map((file) => URL.createObjectURL(file));
    setPhotoPreviews(previews);
    return () => previews.forEach((url) => URL.revokeObjectURL(url));
  }, [photoFiles]);

  function isAcceptedPhoto(file) {
    const type = (file.type || '').toLowerCase();
    if (FOSTER_PHOTO_TYPES.has(type)) return true;
    return /\.(jpe?g|png|heic|heif)$/i.test(file.name || '');
  }

  async function handlePhotoChange(e) {
    const selected = Array.from(e.target.files || []);
    e.target.value = '';

    if (selected.length === 0) return;

    const invalid = selected.find((file) => !isAcceptedPhoto(file));
    if (invalid) {
      setError('Photos must be JPG, PNG, or HEIC files.');
      return;
    }

    setPreparingPhotos(true);
    const prepared = [];
    try {
      // One at a time: decoding several full-size photos at once can crash phones.
      for (const file of selected.slice(0, maxPhotos)) {
        prepared.push(await prepareImageForUpload(file));
      }
    } finally {
      setPreparingPhotos(false);
    }

    if (prepared.some((file) => file.size > MAX_UPLOAD_BYTES)) {
      setError('Each photo must be 5MB or smaller.');
      return;
    }

    setPhotoFiles((prev) => {
      const room = Math.max(0, maxPhotos - prev.length);
      const toAdd = prepared.slice(0, room);
      return [...prev, ...toAdd];
    });
    if (photoFiles.length + selected.length > maxPhotos) {
      setError(`You can upload up to ${maxPhotos} photos. Extra files were skipped.`);
    } else {
      setError('');
    }
  }

  function removePhoto(index) {
    setPhotoFiles((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    if (applicationType === 'Foster' && form.capacity.length === 0) {
      setError('Please select at least one foster capacity option.');
      setSubmitting(false);
      return;
    }
    // Home photos are required for foster and adoption when the page enables uploads.
    if (allowPhotoUpload && photoFiles.length < 1) {
      setError(`Please attach at least 1 photo of your home (up to ${maxPhotos}) to submit.`);
      setSubmitting(false);
      return;
    }
    if (applicationType === 'Adoption') {
      if (!form.indoorOutdoor) {
        setError('Please answer whether your cats are allowed outdoors.');
        setSubmitting(false);
        return;
      }
      if (!form.declawing) {
        setError('Please answer the declawing question.');
        setSubmitting(false);
        return;
      }
      if (form.hasCurrentPets === 'Yes' && form.currentPets.length === 0) {
        setError('Please add each of your pets in section 7, Current Pets.');
        setSubmitting(false);
        return;
      }
      if ((form.hasCurrentPets === 'Yes' || form.hadPastPets === 'Yes') && !form.vetContact.trim()) {
        setError('Please enter your vet or clinic name and phone number.');
        setSubmitting(false);
        return;
      }
    }
    try {
      const includesNotListed = (form.selectedCatIds || []).includes(NOT_LISTED);
      const statusKitten = applyStatus?.kitten;
      const lockedName = statusKitten && String(statusKitten.id) === String(form.lockedCatId)
        ? statusKitten.name
        : (prefilledKitten && !/^\d+$/.test(String(prefilledKitten)) ? prefilledKitten : form.kittenOfInterest);
      const cats = adoptionCatChoices(
        availableKittens,
        form.lockedCatId,
        lockedName,
        statusKitten && String(statusKitten.id) === String(form.lockedCatId) ? statusKitten.status : '',
      );
      const adoptionInterest = kittenNamesFromSelection(form.selectedCatIds, cats);
      const payload = applicationType === 'Adoption'
        ? {
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          fullName: `${form.firstName.trim()} ${form.lastName.trim()}`.trim(),
          email: form.email,
          phone: form.phone,
          address: form.address,
          confirmAge18: Boolean(form.confirmAge18),
          kittenOfInterest: adoptionInterest,
          unlistedCatDescription: includesNotListed ? form.unlistedCatDescription.trim() : '',
          whyThisCat: form.whyThisCat,
          bondedPair: form.bondedPair,
          householdMembers: form.householdMembers,
          allergicToCats: form.allergicToCats,
          allergyPlan: form.allergicToCats === 'Yes' ? form.allergyPlan.trim() : '',
          primaryCaregiver: form.primaryCaregiver,
          hoursHomeAlone: form.hoursHomeAlone,
          travelCare: form.travelCare,
          unableToCarePlan: form.unableToCarePlan,
          homeType: form.homeType,
          ownOrRent: form.ownOrRent,
          landlordContact: form.ownOrRent === 'Rent' ? form.landlordContact.trim() : '',
          leaseAllowsCats: form.ownOrRent === 'Rent' ? form.leaseAllowsCats : '',
          ifMovePlan: form.ifMovePlan,
          hasCurrentPets: form.hasCurrentPets,
          lastVetVisit: form.hasCurrentPets === 'Yes' ? form.lastVetVisit : '',
          hadPastPets: form.hadPastPets,
          pastPetsDetails: form.hadPastPets === 'Yes' ? form.pastPetsDetails.trim() : '',
          currentPets: form.hasCurrentPets === 'Yes' ? form.currentPets : [],
          vetContact: form.vetContact.trim(),
          vetContactConsent: Boolean(form.vetContactConsent),
          indoorOutdoor: form.indoorOutdoor,
          newCatOutside: form.indoorOutdoor === NO_CATS_NOW ? form.newCatOutside : '',
          declawing: form.declawing,
          litterBoxPlan: form.litterBoxPlan,
          scratchingPlan: form.scratchingPlan,
          otherPetsConflictPlan: form.otherPetsConflictPlan,
          canCoverVetBill: form.canCoverVetBill,
          agreeHomeCheck: Boolean(form.agreeHomeCheck),
          agreeSpayNeuter: Boolean(form.agreeSpayNeuter),
          agreeTruthful: Boolean(form.agreeTruthful),
          agreeMayDecline: Boolean(form.agreeMayDecline),
          message: form.message,
        }
        : {
          fullName: form.fullName,
          email: form.email,
          phone: form.phone,
          address: form.address,
          kittenOfInterest: form.kittenOfInterest,
          ownOrRent: form.ownOrRent,
          currentPets: form.currentPets,
          message: form.message,
        };

      if (applicationType === 'Foster') {
        payload.experienceLevel = form.experienceLevel === 'Other'
          ? (form.experienceOther.trim() || 'Other')
          : form.experienceLevel;
        payload.homeType = form.homeType;
        payload.availability = form.availability;
        payload.capacity = form.capacity;
        payload.maxKittens = form.maxKittens ? Number.parseInt(form.maxKittens, 10) : 0;
        payload.isolationRoom = form.isolationRoom;
        payload.vehicleAccess = form.vehicleAccess;
        payload.unexpectedStopPlan = form.unexpectedStopPlan;
        payload.suppliesHave = form.suppliesHave;
        payload.suppliesNeeded = form.suppliesNeeded;
        payload.medicationExperience = form.medicationExperience;
        payload.bottleFeedingExperience = form.bottleFeedingExperience;
        // Only meaningful when they answered Yes.
        payload.bottleFeedingAge = form.bottleFeedingExperience === 'Yes'
          ? form.bottleFeedingAge.trim()
          : '';
      }

      await submitApplication(
        applicationType,
        payload,
        allowPhotoUpload ? photoFiles : [],
        applicationType === 'Adoption' ? firstSelectedKittenId(form.selectedCatIds) : prefilledKittenId,
      );
      setSubmitted(true);
    } catch (err) {
      setError(err.message || 'Failed to submit application');
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-20 text-center">
        <div className="flex justify-center mb-6">
          <div className="h-24 w-24 bg-brand/10 rounded-full flex items-center justify-center">
             <CheckCircle2 className="h-12 w-12 text-brand" />
          </div>
        </div>
        <h2 className="text-3xl font-extrabold text-slate-900 mb-4">Application Submitted!</h2>
        <p className="text-lg text-slate-600">{copy.successMessage}</p>
      </div>
    );
  }

  const statusKitten = applyStatus?.kitten;
  const namedPrefill = prefilledKitten && !/^\d+$/.test(String(prefilledKitten)) ? prefilledKitten : '';
  const lockedFallbackName = statusKitten && String(statusKitten.id) === String(form.lockedCatId)
    ? statusKitten.name
    : namedPrefill;
  const adoptionKittens = adoptionCatChoices(
    availableKittens,
    form.lockedCatId,
    lockedFallbackName,
    statusKitten && String(statusKitten.id) === String(form.lockedCatId) ? statusKitten.status : '',
  );

  return (
    <div className="mx-auto max-w-4xl px-6 py-12 lg:px-8">
      
      {error && <div className="mb-8 rounded-xl bg-red-50 border border-red-200 px-6 py-4 text-sm font-medium text-red-800">{error}</div>}
      {applyStatus && applyStatus.available === false && applyStatus.reason === 'found_a_home' && (
        <div className="mb-8 rounded-xl border border-amber-200 bg-amber-50 px-6 py-4 text-sm text-amber-900">
          <p className="font-semibold">{applyStatus.message || 'This cat has found a home, here are similar cats'}</p>
          {Array.isArray(applyStatus.similar) && applyStatus.similar.length > 0 && (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {applyStatus.similar.map((kitten) => (
                <li key={kitten.id}>
                  <a className="font-medium text-brand hover:underline" href={`/kittens/${kitten.id}`}>
                    {kitten.name}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="rounded-3xl border border-brand/20 bg-white p-5 shadow-sm sm:p-8 lg:p-12">
        
        {/* Form Header */}
        <div className="mb-10 pb-8 border-b border-slate-100">
           <h2 className="text-2xl font-bold text-brand">{copy.title} Details</h2>
           <p className="mt-2 text-slate-600">Please fill out all required fields marked with an asterisk (*).</p>
        </div>

        {!lockType && (
          <div className="mb-8 rounded-xl bg-brand/5 px-5 py-4 text-sm text-slate-700 border border-brand/10">
            Application type: <span className="font-bold text-brand">{applicationType}</span>
          </div>
        )}

        {applicationType === 'Adoption' && (
          <>
            <h3 className="text-lg font-bold text-slate-900 mb-6 flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand/10 text-brand text-xs">1</span>
              About you
            </h3>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 mb-10">
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-800">First Name *</span>
                <input name="firstName" value={form.firstName} onChange={handleChange} required className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm focus:border-brand focus:ring-brand" />
              </label>
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-800">Last Name *</span>
                <input name="lastName" value={form.lastName} onChange={handleChange} required className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm focus:border-brand focus:ring-brand" />
              </label>
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-800">Email *</span>
                <input type="email" name="email" value={form.email} onChange={handleChange} required className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm focus:border-brand focus:ring-brand" />
              </label>
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-800">Phone *</span>
                <PhoneInput
                  value={form.phone}
                  onChange={(phone) => setForm((prev) => ({ ...prev, phone }))}
                  required
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-2 block text-sm font-semibold text-slate-800">Full Address *</span>
                <input name="address" value={form.address} onChange={handleChange} required className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm focus:border-brand focus:ring-brand" />
              </label>
              <label className="flex items-start gap-2 text-sm text-slate-800 sm:col-span-2">
                <input
                  type="checkbox"
                  name="confirmAge18"
                  checked={Boolean(form.confirmAge18)}
                  onChange={(e) => handleChange({ target: { name: 'confirmAge18', value: e.target.checked } })}
                  required
                  className="mt-1"
                />
                <span>I am 18 years of age or older *</span>
              </label>
            </div>
            <AdoptionApplicationFields
              form={form}
              onChange={handleChange}
              onToggleCat={toggleCat}
              availableKittens={adoptionKittens}
              lockedKitten={Boolean(form.lockedCatId)}
            />

            <h3 className="text-lg font-bold text-slate-900 mb-6 flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand/10 text-brand text-xs">7</span>
              Current Pets
            </h3>
            <div className="mb-10 rounded-2xl border border-slate-100 bg-slate-50 p-6">
              {form.hasCurrentPets === 'No' ? (
                <p className="text-sm text-slate-600">You told us you don&apos;t have pets right now, so there&apos;s nothing to add here.</p>
              ) : (
                <HouseholdPetsSection
                  detailed
                  pets={form.currentPets}
                  onChange={(currentPets) => setForm((prev) => ({
                    ...prev,
                    currentPets,
                    hasCurrentPets: currentPets.length > 0 ? 'Yes' : prev.hasCurrentPets,
                  }))}
                />
              )}
            </div>

            <h3 className="text-lg font-bold text-slate-900 mb-6 flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand/10 text-brand text-xs">8</span>
              Additional Information
            </h3>
            <div className="mb-10">
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-800">Message (Optional)</span>
                <textarea
                  name="message"
                  value={form.message}
                  onChange={handleChange}
                  rows={5}
                  placeholder="Anything else we should know?"
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm focus:border-brand focus:ring-brand"
                />
              </label>
            </div>
          </>
        )}

        {applicationType === 'Foster' && (
          <>
        {/* Section: Applicant Information */}
        <h3 className="text-lg font-bold text-slate-900 mb-6 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand/10 text-brand text-xs">1</span>
          Applicant Information
        </h3>
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 mb-10">
          <label className="block sm:col-span-2">
            <span className="mb-2 block text-sm font-semibold text-slate-800">Full Name *</span>
            <input name="fullName" value={form.fullName} onChange={handleChange} required className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm focus:border-brand focus:ring-brand" />
          </label>
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-slate-800">Email *</span>
            <input type="email" name="email" value={form.email} onChange={handleChange} required className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm focus:border-brand focus:ring-brand" />
          </label>
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-slate-800">Phone *</span>
            <PhoneInput
              value={form.phone}
              onChange={(phone) => setForm((prev) => ({ ...prev, phone }))}
              required
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-2 block text-sm font-semibold text-slate-800">Full Address *</span>
            <input name="address" value={form.address} onChange={handleChange} required className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm focus:border-brand focus:ring-brand" />
          </label>
        </div>

        {/* Section: Household & Preferences */}
        <h3 className="text-lg font-bold text-slate-900 mb-6 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand/10 text-brand text-xs">2</span>
          Household & Preferences
        </h3>
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 mb-10">
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-slate-800">Own or Rent *</span>
            <select name="ownOrRent" value={form.ownOrRent} onChange={handleChange} required className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm bg-white focus:border-brand focus:ring-brand">
              <option value="" disabled>Select an option</option>
              {OWN_OR_RENT_OPTIONS.filter(Boolean).map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          </label>
          
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-slate-800">Kitten of interest</span>
            <input
              name="kittenOfInterest"
              value={form.kittenOfInterest}
              onChange={handleChange}
              disabled={lockedKitten}
              placeholder="Specific kitten (optional)"
              className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm disabled:bg-slate-50 disabled:text-slate-500 focus:border-brand focus:ring-brand"
            />
            {lockedKitten && (
              <p className="mt-2 text-xs font-medium text-brand">✓ Pre-filled from the kitten profile</p>
            )}
          </label>

              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-800">Experience Level *</span>
                <select
                  name="experienceLevel"
                  value={form.experienceLevel}
                  onChange={handleChange}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm focus:border-brand focus:ring-brand"
                >
                  <option value="" disabled>Select your experience level</option>
                  {FOSTER_EXPERIENCE_OPTIONS.filter(Boolean).map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </label>
              {form.experienceLevel === 'Other' && (
                <label className="block sm:col-span-2">
                  <span className="mb-2 block text-sm font-semibold text-slate-800">Describe your experience *</span>
                  <input
                    name="experienceOther"
                    value={form.experienceOther}
                    onChange={handleChange}
                    required
                    placeholder="Tell us about your fostering or cat experience"
                    className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm focus:border-brand focus:ring-brand"
                  />
                </label>
              )}
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-800">Home Type *</span>
                <input name="homeType" value={form.homeType} onChange={handleChange} required placeholder="e.g., Apartment, House with yard" className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm focus:border-brand focus:ring-brand" />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-2 block text-sm font-semibold text-slate-800">Availability *</span>
                <select
                  name="availability"
                  value={form.availability}
                  onChange={handleChange}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm focus:border-brand focus:ring-brand"
                >
                  <option value="" disabled>Select your availability</option>
                  {FOSTER_AVAILABILITY_OPTIONS.filter(Boolean).map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </label>
              <fieldset className="block sm:col-span-2">
                <legend className="mb-2 block text-sm font-semibold text-slate-800">Capacity *</legend>
                <p className="mb-3 text-xs text-slate-500">Select all foster types you can accommodate.</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {FOSTER_CAPACITY_OPTIONS.map((option) => (
                    <label key={option} className="flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
                      <input
                        type="checkbox"
                        name="capacity"
                        value={option}
                        checked={form.capacity.includes(option)}
                        onChange={handleChange}
                        className="mt-1"
                      />
                      <span>{option}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset className="block sm:col-span-2">
                <legend className="mb-2 block text-sm font-semibold text-slate-800">What supplies do you have?</legend>
                <p className="mb-3 text-xs text-slate-500">Select everything you already have on hand.</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {FOSTER_SUPPLY_OPTIONS.map((option) => (
                    <label key={option} className="flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
                      <input
                        type="checkbox"
                        name="suppliesHave"
                        value={option}
                        checked={form.suppliesHave.includes(option)}
                        onChange={handleChange}
                        className="mt-1"
                      />
                      <span>{option}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset className="block sm:col-span-2">
                <legend className="mb-2 block text-sm font-semibold text-slate-800">What supplies do you need?</legend>
                <p className="mb-3 text-xs text-slate-500">Select everything you would need us to provide.</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {FOSTER_SUPPLY_OPTIONS.map((option) => (
                    <label key={option} className="flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
                      <input
                        type="checkbox"
                        name="suppliesNeeded"
                        value={option}
                        checked={form.suppliesNeeded.includes(option)}
                        onChange={handleChange}
                        className="mt-1"
                      />
                      <span>{option}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset className="block sm:col-span-2">
                <legend className="mb-2 block text-sm font-semibold text-slate-800">
                  Have you ever administered medications to cats?
                </legend>
                <p className="mb-3 text-xs text-slate-500">Select all that apply.</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {MEDICATION_EXPERIENCE_OPTIONS.map((option) => (
                    <label key={option} className="flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
                      <input
                        type="checkbox"
                        name="medicationExperience"
                        value={option}
                        checked={form.medicationExperience.includes(option)}
                        onChange={handleChange}
                        className="mt-1"
                      />
                      <span>{option}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-800">Bottle-feeding experience?</span>
                <select
                  name="bottleFeedingExperience"
                  value={form.bottleFeedingExperience}
                  onChange={handleChange}
                  className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm focus:border-brand focus:ring-brand"
                >
                  <option value="">Select an option</option>
                  {BOTTLE_FEEDING_OPTIONS.filter(Boolean).map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </label>
              {form.bottleFeedingExperience === 'Yes' && (
                <label className="block">
                  <span className="mb-2 block text-sm font-semibold text-slate-800">What age?</span>
                  <input
                    name="bottleFeedingAge"
                    value={form.bottleFeedingAge}
                    onChange={handleChange}
                    placeholder="e.g. 2 to 4 weeks old"
                    className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm focus:border-brand focus:ring-brand"
                  />
                </label>
              )}

              <label className="block sm:col-span-2">
                <span className="mb-2 block text-sm font-semibold text-slate-800">How many cats/kittens can you foster at once? *</span>
                <input
                  type="number"
                  name="maxKittens"
                  min="1"
                  max="20"
                  value={form.maxKittens}
                  onChange={handleChange}
                  required
                  placeholder="e.g. 2"
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm focus:border-brand focus:ring-brand"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-2 block text-sm font-semibold text-slate-800">
                  Do you have a separate room where a new foster cat can be isolated from your other animals? *
                </span>
                <select
                  name="isolationRoom"
                  value={form.isolationRoom}
                  onChange={handleChange}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm focus:border-brand focus:ring-brand"
                >
                  <option value="" disabled>Select an option</option>
                  {ISOLATION_ROOM_OPTIONS.filter(Boolean).map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-2 block text-sm font-semibold text-slate-800">Do you have access to a vehicle? *</span>
                <p className="mb-2 text-xs leading-relaxed text-slate-500">
                  Fosters transport cats to vet appointments, spay/neuter surgeries, and adoption events. Reliable transportation helps, and we can sometimes assist with rides.
                </p>
                <select
                  name="vehicleAccess"
                  value={form.vehicleAccess}
                  onChange={handleChange}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm focus:border-brand focus:ring-brand"
                >
                  <option value="" disabled>Select an option</option>
                  {VEHICLE_ACCESS_OPTIONS.filter(Boolean).map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-2 block text-sm font-semibold text-slate-800">
                  What would you do if you needed to stop fostering unexpectedly? *
                </span>
                <textarea
                  name="unexpectedStopPlan"
                  value={form.unexpectedStopPlan}
                  onChange={handleChange}
                  required
                  rows={3}
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm focus:border-brand focus:ring-brand"
                />
              </label>
        </div>

        <h3 className="text-lg font-bold text-slate-900 mb-6 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand/10 text-brand text-xs">3</span>
          Current Pets
        </h3>
        <div className="mb-10 bg-slate-50 rounded-2xl p-6 border border-slate-100">
           <HouseholdPetsSection
             pets={form.currentPets}
             onChange={(currentPets) => setForm((prev) => ({ ...prev, currentPets }))}
           />
        </div>
        
        {/* Section: Additional Message */}
        <h3 className="text-lg font-bold text-slate-900 mb-6 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand/10 text-brand text-xs">4</span>
          Additional Information
        </h3>
        <div className="mb-10">
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-slate-800">Message (Optional)</span>
            <textarea name="message" value={form.message} onChange={handleChange} rows={5} placeholder="Anything else we should know?" className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm focus:border-brand focus:ring-brand" />
          </label>
        </div>
          </>
        )}

        {allowPhotoUpload && (
          <>
            <h3 className="text-lg font-bold text-slate-900 mb-6 flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand/10 text-brand text-xs">
                {applicationType === 'Adoption' ? '9' : '5'}
              </span>
              Home Photos
            </h3>
            <div className="mb-10 rounded-2xl border-2 border-dashed border-brand/30 bg-brand/5 p-4 sm:p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Home photos <span className="font-medium text-red-600">(required, 1–{maxPhotos})</span>
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    {applicationType === 'Adoption'
                      ? `JPG, PNG, or HEIC — your home or the space the cat will live in. Please attach at least 1 photo (up to ${maxPhotos}) to submit.`
                      : `JPG, PNG, or HEIC — foster space, supplies, or a safe room. Please attach at least 1 photo (up to ${maxPhotos}) to submit.`}
                  </p>
                </div>
                <label className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-brand-dark sm:w-auto">
                  <ImagePlus className="h-4 w-4" />
                  {preparingPhotos ? 'Preparing photos...' : photoFiles.length >= maxPhotos ? 'Photos added' : 'Add Photos'}
                  <input
                    type="file"
                    accept={FOSTER_PHOTO_ACCEPT}
                    multiple
                    disabled={preparingPhotos || photoFiles.length >= maxPhotos}
                    onChange={handlePhotoChange}
                    className="sr-only"
                  />
                </label>
              </div>

              <div className="mt-5 grid grid-cols-3 gap-2 sm:gap-3">
                {Array.from({ length: maxPhotos }).map((_, index) => {
                  const preview = photoPreviews[index];
                  return (
                    <div
                      key={index}
                      className="relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-white"
                    >
                      {preview ? (
                        <>
                          <img src={preview} alt={`Upload preview ${index + 1}`} className="h-full w-full object-cover" />
                          <button
                            type="button"
                            onClick={() => removePhoto(index)}
                            className="absolute right-2 top-2 rounded-full bg-white/95 p-1 text-slate-600 shadow hover:text-red-600"
                            aria-label={`Remove photo ${index + 1}`}
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </>
                      ) : (
                        <div className="flex h-full flex-col items-center justify-center px-2 text-center text-xs text-slate-400">
                          <ImagePlus className="mb-2 h-6 w-6" />
                          Photo {index + 1}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <p className={`mt-3 text-xs font-medium ${photoFiles.length === 0 ? 'text-red-600' : 'text-slate-500'}`}>
                {photoFiles.length}/{maxPhotos} photos selected
                {photoFiles.length === 0 ? ' — at least 1 is required' : ''}
              </p>
            </div>
          </>
        )}

        {/* Submit Button */}
        <div className="pt-8 border-t border-slate-100 flex justify-stretch sm:justify-end">
          <button
            type="submit"
            disabled={submitting || preparingPhotos}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-8 py-4 text-sm font-bold text-white shadow-md hover:bg-brand-dark transition-colors disabled:opacity-60 disabled:cursor-not-allowed sm:w-auto sm:px-10"
          >
            {submitting ? 'Submitting Application...' : copy.submitLabel}
            {!submitting && <Send className="h-4 w-4" />}
          </button>
        </div>
      </form>
    </div>
  );
}

export default ApplicationForm;
