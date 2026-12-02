// The dialogs of a section (MOD-21): adding a subject (to one section or to every section of a grade) with its
// teacher, changing a subject's teacher, adding students and moving them to another section. Each is mounted per
// session; a refused request keeps the dialog open with its message.
import { Alert, App, Button, Checkbox, Empty, Flex, Form, Input, Modal, Select, Skeleton, Spin, Tag, Typography } from 'antd'
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  SCHOOL_STUDENTS_BATCH_MAX,
  addSubjectToGrade,
  addSubjectToSection,
  getGrade,
  listGrades,
  listSchoolStudents,
  placeStudents,
  setSectionSubjectTeacher,
  transferStudents,
} from '../api/school'
import type { SchoolGradeDetail, SchoolSection, SchoolSectionDetail, SchoolStudent, SectionSubject } from '../api/school'
import { useAuth } from '../auth/auth-context'
import { TeacherPicker } from '../classes/ClassPickers'
import type { SubjectsState } from '../courses/useSubjects'
import { useLoad } from '../dashboard/useLoad'
import { useLocalized } from '../i18n/useLocalized'
import { displayNameOf, localizedLabel } from '../users/users.format'
import { schoolFailureKey } from './school.view'

type AddSubjectTarget = { kind: 'section'; section: SchoolSectionDetail } | { kind: 'grade'; grade: SchoolGradeDetail }

interface AddSubjectModalProps {
  target: AddSubjectTarget
  subjects: SubjectsState
  onClose: () => void
  /** The subject was added (or every section already had it): the page reads its answer again. */
  onAdded: () => void
}

/** The subjects the target can still take: active ones, less those the section already has. */
function offered(target: AddSubjectTarget, subjects: SubjectsState) {
  const taken = new Set(target.kind === 'section' ? target.section.subjects.map((link) => link.subject.id) : [])
  return subjects.subjects.filter((subject) => subject.isActive && !taken.has(subject.id))
}

export function AddSubjectModal({ target, subjects, onClose, onAdded }: AddSubjectModalProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message } = App.useApp()
  const { hasPermission } = useAuth()
  // Naming a teacher needs its own key, and the picker reads the teachers' list.
  const mayAssign = hasPermission('classes.teachers.assign') && hasPermission('users.read')
  const [form] = Form.useForm<{ subjectId: string; teacherUserId?: string }>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const options = offered(target, subjects)
  const name = localizedLabel(target.kind === 'section' ? target.section.name : target.grade.name, language)

  const submit = async (values: { subjectId: string; teacherUserId?: string }) => {
    setError(null)
    setSaving(true)
    const input = { subjectId: values.subjectId, ...(values.teacherUserId ? { teacherUserId: values.teacherUserId } : {}) }
    try {
      if (target.kind === 'section') {
        await addSubjectToSection(target.section.id, input)
        message.success(t('school.subjects.added'))
      } else {
        const result = await addSubjectToGrade(target.grade.id, input)
        message.success(t('school.subjects.addedToGrade', { count: result.added }))
      }
      onAdded()
    } catch (caught) {
      setError(t(schoolFailureKey(caught)))
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      title={target.kind === 'section' ? t('school.subjects.addTitle', { name }) : t('school.subjects.addToGradeTitle', { name })}
      okText={t('school.subjects.submit')}
      okButtonProps={{ disabled: options.length === 0 }}
      cancelText={t('common.cancel')}
      onOk={() => form.submit()}
      onCancel={onClose}
      confirmLoading={saving}
    >
      {error ? <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} /> : null}
      {target.kind === 'grade' ? <Typography.Paragraph type="secondary">{t('school.subjects.addToGradeHint')}</Typography.Paragraph> : null}
      {subjects.loading && subjects.subjects.length === 0 ? (
        <Skeleton active paragraph={{ rows: 2 }} />
      ) : subjects.error && subjects.subjects.length === 0 ? (
        <Alert
          type="error"
          showIcon
          title={t(schoolFailureKey(subjects.error))}
          action={
            <Button size="small" onClick={subjects.reload}>
              {t('school.retry')}
            </Button>
          }
        />
      ) : options.length === 0 ? (
        <Alert type="info" showIcon title={t('school.subjects.noneLeft')} />
      ) : (
        <Form form={form} layout="vertical" requiredMark={false} onFinish={(values) => void submit(values)} disabled={saving}>
          <Form.Item name="subjectId" label={t('school.subjects.subject')} rules={[{ required: true, message: t('school.subjects.subjectRequired') }]}>
            <Select
              showSearch={{ optionFilterProp: 'label' }}
              options={options.map((subject) => ({ value: subject.id, label: localizedLabel(subject.name, language) }))}
            />
          </Form.Item>
          {mayAssign ? (
            <Form.Item name="teacherUserId" label={t('school.subjects.teacher')}>
              <TeacherPicker allowClear placeholder={t('school.subjects.teacherPlaceholder')} />
            </Form.Item>
          ) : null}
        </Form>
      )}
    </Modal>
  )
}

interface TeacherModalProps {
  link: SectionSubject
  onClose: () => void
  onSaved: (link: SectionSubject) => void
}

export function TeacherModal({ link, onClose, onSaved }: TeacherModalProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message } = App.useApp()
  const [form] = Form.useForm<{ teacherUserId: string }>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async (teacherUserId: string | null) => {
    setError(null)
    setSaving(true)
    try {
      const saved = await setSectionSubjectTeacher(link.id, teacherUserId)
      message.success(t('school.teachers.saved'))
      onSaved(saved)
    } catch (caught) {
      setError(t(schoolFailureKey(caught)))
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      title={t('school.teachers.title', { name: localizedLabel(link.subject.name, language) })}
      okText={t('common.save')}
      cancelText={t('common.cancel')}
      onOk={() => form.submit()}
      onCancel={onClose}
      confirmLoading={saving}
    >
      {error ? <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} /> : null}
      {link.teacher ? (
        <Flex justify="space-between" align="center" wrap gap={8} style={{ marginBottom: 16 }}>
          <Typography.Text type="secondary">{t('school.teachers.current', { name: displayNameOf(link.teacher) })}</Typography.Text>
          <Button size="small" danger disabled={saving} onClick={() => void save(null)}>
            {t('school.teachers.clear')}
          </Button>
        </Flex>
      ) : null}
      <Form form={form} layout="vertical" requiredMark={false} onFinish={(values) => void save(values.teacherUserId)} disabled={saving}>
        <Form.Item name="teacherUserId" label={t('school.teachers.field')} rules={[{ required: true, message: t('school.teachers.required') }]}>
          <TeacherPicker placeholder={t('school.subjects.teacherPlaceholder')} />
        </Form.Item>
      </Form>
    </Modal>
  )
}

const STUDENTS_PAGE = 50
const SEARCH_DELAY_MS = 300

interface AddStudentsModalProps {
  section: SchoolSectionDetail
  onClose: () => void
  onSaved: (section: SchoolSectionDetail) => void
}

/** Picks students by name, several at once; a student of another section is shown with it and cannot be picked. */
export function AddStudentsModal({ section, onClose, onSaved }: AddStudentsModalProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message } = App.useApp()
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const [unplacedOnly, setUnplacedOnly] = useState(true)
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set())
  const [pages, setPages] = useState<{ key: string; items: SchoolStudent[]; next: string | null }>({ key: '', items: [], next: null })
  const [loadingMore, setLoadingMore] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [text])

  const params = { q: q === '' ? undefined : q, placement: unplacedOnly ? ('unplaced' as const) : undefined, limit: STUDENTS_PAGE }
  const key = `${unplacedOnly}:${q}`
  const first = useLoad(`school:students:${key}`, true, (signal) => listSchoolStudents(params, signal))
  // The first page of this search, then what «show more» added to it.
  const more = pages.key === key ? pages : { items: [], next: first.data?.nextCursor ?? null }
  const items = [...(first.data?.items ?? []), ...more.items]

  const showMore = async () => {
    if (!more.next) return
    setLoadingMore(true)
    try {
      const page = await listSchoolStudents({ ...params, cursor: more.next })
      setPages({ key, items: [...more.items, ...page.items], next: page.nextCursor })
    } catch (caught) {
      setError(t(schoolFailureKey(caught)))
    } finally {
      setLoadingMore(false)
    }
  }

  const toggle = (id: string, checked: boolean) =>
    setPicked((current) => {
      const next = new Set(current)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })

  const save = async () => {
    setError(null)
    setSaving(true)
    try {
      const saved = await placeStudents(section.id, [...picked])
      message.success(t('school.students.added'))
      onSaved(saved)
    } catch (caught) {
      setError(t(schoolFailureKey(caught)))
      setSaving(false)
    }
  }

  let list: ReactNode
  if (first.loading) list = <Skeleton active paragraph={{ rows: 4 }} />
  else if (first.error) list = <Alert type="error" showIcon title={t(schoolFailureKey(first.error))} action={<Button size="small" onClick={first.retry}>{t('school.retry')}</Button>} />
  else if (items.length === 0) list = <Empty description={t('school.students.noneFound')} />
  else {
    list = (
      <div className="school-student-list" role="group" aria-label={t('school.students.name')}>
        {items.map(({ student, section: current }) => (
          <div key={student.id} className="school-student-list__row">
            <Checkbox
              checked={picked.has(student.id) || current?.id === section.id}
              disabled={saving || current !== null || (picked.size >= SCHOOL_STUDENTS_BATCH_MAX && !picked.has(student.id))}
              onChange={(event) => toggle(student.id, event.target.checked)}
            >
              <bdi>{displayNameOf(student)}</bdi>
            </Checkbox>
            <Tag color={current ? 'blue' : 'default'}>
              {current ? t('school.students.inSection', { section: `${localizedLabel(current.grade.name, language)} — ${localizedLabel(current.name, language)}` }) : t('school.students.unplaced')}
            </Tag>
          </div>
        ))}
        {more.next ? (
          <Button type="link" loading={loadingMore} onClick={() => void showMore()}>
            {t('school.students.more')}
          </Button>
        ) : null}
      </div>
    )
  }

  return (
    <Modal
      open
      width={640}
      title={t('school.students.addTitle', { name: localizedLabel(section.name, language) })}
      okText={t('school.students.submit', { n: picked.size })}
      okButtonProps={{ disabled: picked.size === 0 }}
      cancelText={t('common.cancel')}
      onOk={() => void save()}
      onCancel={onClose}
      confirmLoading={saving}
    >
      <Typography.Paragraph type="secondary">{t('school.students.addHint')}</Typography.Paragraph>
      {error ? <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} /> : null}
      <Flex wrap gap={12} align="center" style={{ marginBottom: 12 }}>
        <Input.Search
          allowClear
          value={text}
          maxLength={100}
          placeholder={t('school.students.search')}
          aria-label={t('school.students.search')}
          onChange={(event) => setText(event.target.value)}
          onSearch={(value) => setQ(value.trim())}
          style={{ flex: '1 1 220px' }}
        />
        <Checkbox checked={unplacedOnly} onChange={(event) => setUnplacedOnly(event.target.checked)}>
          {t('school.students.unplacedOnly')}
        </Checkbox>
      </Flex>
      {list}
    </Modal>
  )
}

/** The active sections of the active grades, read one grade at a time. */
async function readTargets(currentId: string, signal: AbortSignal): Promise<{ grade: SchoolGradeDetail; sections: SchoolSection[] }[]> {
  const { items } = await listGrades(signal)
  const details = await Promise.all(items.filter((grade) => grade.isActive && grade.counts.sections > 0).map((grade) => getGrade(grade.id, signal)))
  return details.map((grade) => ({ grade, sections: grade.sections.filter((section) => section.isActive && section.id !== currentId) })).filter((group) => group.sections.length > 0)
}

interface TransferModalProps {
  section: SchoolSectionDetail
  studentIds: string[]
  onClose: () => void
  /** The section the students left, as the server holds it now. */
  onSaved: (from: SchoolSectionDetail) => void
}

export function TransferModal({ section, studentIds, onClose, onSaved }: TransferModalProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message } = App.useApp()
  const [form] = Form.useForm<{ toSectionId: string }>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const targets = useLoad(`school:transfer:${section.id}`, true, (signal) => readTargets(section.id, signal))
  const names = section.students.filter((member) => studentIds.includes(member.student.id)).map((member) => displayNameOf(member.student))

  const submit = async ({ toSectionId }: { toSectionId: string }) => {
    setError(null)
    setSaving(true)
    try {
      const { from, to } = await transferStudents(section.id, studentIds, toSectionId)
      message.success(t('school.students.transferred', { name: localizedLabel(to.name, language) }))
      onSaved(from)
    } catch (caught) {
      setError(t(schoolFailureKey(caught)))
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      title={t('school.students.transferTitle', { name: localizedLabel(section.name, language) })}
      okText={t('school.students.transferSubmit')}
      okButtonProps={{ disabled: !targets.data || targets.data.length === 0 }}
      cancelText={t('common.cancel')}
      onOk={() => form.submit()}
      onCancel={onClose}
      confirmLoading={saving}
    >
      <Typography.Paragraph type="secondary">{t('school.students.transferHint')}</Typography.Paragraph>
      <Flex wrap gap={4} style={{ marginBottom: 16 }}>
        {names.map((name) => (
          <Tag key={name}>
            <bdi>{name}</bdi>
          </Tag>
        ))}
      </Flex>
      {error ? <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} /> : null}
      {targets.error ? (
        <Alert type="error" showIcon title={t(schoolFailureKey(targets.error))} action={<Button size="small" onClick={targets.retry}>{t('school.retry')}</Button>} />
      ) : targets.loading ? (
        <Spin />
      ) : targets.data?.length === 0 ? (
        <Alert type="info" showIcon title={t('school.students.transferNone')} />
      ) : (
        <Form form={form} layout="vertical" requiredMark={false} onFinish={(values) => void submit(values)} disabled={saving}>
          <Form.Item name="toSectionId" label={t('school.students.transferTo')} rules={[{ required: true, message: t('school.students.transferRequired') }]}>
            <Select
              options={(targets.data ?? []).map(({ grade, sections }) => ({
                label: localizedLabel(grade.name, language),
                options: sections.map((target) => ({ value: target.id, label: `${localizedLabel(grade.name, language)} — ${localizedLabel(target.name, language)}` })),
              }))}
            />
          </Form.Item>
        </Form>
      )}
    </Modal>
  )
}
