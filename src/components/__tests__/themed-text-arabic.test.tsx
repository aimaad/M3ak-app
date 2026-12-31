import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { ThemedText } from '../themed-text';

let mockLanguage = 'ar';
jest.mock('@/i18n/use-language', () => ({ useLanguage: () => ({ language: mockLanguage }) }));
jest.mock('@/hooks/use-theme', () => ({ useTheme: () => ({ text: '#000', textSecondary: '#555', primary: '#CA531D' }) }));

describe('texte arabe : hauteur de ligne', () => {
  it('en arabe, une ligne serrée est agrandie pour ne pas couper lettres et chiffres', async () => {
    mockLanguage = 'ar';
    await render(<ThemedText style={{ fontSize: 34, lineHeight: 46 }}>٠٢</ThemedText>);
    const style = StyleSheet.flatten(screen.getByText('٠٢').props.style);
    expect(style.lineHeight).toBeGreaterThanOrEqual(Math.round(34 * 1.6));
  });

  it('en français, la hauteur de ligne ne change pas', async () => {
    mockLanguage = 'fr';
    await render(<ThemedText style={{ fontSize: 34, lineHeight: 46 }}>02</ThemedText>);
    expect(StyleSheet.flatten(screen.getByText('02').props.style).lineHeight).toBe(46);
  });
});
