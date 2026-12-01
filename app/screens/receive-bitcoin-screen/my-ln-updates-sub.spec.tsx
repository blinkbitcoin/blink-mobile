import { HomeAuthedDocument } from '@app/graphql/generated';
import { useLnUpdateHashPaid } from '@app/graphql/ln-update-context';
import {
  MyLnUpdateSub,
  withMyLnUpdateSub,
} from '@app/screens/receive-bitcoin-screen/my-ln-updates-sub';
import { render, screen } from '@testing-library/react-native';
import type React from 'react';
import { Text } from 'react-native';

const mockUseMyLnUpdatesSubscription = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  HomeAuthedDocument: { kind: 'Document', name: 'HomeAuthed' },
  useMyLnUpdatesSubscription: () => mockUseMyLnUpdatesSubscription(),
}));

const mockRefetchQueries = jest.fn();
const mockClient = { refetchQueries: mockRefetchQueries };
jest.mock('@apollo/client/react', () => ({
  ...jest.requireActual('@apollo/client/react'),
  useApolloClient: () => mockClient,
}));

const PaidHash: React.FC<{ label?: string }> = ({ label = 'hash' }) => (
  <Text testID="hash">{`${label}:[${useLnUpdateHashPaid()}]`}</Text>
);

const lnUpdate = (status: string, paymentHash: string) => ({
  data: {
    myUpdates: {
      errors: [],
      update: { __typename: 'LnUpdate', paymentHash, status },
    },
  },
});

describe('MyLnUpdateSub', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('provides an empty hash while the subscription has no data', async () => {
    mockUseMyLnUpdatesSubscription.mockReturnValue({ data: undefined });

    await render(
      <MyLnUpdateSub>
        <PaidHash />
      </MyLnUpdateSub>,
    );

    expect(screen.getByTestId('hash')).toHaveTextContent('hash:[]');
    expect(mockRefetchQueries).not.toHaveBeenCalled();
  });

  it('ignores updates that are not lightning updates', async () => {
    mockUseMyLnUpdatesSubscription.mockReturnValue({
      data: {
        myUpdates: {
          errors: [],
          update: { __typename: 'OnChainUpdate', txHash: 'tx', status: 'PAID' },
        },
      },
    });

    await render(
      <MyLnUpdateSub>
        <PaidHash />
      </MyLnUpdateSub>,
    );

    expect(screen.getByTestId('hash')).toHaveTextContent('hash:[]');
    expect(mockRefetchQueries).not.toHaveBeenCalled();
  });

  it('ignores a payload with no update', async () => {
    mockUseMyLnUpdatesSubscription.mockReturnValue({
      data: { myUpdates: { errors: [], update: null } },
    });

    await render(
      <MyLnUpdateSub>
        <PaidHash />
      </MyLnUpdateSub>,
    );

    expect(screen.getByTestId('hash')).toHaveTextContent('hash:[]');
    expect(mockRefetchQueries).not.toHaveBeenCalled();
  });

  it('ignores lightning updates that are not paid', async () => {
    mockUseMyLnUpdatesSubscription.mockReturnValue(lnUpdate('PENDING', 'hash-pending'));

    await render(
      <MyLnUpdateSub>
        <PaidHash />
      </MyLnUpdateSub>,
    );

    expect(screen.getByTestId('hash')).toHaveTextContent('hash:[]');
    expect(mockRefetchQueries).not.toHaveBeenCalled();
  });

  it('refetches the home screen and provides the hash when a lightning invoice is paid', async () => {
    mockUseMyLnUpdatesSubscription.mockReturnValue(lnUpdate('PAID', 'hash-paid'));

    await render(
      <MyLnUpdateSub>
        <PaidHash />
      </MyLnUpdateSub>,
    );

    expect(screen.getByTestId('hash')).toHaveTextContent('hash:[hash-paid]');
    expect(mockRefetchQueries).toHaveBeenCalledTimes(1);
    expect(mockRefetchQueries).toHaveBeenCalledWith({ include: [HomeAuthedDocument] });
  });

  it('keeps the last paid hash when a later update is not paid', async () => {
    mockUseMyLnUpdatesSubscription.mockReturnValue(lnUpdate('PAID', 'hash-first'));

    const { rerender } = await render(
      <MyLnUpdateSub>
        <PaidHash />
      </MyLnUpdateSub>,
    );

    mockUseMyLnUpdatesSubscription.mockReturnValue(lnUpdate('PENDING', 'hash-second'));
    rerender(
      <MyLnUpdateSub>
        <PaidHash />
      </MyLnUpdateSub>,
    );

    expect(screen.getByTestId('hash')).toHaveTextContent('hash:[hash-first]');
    expect(mockRefetchQueries).toHaveBeenCalledTimes(1);
  });
});

describe('withMyLnUpdateSub', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('wraps a component so it renders with its props inside the subscription provider', async () => {
    mockUseMyLnUpdatesSubscription.mockReturnValue(lnUpdate('PAID', 'hash-wrapped'));
    const Wrapped = withMyLnUpdateSub(PaidHash);

    await render(<Wrapped label="wrapped" />);

    expect(screen.getByTestId('hash')).toHaveTextContent('wrapped:[hash-wrapped]');
    expect(mockRefetchQueries).toHaveBeenCalledWith({ include: [HomeAuthedDocument] });
  });
});
