const COMMIT_SHA = '3f2a9c1d8e7b6a5f4e3d2c1b0a9f8e7d6c5b4a39';

// The browser project replaces `process.env` with an empty object, so only
// the node project can set the commit.
describe('userAgent', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('should build the user agent from NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA', async () => {
    vi.stubEnv('NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA', COMMIT_SHA);
    vi.resetModules();

    const { USER_AGENT } = await import('./userAgent');

    expect(USER_AGENT).toBe(
      'PodMonsterWebFetcher/3f2a9c1 (+https://pod.monster)',
    );
  });
});
