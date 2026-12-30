import { View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { ThemedText } from '@/components/themed-text';

type ScreenHeaderProps = {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  right?: React.ReactNode;
};

export function ScreenHeader({ title, subtitle, showBack, right }: ScreenHeaderProps) {
  return (
    <View className="gap-1 px-6 pb-4 pt-2">
      {/* direction ltr : le bouton retour reste à gauche, même en arabe */}
      <View className="flex-row items-center justify-between" style={{ direction: 'ltr' }}>
        <View className="flex-1 flex-row items-center gap-3" style={{ direction: 'ltr' }}>
          {showBack ? (
            <BackButton />
          ) : null}
          <ThemedText type="subtitle" className="flex-1" numberOfLines={2}>
            {title}
          </ThemedText>
        </View>
        {right ? <View className="ms-3 shrink-0">{right}</View> : null}
      </View>
      {subtitle ? (
        <ThemedText type="default" themeColor="textSecondary">
          {subtitle}
        </ThemedText>
      ) : null}
    </View>
  );
}
