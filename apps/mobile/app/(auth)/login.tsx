import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function LoginScreen() {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.title}>EduCode AI</Text>
        <Text style={styles.subtitle}>
          Ecranul de autentificare Supabase va fi implementat în Pasul 6.
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAFAFA',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    padding: 24,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: '#09090B',
  },
  subtitle: {
    marginTop: 8,
    fontSize: 14,
    color: '#52525B',
    lineHeight: 20,
  },
});
