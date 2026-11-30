import vocabulary from 'virtual:jwasm-vocabulary';

export const masmConfiguration = {
  comments: { lineComment: ';' },
  brackets: [['[', ']'], ['(', ')']],
  autoClosingPairs: [
    { open: '[', close: ']' }, { open: '(', close: ')' },
    { open: '"', close: '"', notIn: ['string', 'comment'] },
    { open: "'", close: "'", notIn: ['string', 'comment'] },
  ],
};

export const masmTokens = {
  ...vocabulary,
  ignoreCase: true,
  defaultToken: '',
  tokenizer: {
    root: [
      [/;.*$/, 'comment'],
      [/(^\s*(?:(?:[\w_@$?]+)\s*::?\s*)?comment\s+)(\.)/, ['keyword.directive', { token: 'comment', next: '@dotComment' }]],
      [/(^\s*(?:(?:[\w_@$?]+)\s*::?\s*)?comment\s+)(\S)/, ['keyword.directive', { token: 'comment', next: '@blockComment.$2' }]],
      [/"(?:""|[^"])*"?|'(?:''|[^'])*'?/, 'string'],
      [/(\binclude(?:lib)?)(\s+)("[^"]*"|'[^']*'|<[^>]*>|[^;\s]+)/, ['keyword.directive', '', 'string']],
      [/<(?:![^\n]|[^<>!])*?>/, 'string'],
      [/`[^`]*`/, 'identifier'],
      [/^\s*(?:[a-z_@$?][\w@$?]*)(?=\s+(?:proc|label|segment|macro|struct|struc|union|record|typedef|equ|textequ|db|dw|dd|dq|dt|df|do)\b)/, 'type.identifier'],
      [/^\s*(?!(?:cs|ds|es|fs|gs|ss)\s*:)\.?[a-z_@$?][\w@$?]*(?=\s*:)/, 'type.identifier'],
      [/\d+\.\d*(?:e[+-]?\d+)?(?![\w@$?])/, 'number.float'],
      [/\d[\da-f]*[hr](?![\w@$?])|[01]+[by](?![\w@$?])|[0-7]+[oq](?![\w@$?])|\d+[dt]?(?![\w@$?])/, 'number'],
      [/\.?[\w@$?]+/, {
        cases: {
          '@registers': 'variable.predefined',
          '@directives': 'keyword.directive',
          '@instructions': 'keyword.instruction',
          '@types': 'type',
          '@operators': 'operator',
          '@keywords': 'keyword',
          '@default': 'identifier',
        },
      }],
      [/[[\]()]/, '@brackets'],
      [/[+*/%&|^~=!<>-]+/, 'operator'],
      [/[:,.\\]/, 'delimiter'],
    ],
    blockComment: [
      [/./, { cases: {
        '$#==$S2': { cases: { '@eos': { token: 'comment', next: '@pop' }, '@default': { token: 'comment', switchTo: '@commentEnd' } } },
        '@default': 'comment',
      } }],
    ],
    dotComment: [
      [/[^.]+/, 'comment'],
      [/\..*$/, { token: 'comment', next: '@pop' }],
    ],
    commentEnd: [
      [/.+$/, { token: 'comment', next: '@pop' }],
    ],
  },
};
