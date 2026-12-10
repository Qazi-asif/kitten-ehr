import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  fosterWeightLoggedBy,
  isFosterLoggedWeight,
  isHeicDocument,
  isPendingFosterPhoto,
  parseFosterWeightGrams,
} from '../src/utils/fosterSubmissions.js';
import { listingUpdateForStatusChange } from '../src/utils/publishTargets.js';
import { isPhotoDocument } from '../src/utils/photoDocuments.js';

const upload = {
  kind: 'FILE',
  submittedByFosterId: 4,
  docType: 'Photo Update',
  fileName: 'cat.jpg',
  fileUrl: '/uploads/kittens/1/a.jpg',
};

describe('foster photo review', () => {
  it('holds portal photos for review and off the public gallery', () => {
    assert.equal(isPendingFosterPhoto(upload), true);
    assert.equal(isPhotoDocument(upload), false);
  });

  it('ignores staff files, vet records, PDFs and reviewed photos', () => {
    assert.equal(isPendingFosterPhoto({ ...upload, submittedByFosterId: null }), false);
    assert.equal(isPendingFosterPhoto({ ...upload, docType: 'Vet Record' }), false);
    assert.equal(isPendingFosterPhoto({ ...upload, fileName: 'a.pdf', fileUrl: '/uploads/a.pdf' }), false);
    assert.equal(isPendingFosterPhoto({ ...upload, kind: 'PHOTO' }), false);
  });

  it('judges HEIC by the stored file', () => {
    assert.equal(isHeicDocument({ fileName: 'a.jpg', fileUrl: '/uploads/a.heic' }), true);
    assert.equal(isHeicDocument({ fileName: 'a.heic', fileUrl: '/uploads/a.jpg' }), false);
  });
});

describe('foster weights', () => {
  it('accepts plausible weights only', () => {
    assert.equal(parseFosterWeightGrams(850), 850);
    assert.equal(parseFosterWeightGrams('850.5'), 850.5);
    for (const bad of [0, -5, 2, 20000, '', null, undefined, 'abc', '5 lb', {}, []]) {
      assert.equal(parseFosterWeightGrams(bad), null);
    }
  });

  it('tags entries with the foster id', () => {
    const loggedBy = fosterWeightLoggedBy({ id: 12, name: 'Jane Doe' });
    assert.equal(loggedBy, 'Jane Doe (foster #12)');
    assert.equal(isFosterLoggedWeight({ loggedBy }), true);
    assert.equal(isFosterLoggedWeight({ loggedBy: 'Admin' }), false);
  });
});

describe('website listing on status change', () => {
  it('lists a cat entering a public status and leaves other moves alone', () => {
    assert.deepEqual(listingUpdateForStatusChange('Medical Hold', 'In Foster Care'), { isListedOnWebsite: true });
    assert.deepEqual(listingUpdateForStatusChange('Available for Adoption', 'In Foster Care'), {});
    assert.deepEqual(listingUpdateForStatusChange('In Foster Care', 'Adopted'), {});
  });
});

describe('recently deleted photos', () => {
  it('keeps deleted photos out of every gallery and public lookup', async () => {
    const { isDeletedPhoto } = await import('../src/utils/photoDocuments.js');
    const deleted = { kind: 'FILE', docType: 'Deleted Photo', fileUrl: '/uploads/a.jpg', isPrimaryPhoto: false };
    assert.equal(isDeletedPhoto(deleted), true);
    assert.equal(isPhotoDocument(deleted), false);
    // Some public queries select no `kind` column; the doc type alone must keep it out.
    const { kind, ...withoutKind } = deleted;
    assert.equal(isPhotoDocument(withoutKind), false);
    assert.equal(isPendingFosterPhoto({ ...deleted, submittedByFosterId: 3 }), false);
  });
});
