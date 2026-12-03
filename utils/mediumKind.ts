/**
 * The kind of a feed from its `podcast:medium` (R1). A `list` feed holds
 * `podcast:remoteItem` entries, a `music` feed is an album, and each other feed
 * is `standard`.
 */
export type MediumKind = 'list' | 'music' | 'standard';

// A new kind without a key here fails the type check, so `isMediumKind`
// cannot miss it.
const MEDIUM_KIND_KEYS: Record<MediumKind, true> = {
  list: true,
  music: true,
  standard: true,
};

// The base media of the `podcast:medium` spec. A base medium with the suffix
// `L` is a list of feeds or items of that medium. `mixed` is a list of any
// media, and the rule also reads `mixedL` as a list.
const LIST_BASE_MEDIA: ReadonlySet<string> = new Set([
  'audiobook',
  'blog',
  'course',
  'film',
  'mixed',
  'music',
  'newsletter',
  'podcast',
  'publisher',
  'video',
]);

/**
 * The medium kind of R1. The compare ignores case and the white space around
 * the medium. An unknown medium and no medium give `standard`.
 */
export function toMediumKind(medium: unknown): MediumKind {
  const normalizedMedium = normalizeMedium(medium);

  if (normalizedMedium === undefined) {
    return 'standard';
  }

  if (normalizedMedium === 'music') {
    return 'music';
  }

  if (
    normalizedMedium === 'mixed' ||
    (normalizedMedium.endsWith('l') &&
      LIST_BASE_MEDIA.has(normalizedMedium.slice(0, -1)))
  ) {
    return 'list';
  }

  return 'standard';
}

/** Whether a value is a medium kind, with the exact case. */
export function isMediumKind(value: unknown): value is MediumKind {
  return (
    typeof value === 'string' && Object.keys(MEDIUM_KIND_KEYS).includes(value)
  );
}

/**
 * Whether a medium is `musicL`, a list of songs. The compare ignores case and
 * the white space around the medium, as `toMediumKind` does.
 */
export function isMusicListMedium(medium: unknown): boolean {
  return normalizeMedium(medium) === 'musicl';
}

function normalizeMedium(medium: unknown): string | undefined {
  return typeof medium === 'string' ? medium.trim().toLowerCase() : undefined;
}
