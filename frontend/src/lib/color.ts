// Portuguese color name (feminine, "na cor ...") for aria-labels. Coarse on purpose.
export function colorName(hex: string): string {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255)
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2
  const sat = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1))
  if (sat < 0.1 || l < 0.12 || l > 0.85) return l < 0.25 ? 'preta' : l > 0.8 ? 'branca' : 'cinza'
  const h = max === r ? ((g - b) / (max - min) + 6) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4
  const deg = h * 60
  const stops: [number, string][] = [[15, 'vermelha'], [45, 'laranja'], [70, 'amarela'], [165, 'verde'], [255, 'azul'], [290, 'roxa'], [340, 'rosa']]
  return stops.find(([max]) => deg < max)?.[1] ?? 'vermelha'
}
