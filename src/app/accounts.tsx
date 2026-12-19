import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AccountsSection } from '../components/AccountsSection';
import { RevealScrollView, StaggerEnter } from '../components/StaggerEnter';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';

/** Full accounts & sources configuration — linked from Snapshot “See all”. */
export default function AccountsScreen() {
  const insets = useSafeAreaInsets();
  return (
    <RevealScrollView
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32 },
      ]}
      style={styles.root}
    >
      <Pressable onPress={() => router.back()} style={styles.back}>
        <Ionicons color={colors.lavender} name="chevron-back" size={22} />
        <Text style={styles.backText}>Snapshot</Text>
      </Pressable>
      <StaggerEnter>
        <AccountsSection />
      </StaggerEnter>
    </RevealScrollView>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.canvas, flex: 1 },
  content: { gap: 14, paddingHorizontal: 20 },
  back: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 2, marginBottom: 4 },
  backText: { color: colors.lavender, fontFamily: fonts.medium, fontSize: 16 },
});
