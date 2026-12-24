import { useTheme } from '@/context/ThemeContext';
import { CheckCircle2, XCircle } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export type QuizOptionVisualState =
  | 'idle'
  | 'selected'
  | 'correct'
  | 'wrong'
  | 'dimmed';

interface QuizOptionButtonProps {
  index: number;
  text: string;
  state: QuizOptionVisualState;
  disabled?: boolean;
  onPress: () => void;
}

const LETTERS = ['A', 'B', 'C', 'D'];

export function QuizOptionButton({
  index,
  text,
  state,
  disabled = false,
  onPress,
}: QuizOptionButtonProps) {
  const { colors } = useTheme();
  const letter = LETTERS[index] ?? String(index + 1);

  const styleMap = {
    idle: {
      bg: colors.surface,
      border: colors.border,
      badgeBg: colors.surfaceAlt,
      badgeText: colors.text,
      text: colors.text,
      opacity: 1,
    },
    selected: {
      bg: colors.indigoBg,
      border: colors.indigoSolid,
      badgeBg: colors.indigoSolid,
      badgeText: '#FFFFFF',
      text: colors.text,
      opacity: 1,
    },
    correct: {
      bg: colors.emeraldBg,
      border: colors.emeraldSolid,
      badgeBg: colors.emeraldSolid,
      badgeText: '#FFFFFF',
      text: colors.emeraldText,
      opacity: 1,
    },
    wrong: {
      bg: colors.roseBg,
      border: colors.roseSolid,
      badgeBg: colors.roseSolid,
      badgeText: '#FFFFFF',
      text: colors.roseText,
      opacity: 1,
    },
    dimmed: {
      bg: colors.surface,
      border: colors.border,
      badgeBg: colors.surfaceAlt,
      badgeText: colors.muted,
      text: colors.muted,
      opacity: 0.55,
    },
  }[state];

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected: state === 'selected', disabled }}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: styleMap.bg,
          borderColor: styleMap.border,
          borderWidth: state === 'selected' || state === 'correct' || state === 'wrong' ? 1.5 : 1,
          opacity: pressed && !disabled ? 0.85 : styleMap.opacity,
        },
      ]}
    >
      <View style={[styles.letterBadge, { backgroundColor: styleMap.badgeBg }]}>
        <Text style={[styles.letterText, { color: styleMap.badgeText }]}>
          {letter}
        </Text>
      </View>

      <Text style={[styles.optionText, { color: styleMap.text }]}>{text}</Text>

      {state === 'correct' && (
        <CheckCircle2 size={20} color={colors.emeraldSolid} />
      )}
      {state === 'wrong' && <XCircle size={20} color={colors.roseSolid} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 58,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  letterBadge: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letterText: {
    fontSize: 13,
    fontWeight: '800',
  },
  optionText: {
    flex: 1,
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '600',
  },
});
