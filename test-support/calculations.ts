import type { CalculatorForm, PieceForm } from '../src/domain/calc/form'

const piece = (id: string, name: string, kind: PieceForm['kind'], width: string, height: string, more: Partial<PieceForm> = {}): PieceForm => ({
  id, name, kind, width, top: '', height, quantity: '1', pattern: 'plain', factor: '1', ...more,
})

/** A complete sweater with a weighed swatch, as it is typed in. */
export const SWEATER_INPUTS: CalculatorForm = {
  yarn: { grams: '50', meters: '100' },
  gauge: { stitches: '20', rows: '28' },
  ribGauge: { stitches: '24', rows: '30' },
  swatch: { width: '15', height: '15', grams: '12', pattern: 'plain' },
  margin: '10',
  pieces: [
    piece('hem', 'Hem', 'tube', '101,5', '6', { pattern: 'rib' }),
    piece('body', 'Body', 'tube', '101.5', '52.5'),
    piece('sleeve', 'Sleeve', 'trapezoid', '22', '41.4', { top: '36.5', quantity: '2' }),
  ],
}
