import type { CodingLanguage } from '@/lib/types';
import { CODE_THEME } from '@/theme/tokens';
import { Code2 } from 'lucide-react-native';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

interface CodeSnippetCardProps {
  code: string;
  language: CodingLanguage;
}

const CPP_KEYWORDS = new Set([
  'for',
  'while',
  'do',
  'if',
  'else',
  'switch',
  'case',
  'break',
  'continue',
  'return',
  'using',
  'namespace',
  'std',
  'include',
  'struct',
  'class',
  'const',
  'true',
  'false',
  'nullptr',
]);

const CPP_TYPES = new Set([
  'int',
  'long',
  'double',
  'float',
  'char',
  'bool',
  'void',
  'string',
  'vector',
  'size_t',
  'cout',
  'cin',
  'endl',
]);

const PYTHON_KEYWORDS = new Set([
  'def',
  'return',
  'for',
  'while',
  'in',
  'if',
  'elif',
  'else',
  'break',
  'continue',
  'and',
  'or',
  'not',
  'True',
  'False',
  'None',
  'import',
  'from',
  'as',
  'pass',
]);

const PYTHON_BUILTINS = new Set([
  'print',
  'range',
  'len',
  'int',
  'str',
  'float',
  'list',
  'dict',
  'set',
  'min',
  'max',
  'sum',
  'input',
  'sorted',
]);

interface Token {
  text: string;
  color: string;
}

function tokenizeLine(line: string, language: CodingLanguage): Token[] {
  const commentMarker = language === 'python' ? '#' : '//';
  const keywords = language === 'python' ? PYTHON_KEYWORDS : CPP_KEYWORDS;
  const types = language === 'python' ? PYTHON_BUILTINS : CPP_TYPES;

  // Split trailing line comment first (outside strings)
  let codePart = line;
  let commentPart = '';
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inDouble && line[i - 1] !== '\\') inSingle = !inSingle;
    else if (ch === '"' && !inSingle && line[i - 1] !== '\\') inDouble = !inDouble;
    else if (!inSingle && !inDouble && line.startsWith(commentMarker, i)) {
      // Allow #include in C++
      if (language === 'cpp' && commentMarker === '//') {
        codePart = line.slice(0, i);
        commentPart = line.slice(i);
        break;
      }
      if (language === 'python') {
        codePart = line.slice(0, i);
        commentPart = line.slice(i);
        break;
      }
    }
  }

  const tokens: Token[] = [];
  const regex = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(codePart)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({
        text: codePart.slice(lastIndex, match.index),
        color: CODE_THEME.plain,
      });
    }

    const value = match[0];
    let color: string = CODE_THEME.plain;
    if (value.startsWith('"') || value.startsWith("'")) {
      color = CODE_THEME.string;
    } else if (/^\d/.test(value)) {
      color = CODE_THEME.number;
    } else if (keywords.has(value)) {
      color = CODE_THEME.keyword;
    } else if (types.has(value)) {
      color = CODE_THEME.type;
    }

    tokens.push({ text: value, color });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < codePart.length) {
    tokens.push({ text: codePart.slice(lastIndex), color: CODE_THEME.plain });
  }
  if (commentPart) {
    tokens.push({ text: commentPart, color: CODE_THEME.comment });
  }
  if (tokens.length === 0) {
    tokens.push({ text: ' ', color: CODE_THEME.plain });
  }

  return tokens;
}

export function CodeSnippetCard({ code, language }: CodeSnippetCardProps) {
  const lines = code.replace(/\r\n/g, '\n').split('\n');
  const langLabel = language === 'python' ? 'Python 3' : 'C++17';

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Code2 size={14} color="#A1A1AA" />
          <Text style={styles.langText}>{langLabel}</Text>
        </View>
        <Text style={styles.linesText}>
          {lines.length} {lines.length === 1 ? 'linie' : 'linii'}
        </Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator
        contentContainerStyle={styles.scrollInner}
      >
        <View style={styles.codeTable}>
          {lines.map((line, index) => {
            const tokens = tokenizeLine(line, language);
            return (
              <View key={index} style={styles.codeRow}>
                <Text style={styles.lineNumber}>{index + 1}</Text>
                <Text style={styles.codeLine} selectable>
                  {tokens.map((tok, tIdx) => (
                    <Text key={tIdx} style={{ color: tok.color }}>
                      {tok.text}
                    </Text>
                  ))}
                </Text>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const MONO_FONT = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

const styles = StyleSheet.create({
  container: {
    backgroundColor: CODE_THEME.bg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: CODE_THEME.border,
    overflow: 'hidden',
  },
  header: {
    backgroundColor: CODE_THEME.headerBg,
    borderBottomWidth: 1,
    borderBottomColor: CODE_THEME.border,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  langText: {
    color: '#D4D4D8',
    fontSize: 12,
    fontWeight: '700',
  },
  linesText: {
    color: '#71717A',
    fontSize: 11,
    fontWeight: '600',
  },
  scrollInner: {
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  codeTable: {
    gap: 4,
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  lineNumber: {
    width: 24,
    marginRight: 12,
    textAlign: 'right',
    fontFamily: MONO_FONT,
    fontSize: 12.5,
    lineHeight: 20,
    color: CODE_THEME.lineNumber,
    userSelect: 'none',
  },
  codeLine: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    lineHeight: 20,
    color: CODE_THEME.plain,
  },
});
