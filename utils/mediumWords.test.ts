import {
  getCoverAltText,
  getEpisodeNumberText,
  getEpisodeWords,
  getRowsHeading,
  LIST_WORDS,
} from './mediumWords';

describe('mediumWords', () => {
  describe('getRowsHeading', () => {
    it('should give "Episodes" for a standard show', () => {
      expect(getRowsHeading({ mediumKind: 'standard' })).toBe('Episodes');
    });

    it('should give "Songs" for an album', () => {
      expect(getRowsHeading({ mediumKind: 'music' })).toBe('Songs');
    });

    it('should give "Songs" for a musicL list, and "Episodes" for each other list', () => {
      expect(getRowsHeading({ isMusicList: true, mediumKind: 'list' })).toBe(
        'Songs',
      );
      expect(getRowsHeading({ isMusicList: false, mediumKind: 'list' })).toBe(
        'Episodes',
      );
    });
  });

  describe('getCoverAltText', () => {
    it('should name the podcast artwork of a standard show', () => {
      expect(
        getCoverAltText({ mediumKind: 'standard', title: 'Example Show' }),
      ).toBe('Podcast artwork for "Example Show"');
    });

    it('should name the album artwork of an album', () => {
      expect(
        getCoverAltText({ mediumKind: 'music', title: 'Example Album' }),
      ).toBe('Album artwork for "Example Album"');
    });

    it('should name the playlist artwork of a musicL list, and the list artwork of each other list', () => {
      expect(
        getCoverAltText({
          isMusicList: true,
          mediumKind: 'list',
          title: 'Example Playlist',
        }),
      ).toBe('Playlist artwork for "Example Playlist"');
      expect(
        getCoverAltText({
          isMusicList: false,
          mediumKind: 'list',
          title: 'Example List',
        }),
      ).toBe('List artwork for "Example List"');
    });
  });

  describe('getEpisodeNumberText', () => {
    it('should give the season and the episode of a standard episode', () => {
      expect(
        getEpisodeNumberText({
          episodeNumber: 3,
          feedMediumKind: 'standard',
          seasonNumber: 2,
        }),
      ).toBe('Season 2, Episode 3');
    });

    it('should give the season alone, or the episode alone, of a standard episode', () => {
      expect(
        getEpisodeNumberText({ feedMediumKind: 'standard', seasonNumber: 2 }),
      ).toBe('Season 2');
      expect(
        getEpisodeNumberText({ episodeNumber: 3, feedMediumKind: 'standard' }),
      ).toBe('Episode 3');
    });

    it('should give the track and no season of a song', () => {
      expect(
        getEpisodeNumberText({
          episodeNumber: 3,
          feedMediumKind: 'music',
          seasonNumber: 2,
        }),
      ).toBe('Track 3');
    });

    it('should give no text for a song with no track', () => {
      expect(
        getEpisodeNumberText({ feedMediumKind: 'music', seasonNumber: 2 }),
      ).toBeUndefined();
    });

    it('should give no text for an episode with no numbers, or with the numbers 0', () => {
      expect(
        getEpisodeNumberText({ feedMediumKind: 'standard' }),
      ).toBeUndefined();
      expect(
        getEpisodeNumberText({
          episodeNumber: 0,
          feedMediumKind: 'standard',
          seasonNumber: 0,
        }),
      ).toBeUndefined();
      expect(
        getEpisodeNumberText({ episodeNumber: 0, feedMediumKind: 'music' }),
      ).toBeUndefined();
    });
  });

  describe('getEpisodeWords', () => {
    it('should give the podcast words for an episode of a standard show', () => {
      expect(getEpisodeWords('standard')).toEqual({
        artworkAltText: 'Podcast episode or chapter artwork',
        loadFailureText: 'Failed to load episode. Press play to retry.',
        pauseLabel: 'Pause podcast',
        playLabel: 'Play podcast',
      });
    });

    it('should give the song words for an episode of an album', () => {
      expect(getEpisodeWords('music')).toEqual({
        artworkAltText: 'Song or chapter artwork',
        loadFailureText: 'Failed to load song. Press play to retry.',
        pauseLabel: 'Pause song',
        playLabel: 'Play song',
      });
    });

    it('should give the podcast words for the kind `list`', () => {
      expect(getEpisodeWords('list')).toEqual(getEpisodeWords('standard'));
    });
  });

  describe('LIST_WORDS', () => {
    it('should hold the words of a list page', () => {
      expect(LIST_WORDS).toEqual({
        emptyList: 'This list has no entries yet.',
        retryRow: "Couldn't load this one. Press to try again.",
        unavailableRow: 'Unavailable',
      });
    });
  });
});
