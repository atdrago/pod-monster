import { captureMessage } from '@sentry/nextjs';
import { NextRequest, NextResponse } from 'next/server';

import type { ListEntriesResponse, ListEntryPair } from 'types/ListEntry';
import { toListEntryPair } from 'utils/server/listEntries';
import { isRecord } from 'utils/server/podcastIndex';
import { resolveListEntries } from 'utils/server/resolveListEntries';

import { PRIVATE_CACHE_CONTROL } from '../proxyResponse';

// KTD7. A body with more pairs gets 400.
const MAX_PAIRS_PER_CALL = 25;

export const maxDuration = 15;

type ListEntriesErrorCode = 'invalid_body' | 'lookup_failed';

interface ListEntriesErrorResponse {
  error: { code: ListEntriesErrorCode };
}

/**
 * Answers one page of entries of a list feed (KTD4). The body holds only the
 * guids of each entry, so a guid stays out of the address and out of the
 * request log of the host.
 */
// eslint-disable-next-line @typescript-eslint/naming-convention -- Next.js routes a request by the name of the HTTP method.
export async function POST(
  request: NextRequest,
): Promise<NextResponse<ListEntriesErrorResponse | ListEntriesResponse>> {
  let body: unknown;

  // A body that is not JSON is an error of the client, so the route logs
  // nothing.
  try {
    body = await request.json();
  } catch {
    return createErrorResponse('invalid_body', 400);
  }

  const pairs = parsePairs(body);

  if (pairs === null) {
    return createErrorResponse('invalid_body', 400);
  }

  try {
    const entries = await resolveListEntries(pairs);

    return NextResponse.json(
      { entries },
      { headers: { 'Cache-Control': PRIVATE_CACHE_CONTROL }, status: 200 },
    );
  } catch (error) {
    // The message of an error can quote a guid (R22), so the event holds only
    // the name of the error.
    captureMessage('list_entries_route_failed', {
      extra: { errorName: error instanceof Error ? error.name : typeof error },
      level: 'error',
    });

    return createErrorResponse('lookup_failed', 500);
  }
}

function createErrorResponse(
  code: ListEntriesErrorCode,
  status: number,
): NextResponse<ListEntriesErrorResponse> {
  return NextResponse.json(
    { error: { code } },
    { headers: { 'Cache-Control': PRIVATE_CACHE_CONTROL }, status },
  );
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

/**
 * Returns a pair for each entry, or `null` for a body of another shape. A
 * malformed pair becomes an empty pair (KTD2), so it adds no guid to an index
 * call or to a cache key.
 */
function parsePairs(body: unknown): Array<ListEntryPair> | null {
  if (!isRecord(body) || !Array.isArray(body.entries)) {
    return null;
  }

  const entries: Array<unknown> = body.entries;

  if (entries.length === 0 || entries.length > MAX_PAIRS_PER_CALL) {
    return null;
  }

  const pairs: Array<ListEntryPair> = [];

  for (const entry of entries) {
    if (
      !isRecord(entry) ||
      !isOptionalString(entry.feedGuid) ||
      !isOptionalString(entry.itemGuid)
    ) {
      return null;
    }

    pairs.push(toListEntryPair(entry.feedGuid, entry.itemGuid));
  }

  return pairs;
}
