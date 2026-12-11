import { captureMessage } from '@sentry/nextjs';

vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }));

const COMMIT_SHA = '3f2a9c1d8e7b6a5f4e3d2c1b0a9f8e7d6c5b4a39';

// The reporter reports one time for each module instance, and
// `utils/userAgent` reads the commit at import. Thus, each case imports fresh
// modules.
async function reportTwiceWithFreshModules({
  commitSha,
  vercelEnv,
}: {
  commitSha: string | undefined;
  vercelEnv: string | undefined;
}) {
  vi.stubEnv('NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA', commitSha);
  vi.stubEnv('VERCEL_ENV', vercelEnv);
  vi.resetModules();

  const { reportMissingCommit } = await import('./reportMissingCommit');

  reportMissingCommit();
  reportMissingCommit();

  return vi.mocked(captureMessage).mock.calls;
}

describe('reportMissingCommit', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.mocked(captureMessage).mockClear();
  });

  it.each(['production', 'preview'])(
    'should report a missing commit one time on a %s deploy',
    async (vercelEnv) => {
      expect(
        await reportTwiceWithFreshModules({ commitSha: undefined, vercelEnv }),
      ).toEqual([['user_agent_commit_missing', { level: 'warning' }]]);
    },
  );

  it.each(['production', 'preview'])(
    'should report nothing on a %s deploy with a commit',
    async (vercelEnv) => {
      expect(
        await reportTwiceWithFreshModules({ commitSha: COMMIT_SHA, vercelEnv }),
      ).toEqual([]);
    },
  );

  it.each<[string, string | undefined]>([
    ['a local run with VERCEL_ENV set to development', 'development'],
    ['a run with no VERCEL_ENV', undefined],
  ])('should report nothing on %s', async (_, vercelEnv) => {
    expect(
      await reportTwiceWithFreshModules({ commitSha: undefined, vercelEnv }),
    ).toEqual([]);
  });
});
