import { GaloyIcon } from '@app/components/atomic/galoy-icon';
import { type Option, OptionSelector } from '@app/components/option-selector';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';
import { ContextForScreen } from '../../../__tests__/screens/helper';

loadLocale('en');

const renderSelector = (props: Partial<React.ComponentProps<typeof OptionSelector>>) => {
  const onSelect = props.onSelect ?? jest.fn();
  const screen = render(
    <ContextForScreen>
      <OptionSelector options={[]} {...props} onSelect={onSelect} />
    </ContextForScreen>,
  );
  return { ...screen, onSelect };
};

const fast: Option = { label: 'Fast', value: 'fast', icon: 'lightning' };
const slow: Option = { label: 'Slow', value: 'slow' };
const cheap: Option = { label: 'Cheap', value: 'cheap', recommended: true };
const hidden: Option = { label: 'Hidden', value: 'hidden', active: false };

describe('OptionSelector', () => {
  it('renders only the active options', () => {
    const { getByText, queryByText } = renderSelector({
      options: [fast, hidden, { ...slow, active: true }],
      selected: 'fast',
    });

    expect(getByText('Fast')).toBeTruthy();
    expect(getByText('Slow')).toBeTruthy();
    expect(queryByText('Hidden')).toBeNull();
  });

  it('marks a recommended option with a localized suffix', () => {
    const { getByText, getAllByText } = renderSelector({
      options: [fast, cheap],
      selected: 'fast',
    });

    expect(getByText('Cheap')).toBeTruthy();
    expect(getAllByText(/Recommended/)).toHaveLength(1);
    expect(getByText('(Recommended)')).toBeTruthy();
  });

  it("calls onSelect with the pressed option's value", () => {
    const { getByText, onSelect } = renderSelector({
      options: [fast, slow],
      selected: 'fast',
    });

    fireEvent.press(getByText('Slow'));

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('slow');
  });

  it('auto-selects the recommended active option when nothing is selected', () => {
    const { onSelect } = renderSelector({ options: [fast, slow, cheap] });

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('cheap');
  });

  it('ignores an inactive recommended option when auto-selecting', () => {
    const { onSelect } = renderSelector({
      options: [{ ...cheap, active: false }, slow, fast],
    });

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('slow');
  });

  it('auto-selects the first active option when none is recommended', () => {
    const { onSelect } = renderSelector({ options: [hidden, fast, slow] });

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('fast');
  });

  it('selects nothing when there are no active options', () => {
    const { onSelect } = renderSelector({ options: [hidden] });

    expect(onSelect).not.toHaveBeenCalled();
  });

  it('does not auto-select while loading', () => {
    const { onSelect } = renderSelector({ options: [fast, cheap], loading: true });

    expect(onSelect).not.toHaveBeenCalled();
  });

  it('does not auto-select when a value is already selected', () => {
    const { onSelect } = renderSelector({ options: [fast, cheap], selected: 'fast' });

    expect(onSelect).not.toHaveBeenCalled();
  });

  it("highlights the selected option's label, suffix and icon", () => {
    const { getByText, UNSAFE_getByType: getByType } = renderSelector({
      options: [{ ...fast, recommended: true }, slow],
      selected: 'fast',
    });

    const label = StyleSheet.flatten(getByText('Fast').props.style);
    const suffix = StyleSheet.flatten(getByText('(Recommended)').props.style);
    const unselectedLabel = StyleSheet.flatten(getByText('Slow').props.style);
    const icon = getByType(GaloyIcon);

    expect(label.color).toBe(suffix.color);
    expect(label.color).toBe(icon.props.color);
    expect(unselectedLabel.color).not.toBe(label.color);
  });

  it('greys the icon and suffix of an unselected option', () => {
    const { getByText, UNSAFE_getByType: getByType } = renderSelector({
      options: [slow, { ...fast, recommended: true }],
      selected: 'slow',
    });

    const selectedColor = StyleSheet.flatten(getByText('Slow').props.style).color;
    const suffix = StyleSheet.flatten(getByText('(Recommended)').props.style);
    const icon = getByType(GaloyIcon);

    expect(suffix.color).not.toBe(selectedColor);
    expect(icon.props.color).not.toBe(selectedColor);
    expect(icon.props.name).toBe('lightning');
  });

  it('renders no icon for an option without one', () => {
    const { UNSAFE_queryByType: queryByType } = renderSelector({
      options: [slow],
      selected: 'slow',
    });

    expect(queryByType(GaloyIcon)).toBeNull();
  });

  it('applies the given container style', () => {
    const { toJSON } = renderSelector({
      options: [slow],
      selected: 'slow',
      style: { marginTop: 42 },
    });

    expect(JSON.stringify(toJSON())).toContain('"marginTop":42');
  });
});
