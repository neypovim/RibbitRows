import type { CalculatorForm, Evaluation, PieceField, SectionField } from '../../domain/calc/form'
import { useI18n, type Translate } from '../../i18n'

/** The name of a piece, or its place in the list if it has none. */
export const pieceName = (t: Translate, form: CalculatorForm, i: number): string => form.pieces[i]!.name.trim() || t('numberedPiece', { n: i + 1 })

/** Everything that still has to be filled in, and where. */
export function MissingList({ form, evaluation }: { form: CalculatorForm; evaluation: Evaluation }) {
  const { t } = useI18n()
  const list = (fields: (SectionField | PieceField)[]) => fields.map((f) => t(`field_${f}`)).join(', ')
  return (
    <ul className="missing">
      {evaluation.missing.map(({ section, fields }) => (
        <li key={section}>{section === 'pieces' ? t('missingPieces') : t('missingFields', { where: t(`where_${section}`), what: list(fields) })}</li>
      ))}
      {evaluation.pieces.map(({ missing }, i) => missing.length > 0 && (
        <li key={form.pieces[i]!.id}>{t('missingPiece', { name: pieceName(t, form, i), what: list(missing) })}</li>
      ))}
    </ul>
  )
}
