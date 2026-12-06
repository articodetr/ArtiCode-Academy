// UX-06 (TSK-096, CH-0445): one sentence under the exam's numbers that says what they mean, computed from the values
// as they are typed — the full mark, a sample mark at 70 % of it and its percentage, whether that sample passes, and
// whether the exam counts in the final grade. Nothing here is sent to the server; it only explains.
import { Alert, Form } from 'antd'
import type { FormInstance } from 'antd'
import { useTranslation } from 'react-i18next'

const SAMPLE_SHARE = 0.7

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/** A score as it is written: at most two decimals, no trailing zeros. */
function score(value: number): string {
  return String(Math.round(value * 100) / 100)
}

export function ExamScoreExample({ form }: { form: FormInstance }) {
  const { t } = useTranslation()
  const max: unknown = Form.useWatch('maxScore', form)
  const pass: unknown = Form.useWatch('passScore', form)
  const weight: unknown = Form.useWatch('weight', { form, preserve: true })
  if (!isNumber(max) || max <= 0) return null

  const sample = Math.round(max * SAMPLE_SHARE * 100) / 100
  const parts = [t('exams.example.mark', { sample: score(sample), max: score(max), percent: Math.round((sample / max) * 100) })]
  if (isNumber(pass)) parts.push(t(sample >= pass ? 'exams.example.passes' : 'exams.example.fails', { pass: score(pass) }))
  parts.push(isNumber(weight) && weight > 0 ? t('exams.example.counts', { weight: score(weight) }) : t('exams.example.notCounted'))

  return <Alert type="info" showIcon title={t('exams.example.title')} description={parts.join(' ')} style={{ marginBottom: 16 }} data-testid="exam-score-example" />
}
