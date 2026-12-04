import { getEpisodeStartTime } from './episodeStartTime';

describe('getEpisodeStartTime', () => {
  it('should give the given start time over the saved position', () => {
    expect(
      getEpisodeStartTime({
        feedMediumKind: 'standard',
        savedCurrentTime: 120,
        startTime: 30,
      }),
    ).toBe(30);
  });

  it('should give a given start time of 0 over the saved position', () => {
    expect(
      getEpisodeStartTime({
        feedMediumKind: 'standard',
        savedCurrentTime: 120,
        startTime: 0,
      }),
    ).toBe(0);
  });

  it('should give the saved position when no start time is given', () => {
    expect(
      getEpisodeStartTime({
        feedMediumKind: 'standard',
        savedCurrentTime: 120,
      }),
    ).toBe(120);
  });

  it('should give 0 when no start time is given and no position is saved', () => {
    expect(getEpisodeStartTime({ feedMediumKind: 'standard' })).toBe(0);
  });

  it('should give 0 to a music episode with a saved position and no start time', () => {
    expect(
      getEpisodeStartTime({ feedMediumKind: 'music', savedCurrentTime: 90 }),
    ).toBe(0);
  });

  it('should give the given start time to a music episode', () => {
    expect(
      getEpisodeStartTime({
        feedMediumKind: 'music',
        savedCurrentTime: 90,
        startTime: 30,
      }),
    ).toBe(30);
  });

  it('should give the saved position to an episode of a list feed', () => {
    expect(
      getEpisodeStartTime({ feedMediumKind: 'list', savedCurrentTime: 90 }),
    ).toBe(90);
  });

  describe('at the end', () => {
    it('should give 0 for a saved position 0.5 seconds before the saved duration', () => {
      expect(
        getEpisodeStartTime({
          feedMediumKind: 'standard',
          savedCurrentTime: 3599.5,
          savedDuration: 3600,
        }),
      ).toBe(0);
    });

    it('should give the saved position for a saved position 2 seconds before the saved duration', () => {
      expect(
        getEpisodeStartTime({
          feedMediumKind: 'standard',
          savedCurrentTime: 3598,
          savedDuration: 3600,
        }),
      ).toBe(3598);
    });

    it('should give the saved position for a saved position exactly 1 second before the saved duration', () => {
      expect(
        getEpisodeStartTime({
          feedMediumKind: 'standard',
          savedCurrentTime: 3599,
          savedDuration: 3600,
        }),
      ).toBe(3599);
    });

    it('should give 0 for a saved position at the saved duration', () => {
      expect(
        getEpisodeStartTime({
          feedMediumKind: 'standard',
          savedCurrentTime: 3600,
          savedDuration: 3600,
        }),
      ).toBe(0);
    });

    it('should give 0 for a saved position past the saved duration', () => {
      expect(
        getEpisodeStartTime({
          feedMediumKind: 'standard',
          savedCurrentTime: 3610,
          savedDuration: 3600,
        }),
      ).toBe(0);
    });

    it('should give the saved position when no duration is saved', () => {
      expect(
        getEpisodeStartTime({
          feedMediumKind: 'standard',
          savedCurrentTime: 3610,
        }),
      ).toBe(3610);
    });

    it('should give the saved position when the saved duration is 0', () => {
      expect(
        getEpisodeStartTime({
          feedMediumKind: 'standard',
          savedCurrentTime: 30,
          savedDuration: 0,
        }),
      ).toBe(30);
    });

    it('should give the given start time over the rule', () => {
      expect(
        getEpisodeStartTime({
          feedMediumKind: 'standard',
          savedCurrentTime: 3599.5,
          savedDuration: 3600,
          startTime: 3599.5,
        }),
      ).toBe(3599.5);
    });

    it('should give 0 for an episode of a list feed at its end', () => {
      expect(
        getEpisodeStartTime({
          feedMediumKind: 'list',
          savedCurrentTime: 119.5,
          savedDuration: 120,
        }),
      ).toBe(0);
    });
  });
});
