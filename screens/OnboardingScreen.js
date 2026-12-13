import { Alert, StyleSheet, Text, View } from 'react-native';
import { AccentButton, AppBackground, FormField, GlassCard, ScreenHeader, ToggleChip } from '../components/AffairGoUI';
import { affairGoTheme } from '../constants/affairGoTheme';
import { useAffairGo } from '../context/AffairGoContext';
import { SEARCH_GENDER_OPTIONS } from '../data/mockData';
import { useNavigation } from '../naviagtion/SimpleNavigation';

const OnboardingScreen = () => {
  const navigation = useNavigation();
  const { currentUser, completeOnboarding } = useAffairGo();
  const [musicDescription, setMusicDescription] = React.useState(currentUser.musicDescription || '');
  const [festivalPreferences, setFestivalPreferences] = React.useState(currentUser.festivalPreferences || '');
  const [festivalNoGos, setFestivalNoGos] = React.useState(currentUser.festivalNoGos || '');
  const [searchGenders, setSearchGenders] = React.useState(currentUser.searchGenders || []);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const handleContinue = async () => {
    try {
      setIsSubmitting(true);
      await completeOnboarding({ musicDescription, festivalPreferences, festivalNoGos, searchGenders });
      navigation.reset({ index: 0, routes: [{ name: 'Dashboard' }] });
    } catch (error) {
      Alert.alert('Onboarding fehlgeschlagen', error?.message || 'Die Angaben konnten nicht gespeichert werden.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AppBackground>
      <ScreenHeader title="Deine Musik" subtitle="Erster Login" />
      <GlassCard strong style={styles.card}>
        <Text style={styles.copy}>
          Erzähle anderen Musikfans, was dir bei gemeinsamen Unternehmungen wichtig ist.
        </Text>
        <FormField label="Musik" value={musicDescription} onChangeText={setMusicDescription} hint="Welche Musikrichtungen, Bands und Künstler hörst du gerne?" />
        <FormField label="Vorlieben" value={festivalPreferences} onChangeText={setFestivalPreferences} hint="Was ist dir bei Festivals, Konzerten und gemeinsamen Unternehmungen wichtig?" />
        <FormField label="No-Gos" value={festivalNoGos} onChangeText={setFestivalNoGos} hint="Was möchtest du bei gemeinsamen Reisen und Veranstaltungen vermeiden?" />
        <Text style={styles.copy}>Ich suche nach</Text>
        <View style={styles.choices}>
          {SEARCH_GENDER_OPTIONS.map((gender) => (
            <ToggleChip key={gender} label={gender} active={searchGenders.includes(gender)} onPress={() => setSearchGenders((values) => values.includes(gender) ? values.filter((value) => value !== gender) : [...values, gender])} />
          ))}
        </View>

        <AccentButton label={isSubmitting ? 'Speichern...' : 'Onboarding abschließen'} onPress={handleContinue} disabled={isSubmitting} style={styles.button} />
      </GlassCard>
    </AppBackground>
  );
};

const React = require('react');

const styles = StyleSheet.create({
  card: {
    marginBottom: 24,
  },
  copy: {
    color: affairGoTheme.colors.textMuted,
    fontSize: 15,
    lineHeight: 24,
    marginBottom: 18,
  },
  button: {
    marginTop: 18,
  },
  choices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
});

export default OnboardingScreen;