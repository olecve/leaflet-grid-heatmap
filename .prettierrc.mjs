export default {
  arrowParens: 'avoid',
  endOfLine: 'lf',
  printWidth: 120,
  proseWrap: 'always',
  semi: false,
  singleQuote: true,
  tabWidth: 2,
  importOrder: ['^[./]', '^.+\\.css$'],
  importOrderSeparation: true,
  importOrderSortSpecifiers: true,
  plugins: ['@trivago/prettier-plugin-sort-imports'],
}
