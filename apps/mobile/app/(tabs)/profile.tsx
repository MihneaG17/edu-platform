import { StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function ProfileScreen() {
  const isDark = useColorScheme() === 'dark';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: isDark ? '#09090B' : '#FAFAFA' }]}>
      <View style={styles.container}>
        <Text style={[styles.title, { color: isDark ? '#F4F4F5' : '#09090B' }]}>Profil</Text>
        <Text style={[styles.subtitle, { color: isDark ? '#A1A1AA' : '#52525B' }]}>
          Profilul elevului, limbajul preferat (C++/Python), tema și notificările zilnice vor fi construite în Pasul 7.
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: 20, gap: 8 },
  title: { fontSize: 24, fontWeight: '800' },
  subtitle: { fontSize: 14, lineHeight: 20 },
});
