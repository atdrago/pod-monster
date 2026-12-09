import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { commands } from 'vitest/browser';

import { SelectField } from './SelectField';

function noop() {}

function PlaybackRateField(
  props: Pick<ComponentProps<typeof SelectField>, 'label'>,
) {
  return (
    <SelectField onChange={noop} value="1" {...props}>
      <option value="0.5">0.5</option>
      <option value="1">1</option>
      <option value="1.5">1.5</option>
    </SelectField>
  );
}

describe('SelectField', () => {
  it('should render the label of the selected option', async () => {
    const { container } = render(<PlaybackRateField label="1x" />);
    const element = container.querySelector('label');

    expect(screen.getByRole('combobox')).toHaveValue('1');
    expect(screen.getByText('1x')).toBeVisible();
    await expect(element).toMatchScreenshot('selectField-default.png');
  });

  describe('label', () => {
    it('should render the value when no label is given', async () => {
      const { container } = render(<PlaybackRateField />);
      const element = container.querySelector('label');
      expect(element?.lastChild?.textContent).toBe('1');
      await expect(element).toMatchScreenshot('selectField-no-label.png');
    });
  });

  describe('select', () => {
    it('should stay focusable', () => {
      render(<PlaybackRateField label="1x" />);
      const select = screen.getByRole('combobox');
      select.focus();
      expect(select).toHaveFocus();
    });

    it('should call onChange when the value changes', () => {
      const onChange = vi.fn();
      render(
        <SelectField onChange={onChange} value="1" label="1x">
          <option value="1">1</option>
          <option value="1.5">1.5</option>
        </SelectField>,
      );
      fireEvent.change(screen.getByRole('combobox'), {
        target: { value: '1.5' },
      });
      expect(onChange).toHaveBeenCalledTimes(1);
    });

    it('should give the options the page colors', () => {
      render(<PlaybackRateField label="1x" />);
      expect(screen.getByRole('option', { name: '0.5' })).toHaveStyle({
        backgroundColor: 'rgb(208, 208, 208)',
        color: 'rgb(39, 40, 34)',
      });
    });
  });

  describe('dark', () => {
    beforeAll(async () => {
      await commands.setColorScheme('dark');
    });

    afterAll(async () => {
      await commands.setColorScheme('light');
    });

    it('should render the label of the selected option', async () => {
      const { container } = render(<PlaybackRateField label="1x" />);
      const element = container.querySelector('label');
      await expect(element).toMatchScreenshot('selectField-default-dark.png');
    });

    it('should give the options the page colors', () => {
      render(<PlaybackRateField label="1x" />);
      expect(screen.getByRole('option', { name: '0.5' })).toHaveStyle({
        backgroundColor: 'rgb(39, 40, 34)',
        color: 'rgb(208, 208, 208)',
      });
    });
  });
});
