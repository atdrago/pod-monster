import {
  getAuthorLine,
  getShareSummary,
  getCoverAltText,
  getEpisodeNumberText,
  getEpisodeWords,
  getListLinkText,
  getPagePlayButtonLabel,
  getPagePlayButtonText,
  getPlayRowInfoLabel,
  getPlayRowStateText,
  getRowsHeading,
  LIST_WORDS,
  TRACK_CONTROL_WORDS,
} from './mediumWords';

describe('mediumWords', () => {
  describe('getRowsHeading', () => {
    it('should give "Episodes" for a standard show', () => {
      expect(getRowsHeading({ mediumKind: 'standard' })).toBe('Episodes');
    });

    it('should give no heading for an album', () => {
      expect(getRowsHeading({ mediumKind: 'music' })).toBeUndefined();
    });

    it('should give no heading for a musicL list, and "Episodes" for each other list', () => {
      expect(
        getRowsHeading({ isMusicList: true, mediumKind: 'list' }),
      ).toBeUndefined();
      expect(getRowsHeading({ isMusicList: false, mediumKind: 'list' })).toBe(
        'Episodes',
      );
    });
  });

  describe('getAuthorLine', () => {
    it('should name the author of a musicL list as the maker of a playlist', () => {
      expect(
        getAuthorLine({
          author: 'Chad F',
          isMusicList: true,
          mediumKind: 'list',
        }),
      ).toBe('A Playlist by Chad F');
    });

    it('should name the author of each other list as the maker of a list', () => {
      expect(
        getAuthorLine({
          author: 'Example Author',
          isMusicList: false,
          mediumKind: 'list',
        }),
      ).toBe('A List by Example Author');
      expect(
        getAuthorLine({ author: 'Example Author', mediumKind: 'list' }),
      ).toBe('A List by Example Author');
    });

    it('should give the author alone for an album and a standard show', () => {
      expect(
        getAuthorLine({ author: 'Example Author', mediumKind: 'music' }),
      ).toBe('Example Author');
      expect(
        getAuthorLine({ author: 'Example Author', mediumKind: 'standard' }),
      ).toBe('Example Author');
    });
  });

  describe('getShareSummary', () => {
    it('should name the author and the number of tracks of a musicL list', () => {
      expect(
        getShareSummary({
          author: 'Example Author',
          isMusicList: true,
          mediumKind: 'list',
          trackCount: 2085,
        }),
      ).toBe('A Playlist by Example Author · 2,085 tracks');
    });

    it('should give the singular for one track', () => {
      expect(
        getShareSummary({
          author: 'Example Author',
          isMusicList: true,
          mediumKind: 'list',
          trackCount: 1,
        }),
      ).toBe('A Playlist by Example Author · 1 track');
    });

    it('should give only the number of tracks when the musicL list has no author', () => {
      expect(
        getShareSummary({
          author: '',
          isMusicList: true,
          mediumKind: 'list',
          trackCount: 0,
        }),
      ).toBe('0 tracks');
      expect(
        getShareSummary({
          isMusicList: true,
          mediumKind: 'list',
          trackCount: 3,
        }),
      ).toBe('3 tracks');
    });

    it('should give no line for each other list, an album, and a standard show', () => {
      expect(
        getShareSummary({
          author: 'Example Author',
          mediumKind: 'list',
          trackCount: 3,
        }),
      ).toBeUndefined();
      expect(
        getShareSummary({
          author: 'Example Author',
          mediumKind: 'music',
          trackCount: 3,
        }),
      ).toBeUndefined();
      expect(
        getShareSummary({
          author: 'Example Author',
          mediumKind: 'standard',
          trackCount: 3,
        }),
      ).toBeUndefined();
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

  describe('TRACK_CONTROL_WORDS', () => {
    it('should name the track controls of a song', () => {
      expect(TRACK_CONTROL_WORDS).toEqual({
        nextLabel: 'Next song',
        previousLabel: 'Previous song',
      });
    });
  });

  describe('getPlayRowInfoLabel', () => {
    it('should give "Go to Song" for a track, and "Go to Episode" for each other play row', () => {
      expect(getPlayRowInfoLabel({ isTrack: true })).toBe('Go to Song');
      expect(getPlayRowInfoLabel({ isTrack: false })).toBe('Go to Episode');
    });
  });

  describe('getPlayRowStateText', () => {
    it('should give "Playing" for the pause mark, "Paused" for the play mark, and "Loading" for the load mark', () => {
      expect(getPlayRowStateText('pause')).toBe('Playing');
      expect(getPlayRowStateText('play')).toBe('Paused');
      expect(getPlayRowStateText('load')).toBe('Loading');
    });

    it('should give no state for a row with no mark', () => {
      expect(getPlayRowStateText('none')).toBeUndefined();
    });
  });

  describe('getListLinkText', () => {
    it('should give "Go to Playlist" for a musicL list, and "Go to List" for each other list', () => {
      expect(getListLinkText({ isMusicList: true })).toBe('Go to Playlist');
      expect(getListLinkText({ isMusicList: false })).toBe('Go to List');
    });
  });

  describe('getPagePlayButtonText', () => {
    it('should give "Pause" in the pause state, and "Play" in each other state', () => {
      expect(getPagePlayButtonText('pause')).toBe('Pause');
      expect(getPagePlayButtonText('play')).toBe('Play');
      expect(getPagePlayButtonText('loading')).toBe('Play');
    });
  });

  describe('getPagePlayButtonLabel', () => {
    it('should name the title of the show with the verb of the state', () => {
      expect(
        getPagePlayButtonLabel({ state: 'play', title: 'Road Trip Mix' }),
      ).toBe('Play "Road Trip Mix"');
      expect(
        getPagePlayButtonLabel({ state: 'pause', title: 'Road Trip Mix' }),
      ).toBe('Pause "Road Trip Mix"');
    });

    it('should give "Loading" with no title while the button loads', () => {
      expect(
        getPagePlayButtonLabel({ state: 'loading', title: 'Road Trip Mix' }),
      ).toBe('Loading');
    });
  });
});
