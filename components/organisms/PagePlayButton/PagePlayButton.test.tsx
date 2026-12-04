import { fireEvent, render, screen } from '@testing-library/react';
import { commands } from 'vitest/browser';

import { PagePlayContext } from 'contexts/PagePlayContext';
import type { PagePlayControl } from 'utils/pagePlayControl';

import { PagePlayButton } from './PagePlayButton';

const TITLE = 'Road Trip Mix';

function renderButton({
  className,
  ...overrides
}: Partial<PagePlayControl> & { className?: string } = {}) {
  const control: PagePlayControl = {
    isDisabled: false,
    onPress: vi.fn(async () => {}),
    state: 'play',
    ...overrides,
  };
  const rendered = render(
    <PagePlayContext value={control}>
      <PagePlayButton className={className} title={TITLE} />
    </PagePlayContext>,
  );

  return { ...rendered, control };
}

describe('PagePlayButton', () => {
  describe('states', () => {
    it('should render the play icon and the word "Play" for the play state', async () => {
      const { container } = renderButton({ state: 'play' });
      const element = container.querySelector('button');
      await expect(element).toMatchScreenshot('pagePlayButton-play.png');
    });

    it('should render the pause icon and the word "Pause" for the pause state', async () => {
      const { container } = renderButton({ state: 'pause' });
      const element = container.querySelector('button');
      await expect(element).toMatchScreenshot('pagePlayButton-pause.png');
    });

    it('should render the spinner and the word "Play" for the loading state', async () => {
      const { container } = renderButton({
        isDisabled: true,
        state: 'loading',
      });
      const element = container.querySelector('button');
      await expect(element).toMatchScreenshot('pagePlayButton-loading.png');
    });

    it('should render a dimmed button while it is disabled', async () => {
      const { container } = renderButton({ isDisabled: true, state: 'play' });
      const element = container.querySelector('button');
      await expect(element).toMatchScreenshot('pagePlayButton-disabled.png');
    });
  });

  describe('names', () => {
    it('should name the title with "Play" in the play state', () => {
      renderButton({ state: 'play' });

      expect(
        screen.getByRole('button', { name: 'Play "Road Trip Mix"' }),
      ).toBeVisible();
    });

    it('should name the title with "Pause" in the pause state', () => {
      renderButton({ state: 'pause' });

      expect(
        screen.getByRole('button', { name: 'Pause "Road Trip Mix"' }),
      ).toBeVisible();
    });

    it('should have the name "Loading" in the loading state', () => {
      renderButton({ isDisabled: true, state: 'loading' });

      expect(screen.getByRole('button', { name: 'Loading' })).toBeVisible();
    });
  });

  describe('words', () => {
    it.each([
      ['play', 'Play'],
      ['pause', 'Pause'],
      ['loading', 'Play'],
    ] as const)('should show the word for the %s state', (state, word) => {
      renderButton({ isDisabled: state === 'loading', state });

      expect(screen.getByRole('button')).toHaveTextContent(word);
    });
  });

  describe('behavior', () => {
    it('should call the press handler one time at a press', () => {
      const { control } = renderButton();

      fireEvent.click(screen.getByRole('button'));

      expect(control.onPress).toHaveBeenCalledOnce();
    });

    it('should be enabled while the control is enabled', () => {
      renderButton();

      expect(screen.getByRole('button')).toBeEnabled();
    });

    it('should be disabled, and call no handler at a press, while the control is disabled', () => {
      const { control } = renderButton({ isDisabled: true });

      fireEvent.click(screen.getByRole('button'));

      expect(screen.getByRole('button')).toBeDisabled();
      expect(control.onPress).not.toHaveBeenCalled();
    });

    it('should render nothing with no provider', () => {
      const { container } = render(<PagePlayButton title={TITLE} />);

      expect(container).toBeEmptyDOMElement();
    });
  });

  describe('className', () => {
    it('should add a custom className to the root', () => {
      renderButton({ className: 'custom-class' });

      expect(screen.getByRole('button')).toHaveClass('custom-class');
    });
  });

  describe('dark', () => {
    beforeAll(async () => {
      await commands.setColorScheme('dark');
    });

    afterAll(async () => {
      await commands.setColorScheme('light');
    });

    it('should render the play icon and the word "Play" for the play state', async () => {
      const { container } = renderButton({ state: 'play' });
      const element = container.querySelector('button');
      await expect(element).toMatchScreenshot('pagePlayButton-play-dark.png');
    });

    it('should render the pause icon and the word "Pause" for the pause state', async () => {
      const { container } = renderButton({ state: 'pause' });
      const element = container.querySelector('button');
      await expect(element).toMatchScreenshot('pagePlayButton-pause-dark.png');
    });

    it('should render the spinner and the word "Play" for the loading state', async () => {
      const { container } = renderButton({
        isDisabled: true,
        state: 'loading',
      });
      const element = container.querySelector('button');
      await expect(element).toMatchScreenshot(
        'pagePlayButton-loading-dark.png',
      );
    });

    it('should render a dimmed button while it is disabled', async () => {
      const { container } = renderButton({ isDisabled: true, state: 'play' });
      const element = container.querySelector('button');
      await expect(element).toMatchScreenshot(
        'pagePlayButton-disabled-dark.png',
      );
    });
  });
});
