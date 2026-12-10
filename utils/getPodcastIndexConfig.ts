import type { PodcastIndexConfig } from '@atdrago/podcast-index';

import { USER_AGENT } from 'utils/userAgent';

export const getPodcastIndexConfig = (
  authTime: number,
  authToken: string,
): PodcastIndexConfig => {
  return {
    apiKey: process.env.NEXT_PUBLIC_PODCAST_INDEX_API_KEY,
    authTime,
    authToken,
    userAgent: USER_AGENT,
  };
};
