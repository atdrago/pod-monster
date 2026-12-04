'use client';

import { use } from 'react';

import { PagePlayContext } from 'contexts/PagePlayContext';
import PauseIcon from 'icons/pause2.svg';
import PlayIcon from 'icons/play3.svg';
import SpinnerIcon from 'icons/spinner8.svg';
import type { PodcastFeed } from 'types/PodcastFeed';
import {
  getPagePlayButtonLabel,
  getPagePlayButtonText,
} from 'utils/mediumWords';
import type { PagePlayState } from 'utils/pagePlayControl';

interface PagePlayButtonProps extends Pick<PodcastFeed, 'title'> {
  className?: string;
}

// The `Icon` atom sets the foreground color, which is the color of the pill.
// These icons take the text color of the button.
const PagePlayIcon = ({ state }: { state: PagePlayState }) => {
  switch (state) {
    case 'loading':
      return <SpinnerIcon className="size-3.5 animate-spin" />;
    case 'pause':
      return <PauseIcon className="size-3.5" />;
    default:
      return <PlayIcon className="size-3.5" />;
  }
};

/**
 * The Play button in the header of a list page and of an album page (R52): a
 * wide pill with an icon and the word "Play" or "Pause" (KTD27). The list of
 * the page owns its state and its press through `PagePlayContext`. With no
 * provider, the button renders nothing, so a standard show page shows no
 * button.
 */
export const PagePlayButton = ({ className, title }: PagePlayButtonProps) => {
  const control = use(PagePlayContext);

  if (control === undefined) {
    return null;
  }

  const { isDisabled, onPress, state } = control;

  return (
    <button
      aria-label={getPagePlayButtonLabel({ state, title })}
      className={`
        flex h-8.25 w-30 max-w-full cursor-pointer items-center justify-center
        gap-1.5 rounded-full bg-foreground text-sm font-bold text-background
        disabled:cursor-default
        ${isDisabled && state !== 'loading' ? 'opacity-50' : ''}
        ${className ?? ''}
      `}
      disabled={isDisabled}
      onClick={onPress}
      type="button"
    >
      <PagePlayIcon state={state} />
      {/* The trim centers the icon on the cap height of the word. */}
      <span className="text-box-trim-cap">{getPagePlayButtonText(state)}</span>
    </button>
  );
};
