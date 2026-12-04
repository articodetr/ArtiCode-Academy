// The answering controls of one presented question (TSK-089 — local, roadmap §4u), shared by the online exam page and
// the lesson exercises — the five types of the server's one engine:
//
//   - single_choice / true_false: native radios of one name (the arrow keys walk them), each a full-width label; a
//     choice may carry its own picture.
//   - fill_blank: one text field; the server compares it after normalising (marks, tatweel, alef forms, spaces).
//   - ordering: the items in a list the learner reorders by dragging a row, or — on a phone and from the keyboard —
//     with each row's «up» / «down» buttons; the focus follows the moved row. The presented order is no answer until
//     the learner moves an item or confirms it as theirs.
//   - matching: for each first side, a native select of the other sides; a side chosen for another item moves here.
//     A matching is sent only once every item is matched (a partial one is no answer).
//
// It shows what the learner chose and NOTHING about which answer is right; feedback is AnswerKeyView's, from the key
// the server sent. The parent remounts it (a `key`) for a new attempt and to clear it.
import { ArrowDownOutlined, ArrowUpOutlined, HolderOutlined } from '@ant-design/icons'
import { useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { PresentedQuestion } from '../../api/lessonBlocks'
import { useLocalized } from '../../i18n/useLocalized'
import { localizedLabel } from '../../users/users.format'
import { TYPED_ANSWER_MAX, booleanDraft, choiceDraft, isCompleteAnswer, moveKey, orderDraft, pairWith, pairsDraft, textDraft } from './answer.model'
import type { AnswerDraft } from './answer.model'
import './questionAnswer.css'

interface QuestionAnswerInputProps {
  question: Pick<PresentedQuestion, 'type' | 'options' | 'items' | 'matches'>
  /** The answer on screen; null = none. */
  answer: AnswerDraft | null
  /** A whole new answer, or null when it is cleared or no longer whole (an ordering not confirmed, a partial matching). */
  onChange: (answer: AnswerDraft | null) => void
  disabled?: boolean
  /** Unique per question on the page: the radios' name and the fields' ids derive from it. */
  name: string
  /** The id of the prompt that labels the controls. */
  labelledBy?: string
}

export function QuestionAnswerInput({ question, answer, onChange, disabled = false, name, labelledBy }: QuestionAnswerInputProps) {
  switch (question.type) {
    case 'single_choice':
    case 'true_false':
      return <ChoiceInput question={question} answer={answer} onChange={onChange} disabled={disabled} name={name} labelledBy={labelledBy} />
    case 'fill_blank':
      return <TypedInput answer={answer} onChange={onChange} disabled={disabled} name={name} labelledBy={labelledBy} />
    case 'ordering':
      return <OrderingInput question={question} answer={answer} onChange={onChange} disabled={disabled} name={name} labelledBy={labelledBy} />
    case 'matching':
      return <MatchingInput question={question} answer={answer} onChange={onChange} disabled={disabled} name={name} labelledBy={labelledBy} />
  }
}

/** The picture of a prompt or a choice: an https link at its source, never uploaded; hidden when it fails. */
export function QuestionImage({ url, alt, className }: { url: string | null | undefined; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false)
  if (!url || failed) return null
  return <img src={url} alt={alt} className={className ?? 'qa-image'} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
}

function ChoiceInput({ question, answer, onChange, disabled, name, labelledBy }: QuestionAnswerInputProps & { disabled: boolean }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const choices =
    question.type === 'true_false'
      ? [
          { value: 'true', label: t('exercises.answer.trueOption'), imageUrl: null, draft: booleanDraft(true) },
          { value: 'false', label: t('exercises.answer.falseOption'), imageUrl: null, draft: booleanDraft(false) },
        ]
      : question.options.map((option) => ({ value: option.id, label: localizedLabel(option.text, language), imageUrl: option.imageUrl, draft: choiceDraft(option.id) }))
  const selected = answer === null ? '' : answer.optionId !== null ? answer.optionId : answer.value === null ? '' : answer.value ? 'true' : 'false'
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="qa-options">
      {choices.map((choice, index) => (
        <label key={choice.value} className={`qa-option${selected === choice.value ? ' qa-option--selected' : ''}${disabled ? ' qa-option--disabled' : ''}`}>
          <input type="radio" className="qa-option__input" name={`qa-${name}`} value={choice.value} checked={selected === choice.value} disabled={disabled} onChange={() => onChange(choice.draft)} />
          <span className="qa-option__body">
            <span className="qa-option__text">
              <bdi>{choice.label}</bdi>
            </span>
            <QuestionImage url={choice.imageUrl} alt={t('exercises.answer.optionImageAlt', { number: index + 1 })} className="qa-option__image" />
          </span>
        </label>
      ))}
    </div>
  )
}

function TypedInput({ answer, onChange, disabled, name, labelledBy }: Omit<QuestionAnswerInputProps, 'question'> & { disabled: boolean }) {
  const { t } = useTranslation()
  return (
    <div className="qa-typed">
      <input
        id={`qa-${name}-text`}
        type="text"
        className="qa-typed__input"
        dir="auto"
        autoComplete="off"
        spellCheck={false}
        aria-labelledby={labelledBy}
        placeholder={t('exercises.answer.textPlaceholder')}
        maxLength={TYPED_ANSWER_MAX}
        value={answer?.text ?? ''}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value.trim() === '' ? null : textDraft(event.target.value))}
      />
    </div>
  )
}

function OrderingInput({ question, answer, onChange, disabled, name, labelledBy }: QuestionAnswerInputProps & { disabled: boolean }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const presented = question.items.map((item) => item.key)
  const order = answer?.order && isCompleteAnswer(question, answer) ? answer.order : presented
  const confirmed = isCompleteAnswer(question, answer)
  const list = useRef<HTMLOListElement>(null)
  const dragging = useRef<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const textOf = (key: string) => {
    const item = question.items.find((entry) => entry.key === key)
    return item ? localizedLabel(item.text, language) : key
  }

  const move = (from: number, to: number, focus?: 'up' | 'down') => {
    if (disabled || from === to) return
    const next = moveKey(order, from, to)
    onChange(orderDraft(next))
    if (focus) {
      const key = order[from]
      setTimeout(() => {
        const row = list.current?.querySelector(`[data-item-key="${key}"]`)
        const same = row?.querySelector<HTMLButtonElement>(`button[data-move="${focus}"]:not(:disabled)`)
        ;(same ?? row?.querySelector<HTMLButtonElement>('button[data-move]:not(:disabled)'))?.focus()
      }, 0)
    }
  }

  const onDrop = (event: DragEvent<HTMLLIElement>, index: number) => {
    event.preventDefault()
    const from = dragging.current
    dragging.current = null
    setOver(null)
    if (from !== null) move(from, index)
  }

  return (
    <div className="qa-ordering">
      <p className="qa-hint">{t('exercises.answer.orderHint')}</p>
      <ol ref={list} className="qa-ordering__list" aria-labelledby={labelledBy} id={`qa-${name}-order`}>
        {order.map((key, index) => {
          const label = textOf(key)
          return (
            <li
              key={key}
              data-item-key={key}
              className={`qa-ordering__item${over === index ? ' qa-ordering__item--over' : ''}`}
              draggable={!disabled}
              onDragStart={(event) => {
                dragging.current = index
                event.dataTransfer.effectAllowed = 'move'
                event.dataTransfer.setData('text/plain', key)
              }}
              onDragOver={(event) => {
                if (dragging.current === null) return
                event.preventDefault()
                setOver(index)
              }}
              onDragLeave={() => setOver((current) => (current === index ? null : current))}
              onDrop={(event) => onDrop(event, index)}
              onDragEnd={() => {
                dragging.current = null
                setOver(null)
              }}
            >
              <span className="qa-ordering__handle" aria-hidden>
                <HolderOutlined />
              </span>
              <span className="qa-ordering__number" aria-hidden>
                {index + 1}
              </span>
              <span className="qa-ordering__text">
                <bdi>{label}</bdi>
              </span>
              <span className="qa-ordering__buttons">
                <button type="button" className="qa-icon-button" data-move="up" aria-label={t('exercises.answer.moveUp', { item: label })} disabled={disabled || index === 0} onClick={() => move(index, index - 1, 'up')}>
                  <ArrowUpOutlined aria-hidden />
                </button>
                <button type="button" className="qa-icon-button" data-move="down" aria-label={t('exercises.answer.moveDown', { item: label })} disabled={disabled || index === order.length - 1} onClick={() => move(index, index + 1, 'down')}>
                  <ArrowDownOutlined aria-hidden />
                </button>
              </span>
            </li>
          )
        })}
      </ol>
      {confirmed ? null : (
        <div className="qa-ordering__confirm">
          <span className="qa-hint">{t('exercises.answer.orderUnset')}</span>
          <button type="button" className="qa-link-button" disabled={disabled} onClick={() => onChange(orderDraft(order))}>
            {t('exercises.answer.orderConfirm')}
          </button>
        </div>
      )}
    </div>
  )
}

function MatchingInput({ question, answer, onChange, disabled, name, labelledBy }: QuestionAnswerInputProps & { disabled: boolean }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  // A partial matching lives here only: the parent holds a whole answer or none.
  const [draft, setDraft] = useState<Record<string, string>>(() => answer?.pairs ?? {})
  const [seen, setSeen] = useState(answer)
  if (seen !== answer) {
    setSeen(answer)
    // A whole answer from outside (a resumed attempt, another tab) replaces the draft. A null one does not: it is also
    // what this control sends for a partial matching. To clear the controls the parent remounts them (a new `key`).
    if (answer?.pairs) setDraft(answer.pairs)
  }
  const complete = question.items.length > 0 && question.items.every((item) => typeof draft[item.key] === 'string')

  const choose = (itemKey: string, matchKey: string) => {
    const next = pairWith(draft, itemKey, matchKey === '' ? null : matchKey)
    setDraft(next)
    const whole = question.items.every((item) => typeof next[item.key] === 'string')
    onChange(whole ? pairsDraft(next) : null)
  }

  return (
    <div className="qa-matching" role="group" aria-labelledby={labelledBy}>
      <p className="qa-hint">{t('exercises.answer.matchHint')}</p>
      <ul className="qa-matching__list">
        {question.items.map((item) => {
          const label = localizedLabel(item.text, language)
          const id = `qa-${name}-match-${item.key}`
          return (
            <li key={item.key} className="qa-matching__row">
              <label htmlFor={id} className="qa-matching__item">
                <bdi>{label}</bdi>
              </label>
              <select id={id} className="qa-matching__select" value={draft[item.key] ?? ''} disabled={disabled} aria-label={t('exercises.answer.matchFor', { item: label })} onChange={(event) => choose(item.key, event.target.value)}>
                <option value="">{t('exercises.answer.matchPlaceholder')}</option>
                {question.matches.map((match) => (
                  <option key={match.key} value={match.key}>
                    {localizedLabel(match.text, language)}
                  </option>
                ))}
              </select>
            </li>
          )
        })}
      </ul>
      {complete ? null : <p className="qa-hint">{t('exercises.answer.matchIncomplete')}</p>}
    </div>
  )
}
