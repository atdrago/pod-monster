import { searchByTerm } from '@atdrago/podcast-index';
import { reportMissingCommit } from 'utils/server/reportMissingCommit';

import Page from './page';

vi.mock('@atdrago/podcast-index', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@atdrago/podcast-index')>()),
  searchByTerm: vi.fn(),
}));
vi.mock('utils/server/reportMissingCommit', () => ({
  reportMissingCommit: vi.fn(),
}));
vi.mock('./HomePage', () => ({ HomePage: () => null }));

describe('Page', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_PODCAST_INDEX_API_KEY', 'test-api-key');
    vi.stubEnv('NEXT_PUBLIC_PODCAST_INDEX_API_SECRET', 'test-api-secret');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.mocked(reportMissingCommit).mockClear();
    vi.mocked(searchByTerm).mockClear();
  });

  it('should check the deploy for a missing commit before a search on the server', async () => {
    await Page({ searchParams: Promise.resolve({ term: 'news' }) });

    expect(reportMissingCommit).toHaveBeenCalledOnce();
    expect(searchByTerm).toHaveBeenCalledWith(
      'news',
      expect.objectContaining({
        userAgent: 'PodMonsterWebFetcher/dev (+https://pod.monster)',
      }),
    );
  });

  it('should check nothing when the server makes no search', async () => {
    await Page({ searchParams: Promise.resolve({}) });

    expect(reportMissingCommit).not.toHaveBeenCalled();
    expect(searchByTerm).not.toHaveBeenCalled();
  });
});
