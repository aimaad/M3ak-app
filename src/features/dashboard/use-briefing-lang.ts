import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

import type { BriefingLang } from './briefing-texts';

const KEY = 'bibip.home.briefing.lang.v2';

/**
 * Langue du briefing : darija si l'app est en arabe, français sinon (actif par défaut). Le choix de l'utilisateur est mémorisé
 * sur l'appareil, mais seulement pour la langue de l'app dans laquelle il a été fait : en changeant de langue, on revient au défaut.
 */
export function useBriefingLang(appLanguage: string): [BriefingLang, (lang: BriefingLang) => void] {
  const [chosen, setChosen] = useState<BriefingLang | null>(null);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(KEY)
      .then((value) => {
        const [forApp, lang] = (value ?? '').split(':');
        if (!cancelled && forApp === appLanguage && (lang === 'fr' || lang === 'darija')) setChosen(lang);
        else if (!cancelled) setChosen(null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [appLanguage]);

  const setLang = useCallback(
    (lang: BriefingLang) => {
      setChosen(lang);
      AsyncStorage.setItem(KEY, `${appLanguage}:${lang}`).catch(() => undefined);
    },
    [appLanguage]
  );

  return [chosen ?? (appLanguage === 'ar' ? 'darija' : 'fr'), setLang];
}
