import type { ApiResponse } from 'podcastdx-client/src/types';

import { BASE_API_URL, PATH_EPISODES_BY_GUID } from './constants';
import { getHeaders } from './getHeaders';
import type { PodcastIndexConfig } from './types';
import { request } from './utils/request';

/**
 * The call finds the episode by `itemGuid` in the feed that `feed` selects, and sets no `fulltext`.
 */
export async function episodeByFeedGuid(
  itemGuid: string,
  feed: { feedGuid: string } | { feedId: number },
  config: PodcastIndexConfig,
): Promise<ApiResponse.EpisodeById> {
  const url = new URL(PATH_EPISODES_BY_GUID, BASE_API_URL);
  url.searchParams.set('guid', itemGuid);

  if ('feedId' in feed) {
    url.searchParams.set('feedid', `${feed.feedId}`);
  } else {
    url.searchParams.set('podcastguid', feed.feedGuid);
  }

  const httpOptions = {
    headers: getHeaders(config),
    method: 'get',
  };

  return await request<ApiResponse.EpisodeById>(url.toString(), httpOptions);
}
