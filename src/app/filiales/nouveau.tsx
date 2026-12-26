import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedView } from '@/components/themed-view';
import { useMyAgency } from '@/features/agency/hooks';
import { useCreateBranch } from '@/features/branches/hooks';
import { isBranchFormValid, validateBranchForm, type BranchFormValues } from '@/features/branches/validation';
import { Field } from '@/features/customers/form/form-ui';
import { HText } from '@/features/dashboard/home-ui';
import { BlackButton, Card, PageHeader } from '@/features/profile/profile-ui';
import { useLanguage } from '@/i18n/use-language';
import { safeBack } from '@/lib/navigation';

const EMPTY_VALUES: BranchFormValues = { nom: '', ville: '', adresse: '' };

export default function NouvelleFilialeScreen() {
  const { t } = useLanguage();
  const agencyQuery = useMyAgency();
  const createBranch = useCreateBranch(agencyQuery.data?.agencyId);

  const [values, setValues] = useState<BranchFormValues>(EMPTY_VALUES);
  const [touched, setTouched] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const errors = validateBranchForm(values);

  function update<K extends keyof BranchFormValues>(key: K, value: BranchFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit() {
    setTouched(true);
    setSubmitError(null);
    if (!isBranchFormValid(errors)) return;

    try {
      await createBranch.mutateAsync({
        nom: values.nom.trim(),
        ville: values.ville.trim() || null,
        adresse: values.adresse.trim() || null,
      });
      safeBack();
    } catch {
      setSubmitError(t('filiales.createError'));
    }
  }

  return (
    <ThemedView className="flex-1" style={{ backgroundColor: '#F2F2F0' }}>
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <PageHeader title={t('filiales.form.newTitle')} />
        <ScrollView contentContainerStyle={{ gap: 16, paddingHorizontal: 20, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
          <Card>
            <Field required label={t('filiales.fields.nom')} value={values.nom} onChangeText={(v) => update('nom', v)} error={touched && errors.nom ? t('filiales.errors.required') : undefined} />
            <Field label={t('filiales.fields.ville')} value={values.ville} onChangeText={(v) => update('ville', v)} />
            <Field label={t('filiales.fields.adresse')} value={values.adresse} onChangeText={(v) => update('adresse', v)} />
          </Card>

          {submitError ? <HText size={13} color="#A8431A">{submitError}</HText> : null}

          <BlackButton label={createBranch.isPending ? t('filiales.saving') : t('filiales.save')} onPress={handleSubmit} loading={createBranch.isPending} />
          <View />
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}
