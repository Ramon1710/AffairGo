import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AccentButton, AppBackground, GlassCard, ScreenHeader, ToggleChip } from '../components/AffairGoUI';
import MatchingMapLeaflet from '../components/MatchingMapLeaflet';
import { affairGoTheme } from '../constants/affairGoTheme';
import { useAffairGo } from '../context/AffairGoContext';
import { useNavigation } from '../naviagtion/SimpleNavigation';

const MatchingMapScreen = () => {
  const navigation = useNavigation();
  const [viewMode, setViewMode] = useState('map');
  const {
    lastLocationSyncLabel, locationError, locationPermissionGranted, mapCenterCoordinates,
    requestLiveLocationAccess, visibleMapEvents, visibleProfiles,
  } = useAffairGo();

  const openProfile = (profile) => navigation.navigate('Profil', { profileId: profile.id });
  return (
    <AppBackground>
      <ScreenHeader title="Matching Map" subtitle="Passende Musikfans entdecken" />
      <Text style={styles.copy}>{lastLocationSyncLabel}</Text>
      {!locationPermissionGranted ? (
        <GlassCard>
          <Text style={styles.copy}>{locationError || 'Aktiviere den Standort für die Kartenansicht.'}</Text>
          <AccentButton label="Standort aktivieren" onPress={requestLiveLocationAccess} />
        </GlassCard>
      ) : null}
      <View style={styles.filters}>
        <ToggleChip label="Karte" active={viewMode === 'map'} onPress={() => setViewMode('map')} />
        <ToggleChip label="Liste" active={viewMode === 'list'} onPress={() => setViewMode('list')} />
      </View>
      {viewMode === 'map' ? (
        <GlassCard strong>
          <MatchingMapLeaflet center={mapCenterCoordinates} profiles={visibleProfiles} events={visibleMapEvents} onProfilePress={openProfile} />
          <Text style={styles.copy}>Die Karte zeigt verfügbare Standorte im aktuellen Kartenausschnitt. Alle passenden Profile stehen in der Liste.</Text>
        </GlassCard>
      ) : (
        <GlassCard strong>
          {visibleProfiles.length ? visibleProfiles.map((profile) => (
            <Pressable key={profile.id} onPress={() => openProfile(profile)} style={styles.row} accessibilityRole="button">
              <Text style={styles.name}>{profile.nickname}</Text>
              <Text style={styles.copy}>{profile.age} Jahre</Text>
            </Pressable>
          )) : <Text style={styles.copy}>Derzeit sind keine passenden Profile sichtbar.</Text>}
        </GlassCard>
      )}
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  copy: { color: affairGoTheme.colors.textMuted, lineHeight: 22, marginVertical: 8 },
  filters: { flexDirection: 'row', gap: 8, marginVertical: 16 },
  row: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: affairGoTheme.colors.line },
  name: { color: affairGoTheme.colors.text, fontSize: 18, fontWeight: '700' },
});

export default MatchingMapScreen;
