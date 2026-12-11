import { reportMissingCommit } from 'utils/server/reportMissingCommit';

import { createPodcastIndexConfig } from './podcastIndex';

vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }));
vi.mock('utils/server/reportMissingCommit', () => ({
  reportMissingCommit: vi.fn(),
}));

describe('podcastIndex', () => {
  describe('createPodcastIndexConfig', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.mocked(reportMissingCommit).mockClear();
    });

    it('should check the deploy for a missing commit when it creates a config', () => {
      vi.stubEnv('NEXT_PUBLIC_PODCAST_INDEX_API_KEY', 'test-api-key');
      vi.stubEnv('NEXT_PUBLIC_PODCAST_INDEX_API_SECRET', 'test-api-secret');

      expect(createPodcastIndexConfig()?.userAgent).toBe(
        'PodMonsterWebFetcher/dev (+https://pod.monster)',
      );
      expect(reportMissingCommit).toHaveBeenCalledOnce();
    });
  });
});
