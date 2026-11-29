/* eslint-disable import/first, @typescript-eslint/no-require-imports -- les « jest.mock » doivent précéder les imports et utilisent require */
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

jest.mock('react-native-svg', () => { const { View } = require('react-native'); const C = ({ children }: { children?: React.ReactNode }) => <View>{children}</View>; return { __esModule: true, default: C, Path: C }; });
jest.mock('@/components/themed-text', () => { const { Text } = require('react-native'); return { ThemedText: ({ children }: { children: React.ReactNode }) => <Text>{children}</Text> }; });

import { SignaturePad } from '../signature-pad';

describe('champ de signature : verrouillage immédiat de la page', () => {
  it('dès le premier contact du doigt, la page est verrouillée ; elle est libérée au relâchement', async () => {
    const onDrawingChange = jest.fn();
    await render(<SignaturePad height={150} clearLabel="Effacer" placeholder="Signez ici" onChange={() => undefined} onDrawingChange={onDrawingChange} />);
    const pad = screen.getByText('Signez ici').parent?.parent as never;
    await fireEvent(pad, 'touchStart', { nativeEvent: {} });
    expect(onDrawingChange).toHaveBeenLastCalledWith(true);
    await fireEvent(pad, 'touchEnd', { nativeEvent: {} });
    expect(onDrawingChange).toHaveBeenLastCalledWith(false);
  });
  it('un contact interrompu (appel, geste système) libère aussi la page', async () => {
    const onDrawingChange = jest.fn();
    await render(<SignaturePad height={150} clearLabel="Effacer" placeholder="Signez ici" onChange={() => undefined} onDrawingChange={onDrawingChange} />);
    const pad = screen.getByText('Signez ici').parent?.parent as never;
    await fireEvent(pad, 'touchStart', { nativeEvent: {} });
    await fireEvent(pad, 'touchCancel', { nativeEvent: {} });
    expect(onDrawingChange).toHaveBeenLastCalledWith(false);
  });
});
