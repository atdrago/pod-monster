import { getPodcastIndexConfig } from './getPodcastIndexConfig';

describe('getPodcastIndexConfig', () => {
  // The browser project has an empty `process.env`, as the browser bundle of
  // the search box has no `npm_package_version`.
  it('should give a defined user agent in the browser', () => {
    expect(getPodcastIndexConfig(1, 'token').userAgent).toBe(
      'PodMonsterWebFetcher/dev (+https://pod.monster)',
    );
  });
});
