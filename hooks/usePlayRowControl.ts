import {
  type StartEpisodeOptions,
  useMediaPlaybackContext,
} from 'contexts/MediaContext';
import type { ListEntryOrigin } from 'types/PlayOrder';
import { listOrderOf } from 'utils/playOrder';
import { getPlayRowMark, getPlayRowPress } from 'utils/playRow';

type PlayRowEpisode = StartEpisodeOptions['episode'];

interface PlayRowTarget {
  episode: PlayRowEpisode;
  /**
   * The list entry of a row of a list page. A start from the row gives the
   * list order at its position (R27). A song row of an album page has none.
   */
  listEntry?: ListEntryOrigin;
}

/**
 * The control of the play rows of a page (R45 to R48). A play row reads its
 * mark with `getMark`, and a tap on the row calls `pressPlayRow`. A list
 * component can call `pressPlayRow` with the episode and the list entry of one
 * of its rows, and the press then follows the path of a tap on that row.
 *
 * The hook reads the player only through the playback context (KTD22).
 */
export function usePlayRowControl() {
  const player = useMediaPlaybackContext();

  const getMark = ({
    episode,
    listEntry,
  }: {
    episode: Pick<PlayRowEpisode, 'feedUrl' | 'identity'>;
    listEntry?: Pick<ListEntryOrigin, 'feedUrl' | 'position'>;
  }) => getPlayRowMark({ episode, listEntry, player });

  const pressPlayRow = async ({ episode, listEntry }: PlayRowTarget) => {
    switch (getPlayRowPress({ episode, listEntry, player })) {
      case 'start':
        // The start rule of the Play button of the episode page (R48).
        await player.startEpisode({
          episode,
          isVideo: episode.enclosureType?.includes('video') ?? false,
          listEntry,
        });

        break;
      case 'move':
        // The episode plays on, or stays paused, at its time (R30).
        if (listEntry !== undefined) {
          player.setPlayOrder(listOrderOf(listEntry));
        }

        break;
      case 'toggle':
        await player.playPause();

        break;
      default:
        break;
    }
  };

  return { getMark, pressPlayRow };
}
