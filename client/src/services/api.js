import { authFetch } from './authApi';
import { MAX_UPLOAD_BYTES, prepareImageForUpload } from '../utils/prepareImage';

const API_BASE = '/api';
const SERVER_BASE = '';

export async function adminFetch(path, options = {}) {
  return authFetch(path, options);
}

async function readApiError(response, fallback) {
  try {
    const data = await response.json();
    return data.error || fallback;
  } catch {
    return fallback;
  }
}

export async function publicFetch(path, options = {}) {
  const headers = { ...(options.headers || {}) };

  if (options.body && !(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  return fetch(`${API_BASE}${path}`, { ...options, headers });
}

async function adminRequest(path) {
  try {
    const response = await adminFetch(path);
    if (!response.ok) throw new Error(`Request failed: ${response.status}`);
    return response.json();
  } catch (error) {
    console.error('API request failed:', error);
    return [];
  }
}

export function fetchKittens(params) {
  if (!params) {
    return adminRequest('/kittens');
  }

  const searchParams = new URLSearchParams();
  if (params.page) searchParams.set('page', String(params.page));
  if (params.limit) searchParams.set('limit', String(params.limit));
  if (params.search) searchParams.set('search', params.search);
  if (Array.isArray(params.statuses) && params.statuses.length > 0) {
    searchParams.set('status', params.statuses.join(','));
  } else if (params.status && params.status !== 'All') {
    searchParams.set('status', params.status);
  }
  if (params.fosterId) searchParams.set('fosterId', String(params.fosterId));
  if (params.litterId) searchParams.set('litterId', String(params.litterId));
  if (params.sort) searchParams.set('sort', params.sort);
  if (Array.isArray(params.ids) && params.ids.length > 0) {
    searchParams.set('ids', params.ids.join(','));
  }
  if (params.reminder) searchParams.set('reminder', params.reminder);

  const query = searchParams.toString();
  return adminFetch(`/kittens${query ? `?${query}` : ''}`).then(async (response) => {
    if (!response.ok) throw new Error('Failed to load kittens');
    return response.json();
  });
}

export async function fetchDashboardStats() {
  try {
    const response = await adminFetch('/kittens/dashboard/stats');
    if (!response.ok) throw new Error('Failed to fetch dashboard stats');
    return response.json();
  } catch (error) {
    console.error('API request failed:', error);
    return { activeKittens: 0, availableForAdoption: 0, pendingAdoptions: 0, activeFosters: 0, adoptionsThisYear: 0, alerts: [], medicalConcerns: [] };
  }
}

export async function fetchSpreadsheet() {
  const response = await adminFetch('/kittens/spreadsheet');
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to load spreadsheet'));
  return response.json();
}

export async function patchSpreadsheetCell(payload) {
  const response = await adminFetch('/kittens/spreadsheet', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to save cell'));
  return response.json();
}

export async function createKitten(kittenData) {
  let response;
  try {
    response = await adminFetch('/kittens', {
      method: 'POST',
      body: JSON.stringify(kittenData),
    });
  } catch {
    throw new Error('Cannot reach the API server. Start the backend with: cd server && npm run dev');
  }

  if (!response.ok) {
    throw new Error(await readApiError(response, 'Failed to create kitten'));
  }

  return response.json();
}

export async function fetchKittenById(id) {
  const response = await adminFetch(`/kittens/${id}`);
  if (!response.ok) throw new Error(response.status === 404 ? 'Kitten not found' : 'Failed to fetch kitten');
  return response.json();
}

export async function fetchFosters(params = {}) {
  const searchParams = new URLSearchParams();
  if (params.status) searchParams.set('status', params.status);
  const query = searchParams.toString();
  const response = await adminFetch(`/fosters${query ? `?${query}` : ''}`);
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to load fosters'));
  return response.json();
}

export async function createFoster(fosterData) {
  const response = await adminFetch('/fosters', {
    method: 'POST',
    body: JSON.stringify(fosterData),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to create foster'));
  return response.json();
}

export async function provisionFosterFromApplication(applicationId, payload) {
  const response = await adminFetch(`/fosters/from-application/${applicationId}`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to create foster from application'));
  return response.json();
}

export async function updateFoster(id, data) {
  const response = await adminFetch(`/fosters/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to update foster'));
  return response.json();
}

export async function deactivateFoster(id) {
  const response = await adminFetch(`/fosters/${id}/deactivate`, { method: 'POST' });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to deactivate foster'));
  return response.json();
}

export async function activateFoster(id) {
  const response = await adminFetch(`/fosters/${id}/activate`, { method: 'POST' });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to re-activate foster'));
  return response.json();
}

export async function deleteFoster(id) {
  const response = await adminFetch(`/fosters/${id}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to delete foster'));
}

export async function fetchFosterById(id) {
  const response = await adminFetch(`/fosters/${id}`);
  if (!response.ok) throw new Error(response.status === 404 ? 'Foster not found' : 'Failed to fetch foster');
  return response.json();
}

export async function fetchFosterPlacements(fosterId) {
  const response = await adminFetch(`/fosters/${fosterId}/placements`);
  if (!response.ok) throw new Error('Failed to load foster placements');
  return response.json();
}

export async function createFosterPlacement(fosterId, data) {
  const response = await adminFetch(`/fosters/${fosterId}/placements`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to create placement'));
  return response.json();
}

export async function updateFosterPlacement(fosterId, placementId, data) {
  const response = await adminFetch(`/fosters/${fosterId}/placements/${placementId}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to update placement'));
  return response.json();
}

export async function dischargeFosterPlacement(fosterId, placementId, data = {}) {
  const response = await adminFetch(`/fosters/${fosterId}/placements/${placementId}/discharge`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to end placement'));
  return response.json();
}

export async function resendFosterPortalSetupLink(fosterId) {
  const response = await adminFetch(`/fosters/${fosterId}/portal-account/resend-setup`, {
    method: 'POST',
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to resend set-password link'));
  return response.json();
}

export async function fetchKittenPlacements(kittenId) {
  const response = await adminFetch(`/kittens/${kittenId}/placements`);
  if (!response.ok) throw new Error('Failed to load kitten placements');
  return response.json();
}

export function fetchLitters(params = {}) {
  const searchParams = new URLSearchParams();
  if (params.status) searchParams.set('status', params.status);
  if (params.sort) searchParams.set('sort', params.sort);
  const query = searchParams.toString();
  return adminRequest(`/litters${query ? `?${query}` : ''}`);
}

export async function createLitter(litterData) {
  const response = await adminFetch('/litters', {
    method: 'POST',
    body: JSON.stringify(litterData),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to create litter'));
  return response.json();
}

export async function deactivateLitter(id) {
  const response = await adminFetch(`/litters/${id}/deactivate`, { method: 'POST' });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to deactivate litter'));
  return response.json();
}

export async function activateLitter(id) {
  const response = await adminFetch(`/litters/${id}/activate`, { method: 'POST' });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to activate litter'));
  return response.json();
}

export async function deleteLitter(id) {
  const response = await adminFetch(`/litters/${id}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to delete litter'));
}

export async function updateLitter(id, data) {
  const response = await adminFetch(`/litters/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to update litter'));
  return response.json();
}

export async function fetchLitterById(id) {
  const response = await adminFetch(`/litters/${id}`);
  if (!response.ok) throw new Error(response.status === 404 ? 'Litter not found' : 'Failed to fetch litter');
  return response.json();
}

export async function fetchMedicalRecords(kittenId) {
  try {
    const response = await adminFetch(`/medical/kitten/${kittenId}`);
    if (!response.ok) throw new Error('Failed to fetch medical records');
    return response.json();
  } catch (error) {
    console.error('API request failed:', error);
    return { vaccines: [], medications: [], vetAppointments: [] };
  }
}

export async function createVaccine(recordData) {
  const response = await adminFetch('/medical/vaccines', {
    method: 'POST',
    body: JSON.stringify(recordData),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to create vaccine'));
  return response.json();
}

export async function updateVaccine(id, recordData) {
  const response = await adminFetch(`/medical/vaccines/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(recordData),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to update vaccine'));
  return response.json();
}

export async function deleteVaccine(id) {
  const response = await adminFetch(`/medical/vaccines/${id}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to delete vaccine'));
}

export async function createMedication(recordData) {
  const response = await adminFetch('/medical/medications', {
    method: 'POST',
    body: JSON.stringify(recordData),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to create medication'));
  return response.json();
}

export async function updateMedication(id, recordData) {
  const response = await adminFetch(`/medical/medications/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(recordData),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to update medication'));
  return response.json();
}

export async function deleteMedication(id) {
  const response = await adminFetch(`/medical/medications/${id}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to delete medication'));
}

export async function createVetAppointment(recordData) {
  const response = await adminFetch('/medical/vet-appointments', {
    method: 'POST',
    body: JSON.stringify(recordData),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to create vet appointment'));
  return response.json();
}

export async function updateVetAppointment(id, recordData) {
  const response = await adminFetch(`/medical/vet-appointments/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(recordData),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to update vet appointment'));
  return response.json();
}

export async function deleteVetAppointment(id) {
  const response = await adminFetch(`/medical/vet-appointments/${id}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to delete vet appointment'));
}

export function fetchWeightLogs(kittenId) {
  return adminRequest(`/weights/kitten/${kittenId}`);
}

export async function createWeightLog(logData) {
  const response = await adminFetch('/weights', {
    method: 'POST',
    body: JSON.stringify(logData),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to create weight log'));
  return response.json();
}

export async function updateWeightLog(id, logData) {
  const response = await adminFetch(`/weights/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(logData),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to update weight log'));
  return response.json();
}

export async function deleteWeightLog(id) {
  const response = await adminFetch(`/weights/${id}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to delete weight log'));
}

export async function fetchApplications(status, options = {}) {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (options.pendingContract) params.set('pendingContract', 'true');
  const query = params.toString();
  const response = await adminFetch(`/applications${query ? `?${query}` : ''}`);
  if (!response.ok) throw new Error('Failed to load applications');
  return response.json();
}

export async function fetchApplicationById(id) {
  const response = await adminFetch(`/applications/${id}`);
  if (!response.ok) throw new Error('Failed to load application');
  return response.json();
}

export async function createApplication(data) {
  const response = await adminFetch('/applications', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  return response.json();
}

export async function updateApplicationStatus(id, payload) {
  const response = await adminFetch(`/applications/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to update application status'));
  return response.json();
}

export async function deleteApplication(id) {
  const response = await adminFetch(`/applications/${id}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to delete application'));
}

export async function uploadApplicationDocument(applicationId, { file, docLabel }) {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('docLabel', docLabel);
  const response = await adminFetch(`/applications/${applicationId}/documents`, {
    method: 'POST',
    body: formData,
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to upload application document'));
  return response.json();
}

export async function deleteApplicationDocument(applicationId, uploadId) {
  const response = await adminFetch(`/applications/${applicationId}/documents/${uploadId}`, {
    method: 'DELETE',
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to delete application document'));
}

/** Open an application upload via the authenticated streaming route (blob URL). */
export async function openApplicationUploadFile(applicationId, uploadId) {
  const response = await adminFetch(`/applications/${applicationId}/documents/${uploadId}/file`);
  if (!response.ok) {
    throw new Error(await readApiError(response, 'Failed to open document'));
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  window.open(objectUrl, '_blank', 'noopener,noreferrer');
  // Revoke after the new tab has a chance to load the blob.
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

export function fetchDocuments(kittenId) {
  return adminRequest(`/kittens/${kittenId}/documents`);
}

export async function openKittenDocumentFile(kittenId, documentId) {
  const response = await adminFetch(`/kittens/${kittenId}/documents/${documentId}/file`);
  if (!response.ok) {
    throw new Error(await readApiError(response, 'Failed to open document'));
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  window.open(objectUrl, '_blank', 'noopener,noreferrer');
  // Revoke after the new tab has a chance to load the blob.
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

export async function downloadKittenDocumentFile(kittenId, documentId, fileName) {
  const response = await adminFetch(`/kittens/${kittenId}/documents/${documentId}/file`);
  if (!response.ok) {
    throw new Error(await readApiError(response, 'Failed to download document'));
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName || 'document';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

export function fetchKittenPhotos(kittenId) {
  return adminFetch(`/kittens/${kittenId}/documents/photos`).then(async (response) => {
    if (!response.ok) throw new Error('Failed to load photos');
    return response.json();
  });
}


export async function uploadKittenPhoto(kittenId, file, { setAsPrimary = false } = {}) {
  const upload = await prepareImageForUpload(file);
  if (upload.size > MAX_UPLOAD_BYTES) {
    throw new Error('Photo is too large. Max 5MB.');
  }

  const formData = new FormData();
  formData.append('file', upload);
  formData.append('setAsPrimary', String(setAsPrimary));

  const response = await adminFetch(`/kittens/${kittenId}/documents/photos`, {
    method: 'POST',
    body: formData,
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Photo upload failed'));
  return response.json();
}

export async function setKittenPrimaryPhoto(kittenId, documentId) {
  const response = await adminFetch(`/kittens/${kittenId}/documents/${documentId}/set-primary`, {
    method: 'PATCH',
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to set profile photo'));
  return response.json();
}

export async function reviewFosterPhoto(kittenId, documentId, action) {
  const response = await adminFetch(`/kittens/${kittenId}/documents/${documentId}/foster-photo`, {
    method: 'PATCH',
    body: JSON.stringify({ action }),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to update the foster photo'));
  return response.json();
}

export async function uploadDocument(kittenId, { file, docType, description }) {
  const formData = new FormData();
  formData.append('file', file);
  if (docType) formData.append('docType', docType);
  if (description) formData.append('description', description);
  const response = await adminFetch(`/kittens/${kittenId}/documents`, {
    method: 'POST',
    body: formData,
  });
  if (!response.ok) throw new Error('Upload failed');
  return response.json();
}

export async function uploadPrimaryPhoto(kittenId, file) {
  const result = await uploadKittenPhoto(kittenId, file, { setAsPrimary: true });
  return fetchKittenById(kittenId);
}

export async function updateKitten(id, data) {
  const response = await adminFetch(`/kittens/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to update kitten'));
  return response.json();
}

export async function deleteKitten(id) {
  const response = await adminFetch(`/kittens/${id}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to delete kitten'));
}

export async function deleteDocument(kittenId, documentId, { permanent = false } = {}) {
  const query = permanent ? '?permanent=1' : '';
  const response = await adminFetch(`/kittens/${kittenId}/documents/${documentId}${query}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to delete'));
}

export async function restoreKittenPhoto(kittenId, documentId) {
  const response = await adminFetch(`/kittens/${kittenId}/documents/${documentId}/restore`, { method: 'POST' });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to restore the photo'));
  return response.json();
}

export async function sendKittenDocumentsEmail(kittenId, data) {
  const response = await adminFetch(`/kittens/${kittenId}/send-email`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to send email'));
  return response.json();
}

export async function fetchContent() {
  const response = await adminFetch('/content');
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to load articles'));
  return response.json();
}

export async function fetchFosterChecklistContent() {
  const response = await adminFetch('/content/foster-checklist');
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to load foster checklist articles'));
  return response.json();
}

export async function createContentItem(data) {
  const response = await adminFetch('/content', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to create article'));
  return response.json();
}

export async function updateContentItem(id, data) {
  const response = await adminFetch(`/content/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to update article'));
  return response.json();
}

export async function deleteContentItem(id) {
  const response = await adminFetch(`/content/${id}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to delete article'));
}

export function fetchSponsorships(kittenId) {
  return adminRequest(`/kittens/${kittenId}/sponsorships`);
}

export async function createSponsorship(kittenId, data) {
  const response = await adminFetch(`/kittens/${kittenId}/sponsorships`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error('Failed to create sponsorship');
  return response.json();
}

export function fetchEvents() {
  return adminRequest('/events');
}

export async function createEvent(data) {
  const response = await adminFetch('/events', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  return response.json();
}

export async function updateEvent(id, data) {
  const response = await adminFetch(`/events/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
  return response.json();
}

export async function deleteEvent(id) {
  await adminFetch(`/events/${id}`, { method: 'DELETE' });
}

export async function uploadEventImage(eventId, file) {
  const formData = new FormData();
  formData.append('image', file);
  const response = await adminFetch(`/events/${eventId}/image`, {
    method: 'PATCH',
    body: formData,
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to upload event image'));
  return response.json();
}

export function getFileUrl(path) {
  if (!path) return '#';
  if (path.startsWith('http') || path.startsWith('data:')) return path;
  return `${SERVER_BASE}${path}`;
}

export function fetchKittenUpdates(kittenId) {
  return adminRequest(`/kittens/${kittenId}/updates`);
}

export async function createKittenUpdate(kittenId, data) {
  const response = await adminFetch(`/kittens/${kittenId}/updates`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error('Failed to create update');
  return response.json();
}

export async function createSocialMediaPost(kittenId, data) {
  const response = await adminFetch(`/kittens/${kittenId}/updates/social`, {
    method: 'POST',
    body: JSON.stringify({
      content: data.content,
      publishTargets: data.publishTargets || data.platforms || [],
    }),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to post to social platforms'));
  return response.json();
}

export async function updateKittenUpdate(kittenId, updateId, data) {
  const response = await adminFetch(`/kittens/${kittenId}/updates/${updateId}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error('Failed to update milestone');
  return response.json();
}

export async function deleteKittenUpdate(kittenId, updateId) {
  await adminFetch(`/kittens/${kittenId}/updates/${updateId}`, { method: 'DELETE' });
}

export async function fetchSettings() {
  const response = await adminFetch('/settings');
  if (!response.ok) throw new Error('Failed to load settings');
  return response.json();
}

export async function updateSettings(data) {
  const response = await adminFetch('/settings', {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to update settings'));
  return response.json();
}

export async function testSocialSettingsConnection() {
  const response = await adminFetch('/settings/social/test', { method: 'POST' });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message || payload.error || 'Social connection test failed');
  return payload;
}

export async function testEmailSettingsConnection(payload) {
  const response = await adminFetch('/settings/email/test', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Test email failed');
  return data;
}

export async function generateAiCaption(data) {
  const response = await adminFetch('/generate-caption', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to generate caption'));
  return response.json();
}

export async function fetchReportsSummary(filters = {}) {
  const params = new URLSearchParams();
  if (filters.startDate) params.set('startDate', filters.startDate);
  if (filters.endDate) params.set('endDate', filters.endDate);
  const query = params.toString();
  const response = await adminFetch(`/reports/summary${query ? `?${query}` : ''}`);
  if (!response.ok) throw new Error('Failed to load reports summary');
  return response.json();
}

/** CR-102: the catalogue of defined reports. */
export async function fetchReportsCatalog() {
  const response = await adminFetch('/reports/catalog');
  if (!response.ok) throw new Error('Failed to load report catalog');
  return response.json();
}

function buildReportQuery({ startDate, endDate, vaccineType } = {}) {
  const params = new URLSearchParams();
  if (startDate) params.set('startDate', startDate);
  if (endDate) params.set('endDate', endDate);
  if (vaccineType) params.set('vaccineType', vaccineType);
  return params;
}

/** CR-102: run one defined report and get its summary counts plus rows. */
export async function runReport(reportKey, filters = {}) {
  const query = buildReportQuery(filters).toString();
  const response = await adminFetch(`/reports/run/${reportKey}${query ? `?${query}` : ''}`);
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to run report'));
  return response.json();
}

/** CR-102: download the same report as CSV. */
export async function downloadReportCsv(reportKey, filters = {}) {
  const params = buildReportQuery(filters);
  params.set('format', 'csv');
  const response = await adminFetch(`/reports/run/${reportKey}?${params.toString()}`);
  if (!response.ok) {
    throw new Error(await readApiError(response, 'Failed to export report'));
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = `${reportKey}-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

export async function downloadKittensCsv() {
  const response = await adminFetch('/reports/kittens.csv');
  if (!response.ok) {
    throw new Error(await readApiError(response, 'Failed to export kittens CSV'));
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = `kittens-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

export async function fetchFinanceStats() {
  const response = await adminFetch('/transactions/stats');
  if (!response.ok) throw new Error('Failed to load finance stats');
  return response.json();
}

export async function fetchTransactions(filters = {}) {
  const params = new URLSearchParams();
  if (filters.type) params.set('type', filters.type);
  if (filters.startDate) params.set('startDate', filters.startDate);
  if (filters.endDate) params.set('endDate', filters.endDate);
  const query = params.toString();
  const response = await adminFetch(`/transactions${query ? `?${query}` : ''}`);
  if (!response.ok) throw new Error('Failed to load transactions');
  return response.json();
}

export async function createTransaction(data) {
  const response = await adminFetch('/transactions', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to create transaction'));
  return response.json();
}

export async function deleteTransaction(id) {
  const response = await adminFetch(`/transactions/${id}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to delete transaction'));
}

export async function fetchEmailTemplates() {
  const response = await adminFetch('/email-templates');
  if (!response.ok) throw new Error('Failed to load email templates');
  return response.json();
}

export async function createEmailTemplate(data) {
  const response = await adminFetch('/email-templates', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to create email template'));
  return response.json();
}

export async function updateEmailTemplate(id, data) {
  const response = await adminFetch(`/email-templates/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to update email template'));
  return response.json();
}

export async function deleteEmailTemplate(id) {
  const response = await adminFetch(`/email-templates/${id}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to delete email template'));
}

export async function fetchEmailLogs(limit = 50) {
  const response = await adminFetch(`/email-templates/logs?limit=${limit}`);
  if (!response.ok) throw new Error('Failed to load email logs');
  return response.json();
}

export async function updateEmailSettings(data) {
  const response = await adminFetch('/email-templates/settings', {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to update email settings'));
  return response.json();
}

export async function fetchContracts(filters = {}) {
  const params = new URLSearchParams();
  if (filters.search) params.set('search', filters.search);
  if (filters.status) params.set('status', filters.status);
  if (filters.dateFrom) params.set('dateFrom', filters.dateFrom);
  if (filters.dateTo) params.set('dateTo', filters.dateTo);
  if (filters.dateField) params.set('dateField', filters.dateField);
  if (filters.signedOnly) params.set('signedOnly', 'true');
  if (filters.kittenId) params.set('kittenId', String(filters.kittenId));
  if (filters.applicationId) params.set('applicationId', String(filters.applicationId));
  if (filters.fosterId) params.set('fosterId', String(filters.fosterId));

  const query = params.toString();
  const response = await adminFetch(`/contracts${query ? `?${query}` : ''}`);
  if (!response.ok) throw new Error('Failed to load contracts');
  return response.json();
}

export async function fetchContractStats() {
  const response = await adminFetch('/contracts/stats');
  if (!response.ok) throw new Error('Failed to load contract stats');
  return response.json();
}

export async function fetchContractById(id) {
  const response = await adminFetch(`/contracts/${id}`);
  if (!response.ok) throw new Error('Failed to load contract');
  return response.json();
}

export async function createContractDraft(data) {
  const response = await adminFetch('/contracts', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to create contract'));
  return response.json();
}

export async function markContractSigned(id, data) {
  const response = await adminFetch(`/contracts/${id}/sign`, {
    method: 'POST',
    body: JSON.stringify({
      signatureImage: data.signatureImage,
      signedAt: data.signedAt,
      signedPdfUrl: data.signatureImage,
      signatureAudit: {
        signatureImage: data.signatureImage,
        signedAt: data.signedAt,
        signedVia: 'ContractSigningPad',
        nameConfirmed: Boolean(data.nameConfirmed),
      },
      // Adult household member acknowledgments (Foster Care Agreement only,
      // optional) - kept outside signatureAudit since these are not the
      // primary signer and intentionally don't carry the same audit rigor
      // (no IP capture, no name confirmation).
      householdAcknowledgments: Array.isArray(data.householdAcknowledgments)
        ? data.householdAcknowledgments
        : [],
    }),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to mark contract signed'));
  return response.json();
}

export async function updateContract(id, data) {
  const response = await adminFetch(`/contracts/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to update contract'));
  return response.json();
}

export async function deleteContract(id) {
  const response = await adminFetch(`/contracts/${id}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to delete contract'));
}

export async function emailContractAgreement(id, data = {}) {
  const response = await adminFetch(`/contracts/${id}/email`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to email agreement'));
  return response.json();
}

export async function emailSignedContractPdf(id) {
  const response = await adminFetch(`/contracts/${id}/email-pdf`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to email signed PDF'));
  return response.json();
}

export async function fetchContractTemplates() {
  const response = await adminFetch('/contract-templates');
  if (!response.ok) throw new Error('Failed to load agreement templates');
  return response.json();
}

export async function createContractTemplate(data) {
  const response = await adminFetch('/contract-templates', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to create agreement template'));
  return response.json();
}

export async function updateContractTemplate(slug, data) {
  const response = await adminFetch(`/contract-templates/${slug}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to update agreement template'));
  return response.json();
}

export async function deleteContractTemplate(slug) {
  const response = await adminFetch(`/contract-templates/${slug}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to delete agreement template'));
}

export async function resetContractTemplate(slug) {
  const response = await adminFetch(`/contract-templates/${slug}/reset`, { method: 'POST' });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to reset agreement template'));
  return response.json();
}

export async function fetchOnboardingList() {
  const response = await adminFetch('/onboarding');
  if (!response.ok) throw new Error('Failed to load onboarding records');
  return response.json();
}

export async function fetchOnboardingById(id) {
  const response = await adminFetch(`/onboarding/${id}`);
  if (!response.ok) throw new Error('Failed to load onboarding record');
  return response.json();
}

export async function createOnboardingRecord(data) {
  const response = await adminFetch('/onboarding', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to create onboarding record'));
  return response.json();
}

export async function updateOnboardingChecklistItem(onboardingId, itemId, data) {
  const response = await adminFetch(`/onboarding/${onboardingId}/checklist/${itemId}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to update checklist item'));
  return response.json();
}

export async function markContentComplete(contentId) {
  const response = await adminFetch(`/content/${contentId}/complete`, {
    method: 'POST',
  });
  if (!response.ok) throw new Error(await readApiError(response, 'Failed to mark content complete'));
  return response.json();
}
