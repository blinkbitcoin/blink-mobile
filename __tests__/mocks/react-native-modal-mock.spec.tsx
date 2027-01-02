import { ModalMock } from '@mocks/react-native-modal-mock';
import { fireEvent, render } from '@testing-library/react-native';
import { Text } from 'react-native';

// Every spec that opts into this stand-in breaks with an opaque "Element type is
// invalid" far from the cause if the default export or the visibility contract
// changes. Assert the contract here so that failure lands on one file.
describe('react-native-modal mock', () => {
  it('renders children while visible', async () => {
    const { getByText } = await render(
      <ModalMock isVisible={true}>
        <Text>inside</Text>
      </ModalMock>,
    );

    expect(getByText('inside')).toBeTruthy();
  });

  it('renders nothing while hidden', async () => {
    const { queryByText } = await render(
      <ModalMock isVisible={false}>
        <Text>inside</Text>
      </ModalMock>,
    );

    expect(queryByText('inside')).toBeNull();
  });

  it('exposes both dismissal handlers the app wires up', async () => {
    // custom-modal.tsx routes onBackdropPress and onBackButtonPress to
    // toggleModal; a stand-in that dropped them would delete that coverage from
    // every spec that adopts it, silently and while staying green.
    const onBackdropPress = jest.fn();
    const onBackButtonPress = jest.fn();
    const { getByTestId } = await render(
      <ModalMock
        isVisible={true}
        onBackdropPress={onBackdropPress}
        onBackButtonPress={onBackButtonPress}
      >
        <Text>inside</Text>
      </ModalMock>,
    );

    await fireEvent.press(getByTestId('backdrop'));
    await fireEvent.press(getByTestId('back-button'));

    expect(onBackdropPress).toHaveBeenCalledTimes(1);
    expect(onBackButtonPress).toHaveBeenCalledTimes(1);
  });

  it('calls onModalHide once the modal closes, and only then', async () => {
    // dropdown.tsx applies the tapped option here rather than on the tap, so a
    // stand-in that never fired it would leave every spec driving a dropdown
    // watching nothing happen — and one that fired it on mount would apply a
    // choice nobody had made.
    const onModalHide = jest.fn();
    const { rerender } = await render(
      <ModalMock isVisible={false} onModalHide={onModalHide}>
        <Text>inside</Text>
      </ModalMock>,
    );

    expect(onModalHide).not.toHaveBeenCalled();

    await rerender(
      <ModalMock isVisible={true} onModalHide={onModalHide}>
        <Text>inside</Text>
      </ModalMock>,
    );

    expect(onModalHide).not.toHaveBeenCalled();

    await rerender(
      <ModalMock isVisible={false} onModalHide={onModalHide}>
        <Text>inside</Text>
      </ModalMock>,
    );

    expect(onModalHide).toHaveBeenCalledTimes(1);

    // A re-render while it is still closed is not a second dismissal.
    await rerender(
      <ModalMock isVisible={false} onModalHide={onModalHide}>
        <Text>inside</Text>
      </ModalMock>,
    );

    expect(onModalHide).toHaveBeenCalledTimes(1);
  });

  it('is importable the way jest.mock consumes it', () => {
    const required = jest.requireActual('@mocks/react-native-modal-mock');

    expect(required.__esModule).toBe(true);
    expect(typeof required.default).toBe('function');
    expect(required.default).toBe(ModalMock);
  });
});
