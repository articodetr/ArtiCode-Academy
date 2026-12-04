// A learner's answer beside the key the SERVER sent (TSK-089 — local, roadmap §4u): which choice was right, the
// accepted answers of a fill-in-the-blank question, the correct order beside the learner's, and each pair with its
// correct match. Shared by the lesson exercises and the finished online exam. It never decides what is right: without
// a key it shows only what the learner answered.
import { CheckCircleFilled, CloseCircleFilled } from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import type { ExerciseKey, PresentedQuestion } from '../../api/lessonBlocks'
import { useLocalized } from '../../i18n/useLocalized'
import type { LocalizedLabel } from '../../api/users'
import { localizedLabel } from '../../users/users.format'
import { QuestionImage } from './QuestionAnswerInput'
import type { AnswerDraft } from './answer.model'
import './questionAnswer.css'

interface AnswerKeyViewProps {
  question: Pick<PresentedQuestion, 'type' | 'options' | 'items' | 'matches'>
  answer: AnswerDraft | null
  /** The server's key; null shows the learner's answer alone. */
  answerKey: ExerciseKey | null
  /** Show the explanation the key carries (default true). */
  withExplanation?: boolean
  /** The key alone, without a learner's answer (a teacher's frozen copy). */
  keyOnly?: boolean
}

export function AnswerKeyView({ question, answer, answerKey, withExplanation = true, keyOnly = false }: AnswerKeyViewProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const label = (text: LocalizedLabel) => localizedLabel(text, language)
  const textOf = (list: readonly { key: string; text: LocalizedLabel }[], key: string | undefined) => {
    const found = key === undefined ? undefined : list.find((entry) => entry.key === key)
    return found ? label(found.text) : t('exercises.key.noAnswer')
  }
  const mark = (ok: boolean) =>
    ok ? <CheckCircleFilled className="qa-mark qa-mark--ok" aria-label={t('exercises.key.right')} /> : <CloseCircleFilled className="qa-mark qa-mark--wrong" aria-label={t('exercises.key.wrong')} />

  let body: React.ReactNode = null
  switch (question.type) {
    case 'single_choice':
    case 'true_false': {
      const choices =
        question.type === 'true_false'
          ? [
              { value: 'true', text: t('exercises.answer.trueOption'), imageUrl: null },
              { value: 'false', text: t('exercises.answer.falseOption'), imageUrl: null },
            ]
          : question.options.map((option) => ({ value: option.id, text: label(option.text), imageUrl: option.imageUrl }))
      const chosen = answer?.optionId ?? (answer?.value === null || answer?.value === undefined ? null : String(answer.value))
      const correct = answerKey ? (question.type === 'true_false' ? (answerKey.correctAnswer === null ? null : String(answerKey.correctAnswer)) : answerKey.correctOptionId) : null
      body = (
        <ul className="qa-key__choices">
          {choices.map((choice, index) => (
            <li key={choice.value} className={`qa-key__choice${choice.value === chosen ? ' qa-key__choice--chosen' : ''}${choice.value === correct ? ' qa-key__choice--correct' : ''}`}>
              <span className="qa-key__choice-text">
                <bdi>{choice.text}</bdi>
              </span>
              <QuestionImage url={choice.imageUrl} alt={t('exercises.answer.optionImageAlt', { number: index + 1 })} className="qa-option__image" />
              {choice.value === chosen ? <span className="qa-tag qa-tag--chosen">{t('exercises.key.yourAnswer')}</span> : null}
              {choice.value === correct ? <span className="qa-tag qa-tag--correct">{t('exercises.key.correctAnswer')}</span> : null}
            </li>
          ))}
        </ul>
      )
      break
    }
    case 'fill_blank':
      body = (
        <dl className="qa-key__pairs">
          {keyOnly ? null : (
            <>
              <dt>{t('exercises.key.yourAnswer')}</dt>
              <dd>
                <bdi>{answer?.text?.trim() ? answer.text : t('exercises.key.noAnswer')}</bdi>
              </dd>
            </>
          )}
          {answerKey?.acceptedAnswers ? (
            <>
              <dt>{t('exercises.key.accepted')}</dt>
              <dd>
                {answerKey.acceptedAnswers.map((accepted, index) => (
                  <span key={index} className="qa-tag qa-tag--correct">
                    <bdi>{label(accepted)}</bdi>
                  </span>
                ))}
              </dd>
            </>
          ) : null}
        </dl>
      )
      break
    case 'ordering': {
      const mine = answer?.order ?? null
      const right = answerKey?.correctOrder ?? null
      body = (
        <div className="qa-key__columns">
          <div hidden={keyOnly}>
            <p className="qa-key__heading">{t('exercises.key.yourOrder')}</p>
            {mine ? (
              <ol className="qa-key__list">
                {mine.map((key, index) => (
                  <li key={key}>
                    {right ? mark(right[index] === key) : null} <bdi>{textOf(question.items, key)}</bdi>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="qa-hint">{t('exercises.key.noAnswer')}</p>
            )}
          </div>
          {right ? (
            <div>
              <p className="qa-key__heading">{t('exercises.key.correctOrder')}</p>
              <ol className="qa-key__list qa-key__list--correct">
                {right.map((key) => (
                  <li key={key}>
                    <bdi>{textOf(question.items, key)}</bdi>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
        </div>
      )
      break
    }
    case 'matching': {
      const mine = answer?.pairs ?? null
      const right = answerKey?.correctPairs ?? null
      body = (
        <table className="qa-key__table">
          <thead>
            <tr>
              <th scope="col">{t('exercises.key.item')}</th>
              {keyOnly ? null : <th scope="col">{t('exercises.key.yourMatch')}</th>}
              {right ? <th scope="col">{t('exercises.key.correctMatch')}</th> : null}
            </tr>
          </thead>
          <tbody>
            {question.items.map((item) => (
              <tr key={item.key}>
                <th scope="row">
                  <bdi>{label(item.text)}</bdi>
                </th>
                {keyOnly ? null : (
                  <td>
                    {right && mine ? mark(mine[item.key] === right[item.key]) : null} <bdi>{textOf(question.matches, mine?.[item.key])}</bdi>
                  </td>
                )}
                {right ? (
                  <td>
                    <bdi>{textOf(question.matches, right[item.key])}</bdi>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      )
      break
    }
  }

  return (
    <div className="qa-key" data-testid="answer-key-view">
      {body}
      {withExplanation && answerKey?.explanation ? (
        <div className="qa-key__explanation">
          <strong>{t('exercises.key.explanation')}</strong>
          <div dir="auto">{label(answerKey.explanation)}</div>
        </div>
      ) : null}
    </div>
  )
}
