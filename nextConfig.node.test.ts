import nextConfig from './next.config.mjs';

describe('next.config.mjs', () => {
  it('should send only the origin as the referrer from every path', async () => {
    expect(await nextConfig.headers?.()).toEqual([
      {
        headers: [{ key: 'Referrer-Policy', value: 'strict-origin' }],
        source: '/:path*',
      },
    ]);
  });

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
