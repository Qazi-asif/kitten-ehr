/**
 * QA smoke + regression tests for Kitten-EHR API.
 * Run: node scripts/qa-test.js [baseUrl]
 *
 * WARNING: this suite writes through the real API, including PATCHes to the
 * Settings singleton. Run against a local or staging stack only.
 *
 * CR-95 was traced to this script being pointed at a live database: it left
 * `paypal.me/pawsitive` and `facebook.com/pawsitive-test` persisted in the
 * organization settings, which staff reported as "the settings page reverts to
 * placeholder defaults". Two safeguards now prevent a repeat -- a host guard,
 * and a snapshot/restore around the settings tests.
 */
import prisma from '../src/lib/prisma.js';

const BASE = process.argv[2] || 'http://localhost:5000';
const ADMIN = { email: 'admin@pawsitivetransformations.org', password: 'Admin123!' };

const LOCAL_HOST_PATTERN = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|host\.docker\.internal)$/i;

function assertSafeTarget() {
  if (process.argv.includes('--allow-remote')) {
    console.warn(`\n!! Running destructive QA against ${BASE} because --allow-remote was passed.\n`);
    return;
  }

  let hostname;
  try {
    hostname = new URL(BASE).hostname;
  } catch {
    throw new Error(`Invalid base URL: ${BASE}`);
  }

  if (!LOCAL_HOST_PATTERN.test(hostname)) {
    console.error(
      `\nRefusing to run against "${hostname}".\n\n`
      + 'This suite writes real data, including organization settings, and has\n'
      + 'previously corrupted live settings (CR-95). Point it at localhost, or\n'
      + 'pass --allow-remote if you are certain the target is disposable.\n',
    );
    process.exit(1);
  }
}

/** Snapshot the settings row so mutating tests can put it back afterwards. */
async function snapshotSettings() {
  try {
    const { data } = await api('/api/settings');
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

async function restoreSettings(snapshot) {
  if (!snapshot) return;
  const fields = [
    'stripeLink', 'paypalLink', 'venmoHandle', 'facebookUrl', 'instagramUrl',
    'amazonWishlistUrl', 'chewyWishlistUrl',
  ];
  const body = {};
  for (const field of fields) {
    if (snapshot[field] !== undefined) body[field] = snapshot[field] ?? '';
  }
  if (Object.keys(body).length === 0) return;
  try {
    await api('/api/settings', { method: 'PATCH', body });
    console.log('  ---   Restored organization settings to their pre-test values');
  } catch (error) {
    console.warn(`  !!    Could not restore settings: ${error.message}`);
  }
}

const QA_CONTRACT_EMAILS = ['qa-contract@test.com', 'qa-delete@test.com'];
const QA_ONBOARDING_EMAILS = ['qa-onboarding@test.com'];

async function restoreKittenPublishing(kittenId, snapshot) {
  if (!kittenId || !snapshot) return;
  try {
    await api(`/api/kittens/${kittenId}`, {
      method: 'PATCH',
      body: {
        publishTargets: snapshot.publishTargets ?? [],
        websiteFeaturedComment: snapshot.websiteFeaturedComment ?? '',
        isListedOnWebsite: Boolean(snapshot.isListedOnWebsite),
      },
    });
    console.log(`  ---   Restored publishing settings for kitten ${kittenId}`);
  } catch (error) {
    console.warn(`  !!    Could not restore kitten publishing: ${error.message}`);
  }
}

async function cleanupQaArtifacts({
  createdContractId,
  createdOnboardingId,
  createdApplicationId,
}) {
  try {
    const contractWhere = {
      OR: [
        ...(createdContractId ? [{ id: createdContractId }] : []),
        { signerEmail: { in: QA_CONTRACT_EMAILS } },
        { kittenName: { startsWith: 'QA ' } },
      ],
    };
    const deletedContracts = await prisma.contract.deleteMany({ where: contractWhere });
    if (deletedContracts.count) {
      console.log(`  ---   Removed ${deletedContracts.count} QA contract(s)`);
    }
  } catch (error) {
    console.warn(`  !!    Could not remove QA contracts: ${error.message}`);
  }

  try {
    const deletedOnboarding = await prisma.fosterOnboarding.deleteMany({
      where: {
        OR: [
          ...(createdOnboardingId ? [{ id: createdOnboardingId }] : []),
          { applicantEmail: { in: QA_ONBOARDING_EMAILS } },
        ],
      },
    });
    if (deletedOnboarding.count) {
      console.log(`  ---   Removed ${deletedOnboarding.count} QA onboarding record(s)`);
    }
  } catch (error) {
    console.warn(`  !!    Could not remove QA onboarding: ${error.message}`);
  }

  try {
    const applications = await prisma.application.findMany({
      where: {
        OR: [
          ...(createdApplicationId ? [{ id: createdApplicationId }] : []),
          { formData: { contains: 'qa@test.com' } },
        ],
      },
      select: { id: true },
    });
    for (const application of applications) {
      await prisma.applicationUpload.deleteMany({ where: { applicationId: application.id } });
      await prisma.foster.updateMany({
        where: { sourceApplicationId: application.id },
        data: { sourceApplicationId: null },
      });
      await prisma.application.delete({ where: { id: application.id } }).catch(() => {});
    }
    if (applications.length) {
      console.log(`  ---   Removed ${applications.length} QA application(s)`);
    }
  } catch (error) {
    console.warn(`  !!    Could not remove QA applications: ${error.message}`);
  }
}

const results = [];
let token = '';
let createdTxId = null;
let createdSocialUpdateId = null;
let qaKittenId = null;
let createdContractId = null;
let createdOnboardingId = null;
let listedKittenId = null;
let createdApplicationId = null;
let kittenPublishSnapshot = null;

function pass(name) {
  results.push({ name, ok: true });
  console.log(`  PASS  ${name}`);
}

function fail(name, detail) {
  results.push({ name, ok: false, detail });
  console.log(`  FAIL  ${name}: ${detail}`);
}

async function api(path, { method = 'GET', body, auth = true, expectStatus } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth && token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (expectStatus !== undefined && response.status !== expectStatus) {
    throw new Error(`${method} ${path} expected ${expectStatus}, got ${response.status}: ${text.slice(0, 200)}`);
  }

  return { response, data };
}

async function run() {
  assertSafeTarget();
  // Public application POST still writes a real row; skip SMTP so a local
  // suite cannot spam staff or fail on invalid Gmail credentials.
  process.env.SKIP_APPLICATION_EMAILS = '1';
  console.log(`\nKitten-EHR QA — ${BASE}\n`);

  // Health
  try {
    const { data } = await api('/api/health', { auth: false });
    if (data?.status === 'ok') pass('GET /api/health');
    else fail('GET /api/health', JSON.stringify(data));
  } catch (e) {
    fail('GET /api/health', e.message);
  }

  // Auth
  try {
    const { response } = await api('/api/auth/login', {
      auth: false,
      method: 'POST',
      body: { email: 'bad@example.com', password: 'wrong' },
      expectStatus: 401,
    });
    if (response.status === 401) pass('POST /api/auth/login rejects bad credentials');
  } catch (e) {
    fail('POST /api/auth/login rejects bad credentials', e.message);
  }

  try {
    const { data } = await api('/api/auth/login', {
      auth: false,
      method: 'POST',
      body: ADMIN,
    });
    token = data.token;
    if (token && data.user?.email === ADMIN.email) pass('POST /api/auth/login admin');
    else fail('POST /api/auth/login admin', 'missing token');
  } catch (e) {
    fail('POST /api/auth/login admin', e.message);
    printSummary();
    process.exit(1);
  }

  try {
    const { data } = await api('/api/auth/me');
    if (data?.email === ADMIN.email) pass('GET /api/auth/me');
    else fail('GET /api/auth/me', JSON.stringify(data));
  } catch (e) {
    fail('GET /api/auth/me', e.message);
  }

  // Public
  for (const path of [
    '/api/public/kittens',
    '/api/public/stats',
    '/api/public/settings',
    '/api/public/content',
    '/api/public/events',
  ]) {
    try {
      await api(path, { auth: false, expectStatus: 200 });
      pass(`GET ${path}`);
    } catch (e) {
      fail(`GET ${path}`, e.message);
    }
  }

  try {
    const { data } = await api('/api/public/kittens', { auth: false });
    if (!Array.isArray(data)) {
      fail('Public kittens photo resolution', 'response is not an array');
    } else if (data.length === 0) {
      pass('Public kittens photo resolution (no available kittens)');
    } else {
      listedKittenId = data[0]?.id ?? null;
      const unresolved = data.filter((kitten) => {
        const url = kitten.primaryPhotoUrl || '';
        return !url.startsWith('data:image/')
          && !url.startsWith('/images/')
          && !url.startsWith('http://')
          && !url.startsWith('https://');
      });
      if (unresolved.length > 0) {
        fail(
          'Public kittens photo resolution',
          `unresolved photos: ${unresolved.map((k) => `${k.name}=${k.primaryPhotoUrl || 'null'}`).join(', ')}`,
        );
      } else {
        pass(`Public kittens photo resolution (${data.length} listed, all photos resolvable)`);
      }
    }
  } catch (e) {
    fail('Public kittens photo resolution', e.message);
  }

  // Settings
  try {
    const { data } = await api('/api/settings');
    if (data?.orgName) pass('GET /api/settings');
    else fail('GET /api/settings', 'missing orgName');
  } catch (e) {
    fail('GET /api/settings', e.message);
  }

  // Everything below mutates the Settings singleton, so capture it first.
  const settingsSnapshot = await snapshotSettings();

  try {
    const { data, response } = await api('/api/settings', {
      method: 'PATCH',
      body: {
        stripeLink: 'https://buy.stripe.com/test',
        paypalLink: 'https://paypal.me/pawsitive',
        venmoHandle: '@pawsitivetransformationsca',
      },
    });
    if (
      response.ok
      && data.stripeLink === 'https://buy.stripe.com/test'
      && data.paypalLink === 'https://paypal.me/pawsitive'
      && data.venmoHandle === '@pawsitivetransformationsca'
    ) {
      pass('PATCH /api/settings saves donation payment links');
    } else {
      fail('PATCH /api/settings saves donation payment links', JSON.stringify({
        stripeLink: data?.stripeLink,
        paypalLink: data?.paypalLink,
        venmoHandle: data?.venmoHandle,
      }));
    }
  } catch (e) {
    fail('PATCH /api/settings saves donation payment links', e.message);
  }

  try {
    const { data } = await api('/api/public/settings', { auth: false });
    const publicDonationOk = typeof data.paypalLink === 'string'
      && typeof data.venmoHandle === 'string'
      && typeof data.donationWidgetCode === 'string'
      && !Object.hasOwn(data, 'stripeLink');
    if (publicDonationOk) {
      pass('GET /api/public/settings exposes donation payment fields');
    } else {
      fail('GET /api/public/settings exposes donation payment fields', JSON.stringify({
        paypalLink: data?.paypalLink,
        venmoHandle: data?.venmoHandle,
        donationWidgetCode: typeof data?.donationWidgetCode,
        stripeLink: data?.stripeLink,
      }));
    }
  } catch (e) {
    fail('GET /api/public/settings exposes donation payment fields', e.message);
  }

  try {
    await api('/api/settings', { method: 'PATCH', body: { orgName: '' }, expectStatus: 400 });
    pass('PATCH /api/settings rejects empty orgName');
  } catch (e) {
    fail('PATCH /api/settings rejects empty orgName', e.message);
  }

  // Kittens dashboard
  try {
    const { data } = await api('/api/kittens/dashboard/stats');
    if (typeof data.activeKittens === 'number') pass('GET /api/kittens/dashboard/stats');
    else fail('GET /api/kittens/dashboard/stats', JSON.stringify(data));
  } catch (e) {
    fail('GET /api/kittens/dashboard/stats', e.message);
  }

  try {
    const { data } = await api('/api/kittens');
    if (Array.isArray(data)) {
      qaKittenId = data[0]?.id ?? null;
      pass(`GET /api/kittens (${data.length} records)`);
    } else fail('GET /api/kittens', 'not array');
  } catch (e) {
    fail('GET /api/kittens', e.message);
  }

  // Organization social URLs
  try {
    const { data } = await api('/api/settings', {
      method: 'PATCH',
      body: {
        facebookUrl: 'facebook.com/pawsitive-test',
        instagramUrl: 'instagram.com/pawsitive-test',
      },
    });
    if (
      data?.facebookUrl === 'https://facebook.com/pawsitive-test'
      && data?.instagramUrl === 'https://instagram.com/pawsitive-test'
    ) {
      pass('PATCH /api/settings normalizes social URLs');
    } else {
      fail('PATCH /api/settings normalizes social URLs', JSON.stringify({
        facebookUrl: data?.facebookUrl,
        instagramUrl: data?.instagramUrl,
      }));
    }
  } catch (e) {
    fail('PATCH /api/settings normalizes social URLs', e.message);
  }

  await restoreSettings(settingsSnapshot);

  // Phase 2: contracts & onboarding
  try {
    const { data } = await api('/api/contracts');
    if (Array.isArray(data)) pass(`GET /api/contracts (${data.length} records)`);
    else fail('GET /api/contracts', 'not array');
  } catch (e) {
    fail('GET /api/contracts', e.message);
  }

  try {
    const { data, response } = await api('/api/contracts', {
      method: 'POST',
      body: {
        type: 'FOSTER',
        signerName: 'QA Tester',
        signerEmail: 'qa-contract@test.com',
        kittenName: 'QA Biscuit',
        documentVersion: '1.0',
      },
      expectStatus: 201,
    });
    createdContractId = data?.id ?? null;
    if (response.status === 201 && createdContractId && data.kittenName === 'QA Biscuit') {
      pass(`POST /api/contracts created id=${createdContractId}`);
    } else fail('POST /api/contracts', JSON.stringify(data));
  } catch (e) {
    fail('POST /api/contracts', e.message);
  }

  if (createdContractId) {
    try {
      const { data, response } = await api(`/api/contracts/${createdContractId}`, {
        method: 'PATCH',
        body: { signerName: 'QA Tester Updated', kittenName: 'QA Biscuit Updated' },
      });
      if (response.ok && data.signerName === 'QA Tester Updated') {
        pass(`PATCH /api/contracts/${createdContractId}`);
      } else fail(`PATCH /api/contracts/${createdContractId}`, JSON.stringify(data));
    } catch (e) {
      fail(`PATCH /api/contracts/${createdContractId}`, e.message);
    }
  }

  try {
    const { data } = await api('/api/contracts/stats');
    if (typeof data.total === 'number' && Array.isArray(data.recentSigned)) {
      pass(`GET /api/contracts/stats (total=${data.total})`);
    } else fail('GET /api/contracts/stats', JSON.stringify(data));
  } catch (e) {
    fail('GET /api/contracts/stats', e.message);
  }

  try {
    const { data } = await api('/api/contracts?search=Biscuit');
    if (Array.isArray(data)) pass(`GET /api/contracts?search=Biscuit (${data.length} matches)`);
    else fail('GET /api/contracts?search=Biscuit', 'not array');
  } catch (e) {
    fail('GET /api/contracts?search=Biscuit', e.message);
  }

  if (createdContractId) {
    const qaSignatureImage = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    try {
      const { data, response } = await api(`/api/contracts/${createdContractId}/sign`, {
        method: 'POST',
        body: {
          signatureImage: qaSignatureImage,
          signedAt: new Date().toISOString(),
          ipAddress: '192.0.2.1',
          signatureAudit: {
            signatureImage: qaSignatureImage,
            signedAt: new Date().toISOString(),
            ipAddress: '192.0.2.1',
            signedVia: 'qa-test',
          },
        },
      });
      if (response.ok && data.status === 'SIGNED' && data.signedAt) {
        pass(`POST /api/contracts/${createdContractId}/sign`);
      } else {
        fail(`POST /api/contracts/${createdContractId}/sign`, JSON.stringify(data));
      }
    } catch (e) {
      fail(`POST /api/contracts/${createdContractId}/sign`, e.message);
    }

    try {
      const { response, data } = await api(`/api/contracts/${createdContractId}`, {
        method: 'PATCH',
        body: { signerName: 'Should Fail' },
        expectStatus: 400,
      });
      if (response.status === 400) pass(`PATCH signed contract blocked for id=${createdContractId}`);
      else fail(`PATCH signed contract blocked for id=${createdContractId}`, JSON.stringify(data));
    } catch (e) {
      fail(`PATCH signed contract blocked for id=${createdContractId}`, e.message);
    }
  }

  try {
    const { data, response } = await api('/api/contracts', {
      method: 'POST',
      body: {
        type: 'ADOPTION',
        signerName: 'QA Delete Me',
        signerEmail: 'qa-delete@test.com',
        kittenName: 'QA Temp Cat',
        documentVersion: '1.0',
      },
      expectStatus: 201,
    });
    if (response.status === 201 && data?.id) {
      const deleteResponse = await api(`/api/contracts/${data.id}`, { method: 'DELETE', expectStatus: 204 });
      if (deleteResponse.response.status === 204) pass(`DELETE /api/contracts/${data.id}`);
      else fail(`DELETE /api/contracts/${data.id}`, String(deleteResponse.response.status));
    } else fail('DELETE /api/contracts draft setup', JSON.stringify(data));
  } catch (e) {
    fail('DELETE /api/contracts draft', e.message);
  }

  try {
    const { data } = await api('/api/onboarding');
    if (Array.isArray(data)) pass(`GET /api/onboarding (${data.length} records)`);
    else fail('GET /api/onboarding', 'not array');
  } catch (e) {
    fail('GET /api/onboarding', e.message);
  }

  try {
    const { data, response } = await api('/api/onboarding', {
      method: 'POST',
      body: {
        applicantName: 'QA Foster',
        applicantEmail: 'qa-onboarding@test.com',
        notes: 'QA onboarding record',
      },
      expectStatus: 201,
    });
    createdOnboardingId = data?.id ?? null;
    if (response.status === 201 && createdOnboardingId && Array.isArray(data.checklistItems)) {
      pass(`POST /api/onboarding created id=${createdOnboardingId} (${data.checklistItems.length} checklist items)`);
    } else {
      fail('POST /api/onboarding', JSON.stringify(data));
    }
  } catch (e) {
    fail('POST /api/onboarding', e.message);
  }

  if (qaKittenId) {
    try {
      const { data } = await api(`/api/kittens/${qaKittenId}`);
      if (data?.id === qaKittenId) {
        if (data.hasPrimaryPhoto && !data.primaryPhotoUrl) {
          fail(`GET /api/kittens/${qaKittenId} detail photo`, 'hasPrimaryPhoto true but primaryPhotoUrl missing');
        } else if (!Array.isArray(data.flags)) {
          fail(`GET /api/kittens/${qaKittenId} medical flags`, 'flags array missing from detail response');
        } else {
          kittenPublishSnapshot = {
            publishTargets: Array.isArray(data.publishTargets) ? data.publishTargets : [],
            websiteFeaturedComment: data.websiteFeaturedComment ?? '',
            isListedOnWebsite: Boolean(data.isListedOnWebsite),
          };
          pass(`GET /api/kittens/${qaKittenId} detail (photo=${data.hasPrimaryPhoto ? 'yes' : 'none'}, flags=${data.flags.length})`);
        }
      } else {
        fail(`GET /api/kittens/${qaKittenId}`, JSON.stringify(data));
      }
    } catch (e) {
      fail(`GET /api/kittens/${qaKittenId}`, e.message);
    }

    try {
      const { data } = await api(`/api/kittens/${qaKittenId}/documents/photos`);
      if (Array.isArray(data.photos)) {
        pass(`GET /api/kittens/${qaKittenId}/documents/photos (${data.photos.length} photos)`);
      } else {
        fail(`GET /api/kittens/${qaKittenId}/documents/photos`, 'missing photos array');
      }
    } catch (e) {
      fail(`GET /api/kittens/${qaKittenId}/documents/photos`, e.message);
    }

    try {
      const { data, response } = await api(`/api/kittens/${qaKittenId}`, {
        method: 'PATCH',
        body: {
          publishTargets: ['WEBSITE', 'FACEBOOK'],
          websiteFeaturedComment: 'QA publishing test',
        },
      });
      if (response.ok && Array.isArray(data.publishTargets) && data.publishTargets.includes('FACEBOOK')) {
        pass(`PATCH /api/kittens/${qaKittenId} publishing settings`);
      } else {
        fail(`PATCH /api/kittens/${qaKittenId} publishing settings`, JSON.stringify(data));
      }
    } catch (e) {
      fail(`PATCH /api/kittens/${qaKittenId} publishing settings`, e.message);
    }

    try {
      const { data, response } = await api(`/api/kittens/${qaKittenId}/updates/social`, {
        method: 'POST',
        body: {
          content: 'QA social post caption',
          publishTargets: ['FACEBOOK', 'INSTAGRAM'],
        },
        expectStatus: 201,
      });
      createdSocialUpdateId = data?.id ?? null;
      const targets = data?.publishTargets?.length
        ? data.publishTargets
        : String(data?.platformList || '').split(',').filter(Boolean);
      if (response.status === 201 && targets.length >= 2) {
        pass(`POST /api/kittens/${qaKittenId}/updates/social`);
      } else {
        fail(`POST /api/kittens/${qaKittenId}/updates/social`, JSON.stringify(data));
      }
    } catch (e) {
      fail(`POST /api/kittens/${qaKittenId}/updates/social`, e.message);
    }

    if (createdSocialUpdateId) {
      try {
        await api(`/api/kittens/${qaKittenId}/updates/${createdSocialUpdateId}`, {
          method: 'DELETE',
          expectStatus: 204,
        });
        pass(`DELETE /api/kittens/${qaKittenId}/updates/${createdSocialUpdateId}`);
      } catch (e) {
        fail('DELETE social update cleanup', e.message);
      }
    }
  } else {
    fail('Kitten publishing QA', 'No kitten available to test publishing/social post');
  }

  // Finance stats
  try {
    const { data } = await api('/api/transactions/stats');
    const ok =
      typeof data.income?.month === 'number' &&
      typeof data.expenses?.month === 'number' &&
      typeof data.netProfitMonth === 'number' &&
      typeof data.donations?.month === 'number';
    if (ok) pass(`GET /api/transactions/stats (income=$${data.income.month}, net=$${data.netProfitMonth})`);
    else fail('GET /api/transactions/stats', JSON.stringify(data));
  } catch (e) {
    fail('GET /api/transactions/stats', e.message);
  }

  // Finance list + filters
  try {
    const { data } = await api('/api/transactions');
    if (Array.isArray(data)) pass(`GET /api/transactions (${data.length} records)`);
    else fail('GET /api/transactions', 'not array');
  } catch (e) {
    fail('GET /api/transactions', e.message);
  }

  try {
    await api('/api/transactions?type=INVALID', { expectStatus: 400 });
    pass('GET /api/transactions rejects invalid type');
  } catch (e) {
    fail('GET /api/transactions rejects invalid type', e.message);
  }

  try {
    await api('/api/transactions?startDate=not-a-date', { expectStatus: 400 });
    pass('GET /api/transactions rejects invalid startDate');
  } catch (e) {
    fail('GET /api/transactions rejects invalid startDate', e.message);
  }

  // Finance create validation
  try {
    await api('/api/transactions', {
      method: 'POST',
      body: { type: 'INCOME', category: 'Donation', amount: -5, date: '2026-06-01' },
      expectStatus: 400,
    });
    pass('POST /api/transactions rejects negative amount');
  } catch (e) {
    fail('POST /api/transactions rejects negative amount', e.message);
  }

  try {
    await api('/api/transactions', {
      method: 'POST',
      body: { type: 'BOGUS', category: 'Donation', amount: 10, date: '2026-06-01' },
      expectStatus: 400,
    });
    pass('POST /api/transactions rejects invalid type');
  } catch (e) {
    fail('POST /api/transactions rejects invalid type', e.message);
  }

  // Finance CRUD round-trip
  try {
    const { data, response } = await api('/api/transactions', {
      method: 'POST',
      body: {
        type: 'INCOME',
        category: 'Donation',
        amount: 99.99,
        date: '2026-06-30',
        description: 'QA test transaction',
      },
    });
    if (response.status === 201 && data.id) {
      createdTxId = data.id;
      pass(`POST /api/transactions created id=${createdTxId}`);
    } else fail('POST /api/transactions create', JSON.stringify(data));
  } catch (e) {
    fail('POST /api/transactions create', e.message);
  }

  if (createdTxId) {
    try {
      await api(`/api/transactions/${createdTxId}`, { method: 'DELETE', expectStatus: 204 });
      pass(`DELETE /api/transactions/${createdTxId}`);
    } catch (e) {
      fail('DELETE /api/transactions', e.message);
    }
  }

  try {
    await api('/api/transactions/999999', { method: 'DELETE', expectStatus: 404 });
    pass('DELETE /api/transactions returns 404 for missing id');
  } catch (e) {
    fail('DELETE /api/transactions 404', e.message);
  }

  // Application (staff route: the public one now requires a home photo)
  try {
    const { data, response } = await api('/api/applications', {
      method: 'POST',
      body: { type: 'Adoption', formData: { name: 'QA Tester', email: 'qa@test.com' } },
      expectStatus: 201,
    });
    createdApplicationId = data?.id ?? null;
    if (response.status === 201) pass('POST /api/applications');
    else fail('POST /api/applications', JSON.stringify(data));
  } catch (e) {
    fail('POST /api/applications', e.message);
  }

  // Roles
  try {
    const { data } = await api('/api/roles');
    if (Array.isArray(data) && data.length > 0) pass(`GET /api/roles (${data.length} roles)`);
    else fail('GET /api/roles', JSON.stringify(data));
  } catch (e) {
    fail('GET /api/roles', e.message);
  }

  try {
    const { response } = await api('/api/health', { auth: false });
    const csp = response.headers.get('content-security-policy') || '';
    if (csp.includes('data:') && csp.includes('r2.dev')) {
      pass('CSP img-src allows data URIs and R2 photos');
    } else {
      fail('CSP img-src allows data URIs and R2 photos', csp.slice(0, 300));
    }
  } catch (e) {
    fail('CSP img-src allows data URIs and R2 photos', e.message);
  }

  if (listedKittenId) {
    try {
      const { data } = await api(`/api/public/kittens/${listedKittenId}/updates`, { auth: false });
      if (Array.isArray(data)) pass(`GET /api/public/kittens/${listedKittenId}/updates (${data.length})`);
      else fail(`GET /api/public/kittens/${listedKittenId}/updates`, JSON.stringify(data));
    } catch (e) {
      fail(`GET /api/public/kittens/${listedKittenId}/updates`, e.message);
    }

    try {
      const { data } = await api(`/api/public/apply-status?cat=${listedKittenId}`, { auth: false });
      if (typeof data.available === 'boolean') {
        pass(`GET /api/public/apply-status (${data.available ? 'available' : data.reason || 'unavailable'})`);
      } else {
        fail('GET /api/public/apply-status', JSON.stringify(data));
      }
    } catch (e) {
      fail('GET /api/public/apply-status', e.message);
    }

    try {
      const { data } = await api(`/api/public/apply-status?kittenId=${listedKittenId}`, { auth: false });
      if (typeof data.available === 'boolean') {
        pass(`GET /api/public/apply-status?kittenId= (${data.available ? 'available' : data.reason || 'unavailable'})`);
      } else {
        fail('GET /api/public/apply-status?kittenId=', JSON.stringify(data));
      }
    } catch (e) {
      fail('GET /api/public/apply-status?kittenId=', e.message);
    }
  } else {
    fail('Public kitten updates / apply-status', 'No listed kitten available');
  }

  try {
    const { data } = await api('/api/kittens/spreadsheet');
    if (Array.isArray(data?.rows)) pass(`GET /api/kittens/spreadsheet (${data.rows.length} rows)`);
    else fail('GET /api/kittens/spreadsheet', JSON.stringify(data));

    const row = data?.rows?.[0];
    if (row?.id && row.breed != null) {
      const { data: patched, response } = await api('/api/kittens/spreadsheet', {
        method: 'PATCH',
        body: { id: row.id, field: 'breed', value: row.breed },
      });
      if (response.ok && patched?.row?.id === row.id && patched.row.breed === row.breed) {
        pass(`PATCH /api/kittens/spreadsheet restore cell id=${row.id}`);
      } else {
        fail('PATCH /api/kittens/spreadsheet restore cell', JSON.stringify(patched));
      }
    }
  } catch (e) {
    fail('GET /api/kittens/spreadsheet', e.message);
  }

  if (qaKittenId) {
    try {
      await api(`/api/kittens/${qaKittenId}/send-email`, {
        method: 'POST',
        body: {},
        expectStatus: 400,
      });
      pass(`POST /api/kittens/${qaKittenId}/send-email rejects empty payload`);
    } catch (e) {
      fail('POST /api/kittens/:id/send-email validation', e.message);
    }
  }

  await restoreKittenPublishing(qaKittenId, kittenPublishSnapshot);
  await cleanupQaArtifacts({
    createdContractId,
    createdOnboardingId,
    createdApplicationId,
  });
  await prisma.$disconnect();
  printSummary();
  process.exit(results.some((r) => !r.ok) ? 1 : 0);
}

function printSummary() {
  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${'='.repeat(50)}`);
  console.log(`QA Summary: ${passed}/${results.length} passed`);
  if (failed.length) {
    console.log('\nFailures:');
    failed.forEach((f) => console.log(`  - ${f.name}: ${f.detail}`));
  }
  console.log('');
}

run().catch(async (err) => {
  console.error(err);
  try {
    await restoreKittenPublishing(qaKittenId, kittenPublishSnapshot);
    await cleanupQaArtifacts({
      createdContractId,
      createdOnboardingId,
      createdApplicationId,
    });
  } catch (cleanupError) {
    console.warn(`  !!    Cleanup after failure: ${cleanupError.message}`);
  }
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
