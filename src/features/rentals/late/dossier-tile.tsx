import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';

import { NextChevron } from '@/components/next-chevron';
import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';

/** Petite tuile du dossier : icône, titre, détail (une ou plusieurs lignes), pastille ou flèche. Deux par ligne. */
export function DossierTile({ icon, title, lines, pill, chevron, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; title: string; lines: string[]; pill?: string; chevron?: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      style={{ width: '48.5%', minHeight: 124, borderRadius: 22, backgroundColor: Palette.card, borderWidth: 1, borderColor: '#E8EAEA', padding: 14, gap: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: '#F1F2F2', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={icon} size={18} color={Brand.graphite} />
        </View>
        {pill ? <View style={{ height: 22, borderRadius: 11, paddingHorizontal: 8, justifyContent: 'center', backgroundColor: '#FFF1EA' }}><HText weight="bold" size={10} color="#A8431A" style={{ letterSpacing: 0.4 }}>{pill}</HText></View> : null}
        {chevron ? <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#F4F4F3', alignItems: 'center', justifyContent: 'center' }}><NextChevron size={11} color={Brand.graphite} /></View> : null}
      </View>
      <View style={{ marginTop: 'auto', gap: 3 }}>
        <HText weight="bold" size={14}>{title}</HText>
        {lines.map((l) => <HText key={l} size={12} color={Palette.textSecondary} style={{ lineHeight: 16 }}>{l}</HText>)}
      </View>
    </Pressable>
  );
}
