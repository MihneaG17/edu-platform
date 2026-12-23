import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function QuizScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isDark = useColorScheme() === 'dark';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: isDark ? '#09090B' : '#FAFAFA' }]}>
      <View style={styles.container}>
        <Text style={[styles.title, { color: isDark ? '#F4F4F5' : '#09090B' }]}>
          Quiz ({id})
        </Text>
        <Text style={[styles.subtitle, { color: isDark ? '#A1A1AA' : '#52525B' }]}>
          Interfața interactivă de quiz va fi implementată în Pasul 7.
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
