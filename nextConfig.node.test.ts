import nextConfig from './next.config.mjs';

describe('next.config.mjs', () => {
  it('should rewrite /monitoring to Sentry', async () => {
    const rewrites = await nextConfig.rewrites?.();

    expect(rewrites).toContainEqual(
      expect.objectContaining({
        destination: expect.stringContaining('.ingest.sentry.io/'),
        source: '/monitoring(/?)',
      }),
    );
  });
});
