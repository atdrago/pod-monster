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

async function waitForRequestSlot(signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();

  if (requestsInFlightCount < MAX_REQUESTS_IN_FLIGHT) {
    requestsInFlightCount += 1;

    return;
  }

  await new Promise<void>((resolve, reject) => {
    waitingRequestStarts.push(resolve);
    signal.addEventListener(
      'abort',
      () => {
        const waitingIndex = waitingRequestStarts.indexOf(resolve);

        // A request that has its slot stops through the signal of `fetch`.
        if (waitingIndex === -1) {
          return;
        }

        waitingRequestStarts.splice(waitingIndex, 1);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

// A freed slot goes to the newest waiting request. The block that asked last
// is usually the block in view, and the blocks that the visitor scrolled past
// wait. The count stays the same, because that request takes the slot.
function releaseRequestSlot(): void {
  const startNextRequest = waitingRequestStarts.pop();

  if (startNextRequest === undefined) {
    requestsInFlightCount -= 1;
  } else {
    startNextRequest();
  }
}

/**
 * Asks the route for the answers of one page of entries of a list feed. The
 * answers have the order of the pairs. When `signal` aborts, a waiting request
 * leaves the queue, and a request in flight stops.
 */
export const fetchListEntries = async (
  pairs: ReadonlyArray<ListEntryPair>,
  signal: AbortSignal,
): Promise<Array<ListEntryAnswer>> => {
  const listEntriesUrl = new URL(
    '/api/podcasts/list-entries',
    process.env.NEXT_PUBLIC_BASE_URL,
  );

  await waitForRequestSlot(signal);

  try {
    const { entries } = await request<ListEntriesResponse>(
      listEntriesUrl.toString(),
      {
        body: JSON.stringify({ entries: pairs }),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
        signal,
      },
    );

    return entries;
  } finally {
    releaseRequestSlot();
  }
};
