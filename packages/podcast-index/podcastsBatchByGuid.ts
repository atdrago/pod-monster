import type { ApiResponse, PIApiPodcast } from 'podcastdx-client/src/types';

import { BASE_API_URL, PATH_PODCASTS_BATCH_BY_GUID } from './constants';
import { getHeaders } from './getHeaders';
import type { PodcastIndexConfig } from './types';
import { request } from './utils/request';

/**
 * The answer has no row for a guid that the index does not know.
 */
export interface PodcastsBatchByGuidResponse {
  allFound: boolean;
  description: string;
  feeds: Array<PIApiPodcast>;
  found: number;
  status: ApiResponse.Status;
}

export async function podcastsBatchByGuid(
  feedGuids: ReadonlyArray<string>,
  config: PodcastIndexConfig,
): Promise<PodcastsBatchByGuidResponse> {
  const url = new URL(PATH_PODCASTS_BATCH_BY_GUID, BASE_API_URL);

  const httpOptions = {
    body: JSON.stringify(feedGuids),
    headers: { ...getHeaders(config), 'Content-Type': 'application/json' },
    method: 'post',
  };

  return await request<PodcastsBatchByGuidResponse>(
    url.toString(),
    httpOptions,
  );
}
