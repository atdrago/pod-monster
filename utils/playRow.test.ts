import { isTrackRow } from './playRow';

describe('isTrackRow', () => {
  it('should make a row a track when its show is a music show', () => {
    expect(isTrackRow({ isMusicList: false, showMediumKind: 'music' })).toBe(
      true,
    );
    expect(isTrackRow({ showMediumKind: 'music' })).toBe(true);
  });

  it('should make a row a track when its list is a music list', () => {
    expect(isTrackRow({ isMusicList: true, showMediumKind: 'standard' })).toBe(
      true,
    );
    expect(isTrackRow({ isMusicList: true, showMediumKind: undefined })).toBe(
      true,
    );
  });

  it('should not make a row a track in each other case', () => {
    expect(isTrackRow({ isMusicList: false, showMediumKind: 'standard' })).toBe(
      false,
    );
    expect(isTrackRow({ isMusicList: false, showMediumKind: 'list' })).toBe(
      false,
    );
    expect(isTrackRow({ showMediumKind: undefined })).toBe(false);
  });
});
