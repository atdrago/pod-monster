import { isMediumKind, isMusicListMedium, toMediumKind } from './mediumKind';

describe('mediumKind', () => {
  describe('toMediumKind', () => {
    it.each([
      'musicL',
      'MUSICL',
      '  podcastL \n',
      'publisherL',
      'audiobookL',
      'blogL',
      'courseL',
      'filmL',
      'newsletterL',
      'videoL',
      'mixed',
      'mixedL',
      'MIXED',
    ])('should give list for %j', (medium) => {
      expect(toMediumKind(medium)).toBe('list');
    });

    it.each(['music', 'Music', ' MUSIC '])(
      'should give music for %j',
      (medium) => {
        expect(toMediumKind(medium)).toBe('music');
      },
    );

    it.each([
      'podcast',
      'publisher',
      'L',
      'musical',
      'audiobook',
      'unknownL',
      '',
      '   ',
    ])('should give standard for %j', (medium) => {
      expect(toMediumKind(medium)).toBe('standard');
    });

    it('should give standard for no medium and for a value that is not text', () => {
      expect(toMediumKind(undefined)).toBe('standard');
      expect(toMediumKind(null)).toBe('standard');
      expect(toMediumKind(42)).toBe('standard');
    });
  });

  describe('isMusicListMedium', () => {
    it('should give true for musicL with any case and spaces around it', () => {
      expect(isMusicListMedium('musicL')).toBe(true);
      expect(isMusicListMedium(' MUSICL ')).toBe(true);
    });

    it('should give false for each other medium', () => {
      expect(isMusicListMedium('music')).toBe(false);
      expect(isMusicListMedium('podcastL')).toBe(false);
      expect(isMusicListMedium('mixedL')).toBe(false);
      expect(isMusicListMedium(undefined)).toBe(false);
      expect(isMusicListMedium(null)).toBe(false);
    });
  });

  describe('isMediumKind', () => {
    it.each(['list', 'music', 'standard'])(
      'should give true for the medium kind %s',
      (mediumKind) => {
        expect(isMediumKind(mediumKind)).toBe(true);
      },
    );

    it.each(['Music', 'musicL', '', 'toString', undefined, null, 1])(
      'should give false for %s',
      (value) => {
        expect(isMediumKind(value)).toBe(false);
      },
    );
  });
});
