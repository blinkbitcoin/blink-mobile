import { BlinkInput } from '@app/components/atomic/blink-input';
import { findOrCreateContact as bridgeFindOrCreateContact } from '@app/self-custodial/bridge/contacts';
import { useSelfCustodialWallet } from '@app/self-custodial/providers/wallet';
import { Button, Text } from '@rn-vui/themed';
import * as React from 'react';
import { type StyleProp, type TextStyle, View, type ViewStyle } from 'react-native';

export const SeedContactsControls: React.FC<{
  lnAddressHostname: string;
  buttonStyle: StyleProp<ViewStyle>;
  headerStyle: StyleProp<TextStyle>;
}> = ({ lnAddressHostname, buttonStyle, headerStyle }) => {
  const { sdk } = useSelfCustodialWallet();
  const [contactsInput, setContactsInput] = React.useState('');
  const [status, setStatus] = React.useState<string | null>(null);

  const handleSeed = async () => {
    if (!sdk) return;
    setStatus(null);
    const names = contactsInput
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    for (const name of names) {
      const handle = name.includes('@') ? name : `${name}@${lnAddressHostname}`;
      await bridgeFindOrCreateContact(sdk, handle, name);
    }
    setStatus('Contacts seeded');
  };

  return (
    <View>
      <Text style={headerStyle}>Seed non-custodial contacts</Text>
      <BlinkInput
        label="Seed contacts input"
        placeholder="Seed contacts input"
        autoCapitalize="none"
        autoCorrect={false}
        value={contactsInput}
        onChangeText={setContactsInput}
        selectTextOnFocus
      />
      <Button
        title="Seed contacts"
        containerStyle={buttonStyle}
        disabled={!sdk || !contactsInput.trim()}
        onPress={handleSeed}
      />
      {status && <Text>{status}</Text>}
    </View>
  );
};
