import {
  type StartEpisodeOptions,
  useMediaContext,
} from 'contexts/MediaContext';

type UsePlayEpisodeAtOptions = Pick<
  StartEpisodeOptions,
  'episode' | 'episodeImageDimensions' | 'isVideo'
>;

/**
 * Returns a function that starts the episode through `startEpisode` of the
 * player. The play button and the prompt of a share link use it. The
 * function takes the optional start time, and `startEpisode` holds the start
 * rules.
 */
export const usePlayEpisodeAt = ({
  episode,
  episodeImageDimensions,
  isVideo,
}: UsePlayEpisodeAtOptions) => {
  const { startEpisode } = useMediaContext();

  return async (startTime?: number) => {
    await startEpisode({
      episode,
      episodeImageDimensions,
      isVideo,
      startTime,
    });
  };
};
