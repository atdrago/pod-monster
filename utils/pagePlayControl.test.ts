import { buildPagePlayControl, type PagePlayRow } from './pagePlayControl';

type PagePlayControlInput = Parameters<typeof buildPagePlayControl>[0];

function row(rowId: string, overrides: Partial<PagePlayRow> = {}): PagePlayRow {
  return { canPlay: true, rowId, ...overrides };
}

/**
 * Builds the control, presses it one time, and returns the control with the
 * row ids that the press asked the page to play.
 */
async function buildAndPress(
  overrides: Partial<Omit<PagePlayControlInput, 'onPlayRequest'>>,
) {
  const onPlayRequest = vi.fn(async (_rowId: string) => {});
  const control = buildPagePlayControl({
    isSavedPositionPending: false,
    isStartInFlight: false,
    markKind: 'none',
    markedRowIds: [],
    onPlayRequest,
    rows: [],
    ...overrides,
  });

  await control.onPress();

  return {
    control,
    requestedRowIds: onPlayRequest.mock.calls.map(([rowId]) => rowId),
  };
}

describe('buildPagePlayControl', () => {
  it('should request the first playable row when no row shows a mark', async () => {
    const { control, requestedRowIds } = await buildAndPress({
      rows: [row('show', { canPlay: false }), row('a'), row('b')],
    });

    expect(control.isDisabled).toBe(false);
    expect(control.state).toBe('play');
    expect(requestedRowIds).toEqual(['a']);
  });

  it('should read pause and request the marked row while that row plays', async () => {
    const { control, requestedRowIds } = await buildAndPress({
      markKind: 'pause',
      markedRowIds: ['c'],
      rows: [row('a'), row('b'), row('c')],
    });

    expect(control.isDisabled).toBe(false);
    expect(control.state).toBe('pause');
    expect(requestedRowIds).toEqual(['c']);
  });

  it('should read play and request the marked row while that row is paused', async () => {
    const { control, requestedRowIds } = await buildAndPress({
      markKind: 'play',
      markedRowIds: ['c'],
      rows: [row('a'), row('b'), row('c')],
    });

    expect(control.isDisabled).toBe(false);
    expect(control.state).toBe('play');
    expect(requestedRowIds).toEqual(['c']);
  });

  it('should request a marked row that cannot start, because a pause needs no file', async () => {
    const { control, requestedRowIds } = await buildAndPress({
      markKind: 'pause',
      markedRowIds: ['c'],
      rows: [row('a'), row('c', { canPlay: false })],
    });

    expect(control.isDisabled).toBe(false);
    expect(requestedRowIds).toEqual(['c']);
  });

  it('should read loading, be disabled, and request nothing while the marked row loads', async () => {
    const { control, requestedRowIds } = await buildAndPress({
      isStartInFlight: true,
      markKind: 'load',
      markedRowIds: ['c'],
      rows: [row('a'), row('c')],
    });

    expect(control.isDisabled).toBe(true);
    expect(control.state).toBe('loading');
    expect(requestedRowIds).toEqual([]);
  });

  it('should be disabled and request nothing while a start is in flight and the marked row is paused', async () => {
    const { control, requestedRowIds } = await buildAndPress({
      isStartInFlight: true,
      markKind: 'play',
      markedRowIds: ['c'],
      rows: [row('a'), row('c')],
    });

    expect(control.isDisabled).toBe(true);
    expect(requestedRowIds).toEqual([]);
  });

  it('should request the first marked row when two rows show the mark', async () => {
    const { requestedRowIds } = await buildAndPress({
      markKind: 'pause',
      markedRowIds: ['b', 'd'],
      rows: [row('a'), row('b'), row('c'), row('d')],
    });

    expect(requestedRowIds).toEqual(['b']);
  });

  it('should ignore the marked rows while the mark kind is none', async () => {
    const { requestedRowIds } = await buildAndPress({
      markKind: 'none',
      markedRowIds: ['b'],
      rows: [row('a'), row('b')],
    });

    expect(requestedRowIds).toEqual(['a']);
  });

  it('should be disabled and request nothing when the page holds no row', async () => {
    const { control, requestedRowIds } = await buildAndPress({ rows: [] });

    expect(control.isDisabled).toBe(true);
    expect(control.state).toBe('play');
    expect(requestedRowIds).toEqual([]);
  });

  it('should be disabled and request nothing when no row can play', async () => {
    const { control, requestedRowIds } = await buildAndPress({
      rows: [row('a', { canPlay: false }), row('b', { canPlay: false })],
    });

    expect(control.isDisabled).toBe(true);
    expect(control.state).toBe('play');
    expect(requestedRowIds).toEqual([]);
  });

  it('should read loading and request nothing while the page waits for its first rows', async () => {
    const { control, requestedRowIds } = await buildAndPress({
      areFirstRowsPending: true,
      rows: [],
    });

    expect(control.isDisabled).toBe(true);
    expect(control.state).toBe('loading');
    expect(requestedRowIds).toEqual([]);
  });

  it('should read loading and request nothing while the first rows are pending, also when a later row can play', async () => {
    const { control, requestedRowIds } = await buildAndPress({
      areFirstRowsPending: true,
      rows: [row('25')],
    });

    expect(control.isDisabled).toBe(true);
    expect(control.state).toBe('loading');
    expect(requestedRowIds).toEqual([]);
  });

  it('should request the marked row of a later page while the first rows are pending', async () => {
    const { control, requestedRowIds } = await buildAndPress({
      areFirstRowsPending: true,
      markKind: 'pause',
      markedRowIds: ['30'],
      rows: [row('30')],
    });

    expect(control.isDisabled).toBe(false);
    expect(control.state).toBe('pause');
    expect(requestedRowIds).toEqual(['30']);
  });

  it('should read loading, be disabled, and request nothing while the start of the first playable row waits for the saved positions', async () => {
    const { control, requestedRowIds } = await buildAndPress({
      isSavedPositionPending: true,
      rows: [row('a'), row('b')],
    });

    expect(control.isDisabled).toBe(true);
    expect(control.state).toBe('loading');
    expect(requestedRowIds).toEqual([]);
  });

  it('should request the marked row while the saved positions are not known', async () => {
    const { control, requestedRowIds } = await buildAndPress({
      isSavedPositionPending: true,
      markKind: 'play',
      markedRowIds: ['a'],
      rows: [row('a')],
    });

    expect(control.isDisabled).toBe(false);
    expect(requestedRowIds).toEqual(['a']);
  });

  it('should read play, be disabled, and request nothing while a start of another source is in flight', async () => {
    const { control, requestedRowIds } = await buildAndPress({
      isStartInFlight: true,
      rows: [row('a')],
    });

    expect(control.isDisabled).toBe(true);
    expect(control.state).toBe('play');
    expect(requestedRowIds).toEqual([]);
  });

  it('should read pause, be disabled, and request nothing while the row that plays is not on the page', async () => {
    const { control, requestedRowIds } = await buildAndPress({
      isOrderRowPending: true,
      markKind: 'pause',
      rows: [row('a'), row('b')],
    });

    expect(control.isDisabled).toBe(true);
    expect(control.state).toBe('pause');
    expect(requestedRowIds).toEqual([]);
  });

  it('should read play and be disabled while the paused row of the order is not on the page', async () => {
    const { control, requestedRowIds } = await buildAndPress({
      isOrderRowPending: true,
      markKind: 'play',
      rows: [row('a')],
    });

    expect(control.isDisabled).toBe(true);
    expect(control.state).toBe('play');
    expect(requestedRowIds).toEqual([]);
  });

  it('should read loading while the row of the order starts and is not on the page', async () => {
    const { control, requestedRowIds } = await buildAndPress({
      isOrderRowPending: true,
      isStartInFlight: true,
      markKind: 'load',
      rows: [row('a')],
    });

    expect(control.isDisabled).toBe(true);
    expect(control.state).toBe('loading');
    expect(requestedRowIds).toEqual([]);
  });

  it('should request the first row when the row of the order is not on the page and the player holds no episode', async () => {
    const { control, requestedRowIds } = await buildAndPress({
      isOrderRowPending: true,
      rows: [row('a'), row('b')],
    });

    expect(control.isDisabled).toBe(false);
    expect(requestedRowIds).toEqual(['a']);
  });

  it('should request the row again at each press', async () => {
    const onPlayRequest = vi.fn(async (_rowId: string) => {});
    const control = buildPagePlayControl({
      isSavedPositionPending: false,
      isStartInFlight: false,
      markKind: 'none',
      markedRowIds: [],
      onPlayRequest,
      rows: [row('a')],
    });

    await control.onPress();
    await control.onPress();

    expect(onPlayRequest).toHaveBeenCalledTimes(2);
    expect(onPlayRequest).toHaveBeenLastCalledWith('a');
  });
});
