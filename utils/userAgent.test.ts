import { getUserAgent, getUserAgentVersion, USER_AGENT } from './userAgent';

const COMMIT_SHA = '3f2a9c1d8e7b6a5f4e3d2c1b0a9f8e7d6c5b4a39';

describe('userAgent', () => {
  it('should give the first 7 characters of a full commit hash', () => {
    expect(getUserAgent(COMMIT_SHA)).toBe(
      'PodMonsterWebFetcher/3f2a9c1 (+https://pod.monster)',
    );
  });

  it('should give a short commit hash in lowercase', () => {
    expect(getUserAgentVersion('3F2A9C1')).toBe('3f2a9c1');
  });

  it.each<[string, string | undefined]>([
    ['no value', undefined],
    ['an empty value', ''],
    ['a hash with fewer than 7 characters', '3f2a9c'],
    ['a hash with more than 40 characters', `${COMMIT_SHA}0`],
    ['a value that is not a hash', 'main'],
  ])('should give dev for %s', (_, commitSha) => {
    expect(getUserAgentVersion(commitSha)).toBe('dev');
    expect(getUserAgent(commitSha)).toBe(
      'PodMonsterWebFetcher/dev (+https://pod.monster)',
    );
  });

  it('should give dev in a browser bundle with no commit', () => {
    expect(USER_AGENT).toBe('PodMonsterWebFetcher/dev (+https://pod.monster)');
  });
});
