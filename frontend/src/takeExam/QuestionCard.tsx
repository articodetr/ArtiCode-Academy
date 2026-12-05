// One question of an attempt in progress (MOD-09 phase 2): its number out of
// the total, its points, the prompt, and its choices as ONE radio group
// labelled by the prompt — the options of a `single_choice` question, «صحيح» /
// «خطأ» for a `true_false` one — plus «مسح الإجابة». Native radio buttons, so
// the arrow keys move inside the group and Tab leaves it; each choice is a
// full-width label, easy to hit on a phone.
//
// Since TSK-089 the question may carry a picture (prompt or choice), and the
// three new types — `fill_blank`, `ordering`, `matching` — are answered with
// the shared controls of questions/answer (the same as the lesson exercises).
//
// It renders the question and the learner's own answer, and NOTHING else: it
// never reads `question.review` — no grading and no correct-answer mark exist
// on this screen (SEC-R-24).
import { useId, useState } from 'react'
import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import type { AttemptQuestion } from '../api/myAttempts'
import { useLocalized } from '../i18n/useLocalized'
import { QuestionAnswerInput, QuestionImage } from '../questions/answer/QuestionAnswerInput'
import { draftOfShown, isComposedType } from '../questions/answer/answer.model'
import type { AnswerDraft } from '../questions/answer/answer.model'
import { localizedLabel } from '../users/users.format'
import { isAnswered, orderAnswer, pairsAnswer, radioValueOf, textAnswer } from './takeExam.answers'
import type { LocalAnswer } from './takeExam.answers'
import { choicesOf } from './takeExam.format'

interface QuestionCardProps {
  question: Pick<AttemptQuestion, 'id' | 'type' | 'points' | 'prompt' | 'options'> & Partial<Pick<AttemptQuestion, 'imageUrl' | 'items' | 'matches'>>
  /** 1-based position in the exam's order. */
  number: number
  total: number
  /** The answer on screen. */
  answer: LocalAnswer | undefined
  /** True once answers are no longer taken (the submit is running, or the time is over). */
  disabled: boolean
  /** The whole new answer of this question; null clears it. */
  onAnswer: (answer: LocalAnswer) => void
  /** The heading takes the focus when the learner moves to this question. */
  headingRef: RefObject<HTMLHeadingElement | null>
}

export function QuestionCard({ question, number, total, answer, disabled, onAnswer, headingRef }: QuestionCardProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const headingId = useId()
  // A clear remounts the shared controls, so a partial matching or an unconfirmed order is emptied too.
  const [cleared, setCleared] = useState(0)
  const promptId = useId()
  const choices = choicesOf(question, { trueOption: t('takeExam.question.trueOption'), falseOption: t('takeExam.question.falseOption') }, language)
  const selected = radioValueOf(answer)
  const answered = isAnswered(answer)
  const newType = question.type === 'fill_blank' || isComposedType(question.type)
  const shared = { type: question.type, options: question.options.map((option) => ({ id: option.id, text: option.text, imageUrl: option.imageUrl ?? null })), items: question.items ?? [], matches: question.matches ?? [] }
  const toLocal = (draft: AnswerDraft | null) => {
    if (draft === null) return null
    if (draft.text !== null) return textAnswer(draft.text)
    if (draft.order !== null) return orderAnswer(draft.order)
    if (draft.pairs !== null) return pairsAnswer(draft.pairs)
    return null
  }

  return (
    <section className="take-card take-question" aria-labelledby={headingId} data-testid="question-card">
      <div className="take-question__head">
        <h2 id={headingId} ref={headingRef} tabIndex={-1} className="take-question__heading">
          {t('takeExam.question.heading', { number, total })}
        </h2>
        <span className="take-question__points">{t('takeExam.question.points', { points: question.points })}</span>
      </div>

      {/* A plain element: `dir="auto"` follows the prompt's own language (antd Typography's RTL class would override it). */}
      <div id={promptId} className="take-prompt" dir="auto">
        {localizedLabel(question.prompt, language)}
      </div>
      <QuestionImage url={question.imageUrl} alt={t('exercises.answer.imageAlt')} />

      {newType ? (
        <QuestionAnswerInput
          // Remounted by «مسح الإجابة»; a whole answer from outside (another tab, a re-read) updates the controls in place.
          key={`${question.id}:${cleared}`}
          question={shared}
          answer={draftOfShown(answer ?? null)}
          onChange={(draft) => onAnswer(toLocal(draft))}
          disabled={disabled}
          name={question.id}
          labelledBy={promptId}
        />
      ) : choices.length > 0 ? (
        <div role="radiogroup" aria-labelledby={promptId} className="take-options">
          {choices.map((choice) => (
            <label key={choice.value} className={`take-option${selected === choice.value ? ' take-option--selected' : ''}${disabled ? ' take-option--disabled' : ''}`}>
              <input
                type="radio"
                className="take-option__input"
                // One name per question: the browser's own arrow-key group.
                name={`take-question-${question.id}`}
                value={choice.value}
                checked={selected === choice.value}
                disabled={disabled}
                onChange={() => onAnswer(choice.answer)}
              />
              <span className="take-option__text">
                <bdi>{choice.label}</bdi>
                <QuestionImage url={question.options.find((option) => option.id === choice.value)?.imageUrl} alt={t('exercises.answer.optionImageAlt', { number: choices.indexOf(choice) + 1 })} className="qa-option__image" />
              </span>
            </label>
          ))}
        </div>
      ) : (
        <p className="take-muted">{t('takeExam.question.noOptions')}</p>
      )}

      <div className="take-question__foot">
        <button
          type="button"
          className="take-link-button"
          // Kept focusable while there is nothing to clear, so the focus is not lost after a clear.
          aria-disabled={!answered || disabled}
          disabled={disabled}
          onClick={() => {
            if (answered && !disabled) onAnswer(null)
            if (!disabled) setCleared((count) => count + 1)
          }}
        >
          {t('takeExam.question.clear')}
        </button>
      </div>
    </section>
  )
}
