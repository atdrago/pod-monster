import { buildListEntrySourceLine } from './listEntrySourceLine';

describe('buildListEntrySourceLine', () => {
  it('should join the author and the title of the show', () => {
    const line = buildListEntrySourceLine({
      show: { author: 'The Tidewater Band', title: 'Low Tide Songs' },
    });

    expect(line).toEqual({
      label: 'The Tidewater Band, Low Tide Songs',
      text: 'The Tidewater Band · Low Tide Songs',
    });
  });

  it('should trim the author and the title', () => {
    const line = buildListEntrySourceLine({
      show: { author: ' The Tidewater Band\n', title: '  Low Tide Songs ' },
    });

    expect(line).toEqual({
      label: 'The Tidewater Band, Low Tide Songs',
      text: 'The Tidewater Band · Low Tide Songs',
    });
  });

  it('should show the title alone when the show has no author', () => {
    const line = buildListEntrySourceLine({
      show: { title: 'Low Tide Songs' },
    });

    expect(line).toEqual({ label: 'Low Tide Songs', text: 'Low Tide Songs' });
  });

  it('should show the title alone when the author is blank', () => {
    const line = buildListEntrySourceLine({
      show: { author: ' ', title: 'Low Tide Songs' },
    });

    expect(line).toEqual({ label: 'Low Tide Songs', text: 'Low Tide Songs' });
  });

  it('should show the title alone when the author is the title in another case', () => {
    const line = buildListEntrySourceLine({
      show: { author: 'LOW TIDE SONGS', title: 'Low Tide Songs' },
    });

    expect(line).toEqual({ label: 'Low Tide Songs', text: 'Low Tide Songs' });
  });

  it('should show the author alone when the title is blank', () => {
    const withEmptyTitle = buildListEntrySourceLine({
      show: { author: 'The Tidewater Band', title: '' },
    });
    const withBlankTitle = buildListEntrySourceLine({
      show: { author: 'The Tidewater Band', title: '  ' },
    });

    expect(withEmptyTitle).toEqual({
      label: 'The Tidewater Band',
      text: 'The Tidewater Band',
    });
    expect(withBlankTitle).toEqual(withEmptyTitle);
  });

  it('should return no line when the show has no author and no title', () => {
    const line = buildListEntrySourceLine({
      show: { author: '', title: ' ' },
    });

    expect(line).toBeUndefined();
  });
});
