import prisma from '../lib/prisma.js';
import { formatExternalId } from '../utils/kittenScope.js';

// Runs on every boot. It must never touch isListedOnWebsite: listing is set when
// a cat is created or changes status, and re-listing here would undo the choice
// of staff who hid a cat.
export async function backfillListingFields() {
  const missingExternal = await prisma.kitten.findMany({
    where: { OR: [{ externalId: null }, { externalId: '' }] },
    select: { id: true },
  });

  for (const kitten of missingExternal) {
    await prisma.kitten.update({
      where: { id: kitten.id },
      data: { externalId: formatExternalId(kitten.id) },
    });
  }

  return { externalIds: missingExternal.length };
}
