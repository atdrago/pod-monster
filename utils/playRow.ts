import type { MediumKind } from 'utils/mediumKind';

/**
 * A track is an episode of a music show, or an episode entry of a `musicL`
 * list (R11). A track row has no publish date, no time left, and no played
 * mark.
 */
export function isTrackRow({
  isMusicList = false,
  showMediumKind,
}: {
  isMusicList?: boolean;
  showMediumKind: MediumKind | undefined;
}): boolean {
  return isMusicList || showMediumKind === 'music';
}
