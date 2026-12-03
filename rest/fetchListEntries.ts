import type {
  ListEntriesResponse,
  ListEntryAnswer,
  ListEntryPair,
} from 'types/ListEntry';
import { request } from 'utils/request';

// KTD7. One browser tab sends at most 2 requests at one time, so one list
// cannot use up the limits of the route.
const MAX_REQUESTS_IN_FLIGHT = 2;

let requestsInFlightCount = 0;
const waitingRequestStarts: Array<() => void> = [];

async function waitForRequestSlot(): Promise<void> {
  if (requestsInFlightCount < MAX_REQUESTS_IN_FLIGHT) {
    requestsInFlightCount += 1;

    return;
  }

  await new Promise<void>((resolve) => {
    waitingRequestStarts.push(resolve);
  });
}

// A freed slot goes to the request that waited longest. The count stays the
// same, because that request takes the slot.
function releaseRequestSlot(): void {
  const startNextRequest = waitingRequestStarts.shift();

  if (startNextRequest === undefined) {
    requestsInFlightCount -= 1;
  } else {
    startNextRequest();
  }
}

/**
 * Asks the route for the answers of one page of entries of a list feed. The
 * answers have the order of the pairs.
 */
export const fetchListEntries = async (
  pairs: ReadonlyArray<ListEntryPair>,
): Promise<Array<ListEntryAnswer>> => {
  const listEntriesUrl = new URL(
    '/api/podcasts/list-entries',
    process.env.NEXT_PUBLIC_BASE_URL,
  );

  await waitForRequestSlot();

  try {
    const { entries } = await request<ListEntriesResponse>(
      listEntriesUrl.toString(),
      {
        body: JSON.stringify({ entries: pairs }),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      },
    );

    return entries;
  } finally {
    releaseRequestSlot();
  }
};
