// Detail drawer of one class (J-F01): reads GET /api/classes/:id (API-051) and
// shows up to four tabs — details, teachers (ClassTeachersTab, API-056), since
// J-F04 students (ClassEnrollmentsTab, API-057..API-059) for whoever may read
// the roster: `enrollments.read` plus `enrollments.manage` or an assignment to
// the class (D-R16 — the server answers 404 otherwise), and since J-F07 the
// weekly schedule (ClassScheduleTab on API-088/API-089). For holders of
// `classes.manage`: an edit form (smallest PATCH — API-053) and an actions menu
// built from the mirrored state machine (classes.status.ts → API-054 with an
// optional reason, and API-055 for a planned class), each action confirmed in
// a modal. A teacher (`classes.read` alone) sees their class read-only.
// Since J-F15: an action the server refuses because it became stale
// (isStaleClassAction — PR #26 review, note 3) closes its dialog, re-reads the
// class and shows the message; and while the drawer holds unsaved work, Escape
// and a mask click no longer close it and the close button asks first (KI-052).
// Each editor reports through its `onUnsavedChange`: the edit form, the
// teachers editor and the weekly schedule editor while their values differ
// from the class as the server holds it — since J-F21 an editor opened without
// a change, or changed back, holds nothing (PR #66 review, note 1) — and the
// students tab while its enroll form holds input, a student picked but not
// enrolled yet (PR #74 review). Since J-F21 every re-read of the class — a
// stale action, a stale roster, the retry button — hands it to `onUpdated`
// too, so the list row follows (PR #66 review, note 4). Since J-F27 the same
// unsaved work also holds a browser back/forward, which asks the same question
// (NavigationBlocker), and a reload or a tab close gets the browser's own
// prompt (useUnsavedChangesGuard — KI-055). Since J-F51 a certificates tab
// (ClassCertificatesTab — API-136 preview, API-132 issue) for holders of
// `certificates.read_all` or `certificates.issue` (D-R57); it holds no editor.
// Since CH-0297 the students tab knows when the drawer's read of the class
// failed (`classReadFailed`): the retry of its roster error then re-reads the
// class too, so the drawer's error does not outlive the recovery; since KI-120
// the drawer's own retry («تحديث» in its error) re-reads an opened students
// tab's roster as well (rosterRefresh) — a tab never opened asks nothing.
// MOD-20 (D-R137): a «تقدّم التعلّم» tab after the students tab, for the same
// readers as the roster (`canReadRoster()`) — each student's progress in the
// course's lessons (ClassLearningProgressTab on API-235); it holds no editor.
// CH-0374: `variant="page"` renders the same class as a full page (/classes/:classId — ClassPage) instead of a
// drawer, with three more tabs: the class's lessons, homework and exams (ClassLessonsTab, ClassAssignmentsTab,
// ClassExamsTab — each for its read key), so a teacher manages a class from one place. On the page, «رجوع»
// navigates and the NavigationBlocker asks about unsaved work, as a browser back does.
// J-F74 (CH-0381, Jallal's request): on the page the lessons tab comes first and the page opens on it — the details
// follow it; a reader without `lessons.read` has no lessons tab, so the page opens on the details as before.
// J-F75 (CH-0382): an exam added from a lesson card (ClassLessonsTab) remounts the exams tab, so its list includes it.
import { ArrowLeftOutlined, ArrowRightOutlined, CheckCircleOutlined, DeleteOutlined, DownOutlined, EditOutlined, PlayCircleOutlined, StopOutlined, UndoOutlined, UnlockOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Descriptions, Drawer, Dropdown, Flex, Form, Input, Modal, Skeleton, Space, Tabs, Tag, Typography } from 'antd'
import type { MenuProps } from 'antd'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { changeClassStatus, deleteClass, getClass, updateClass } from '../api/classes'
import type { AcademyClass } from '../api/classes'
import { useAuth } from '../auth/auth-context'
import { ClassCertificatesTab } from '../certificates/ClassCertificatesTab'
import { canReadCertificates } from '../certificates/certificates.policy'
import { NavigationBlocker } from '../common/NavigationBlocker'
import { useUnsavedChangesGuard } from '../common/useUnsavedChangesGuard'
import { StatusTag } from '../components/StatusTag'
import { ClassEnrollmentsTab } from '../enrollments/ClassEnrollmentsTab'
import { canReadRoster } from '../enrollments/enrollments.status'
import { ClassGradebookTab } from '../grades/ClassGradebookTab'
import { useLocalized } from '../i18n/useLocalized'
import { ClassLearningProgressTab } from '../learningProgress/ClassLearningProgressTab'
import { ClassExerciseResultsTab } from '../lessonBlocks/ClassExerciseResultsTab'
import { ClassScheduleTab } from '../schedule/ClassScheduleTab'
import { formatDateTime, formatDay, localizedLabel } from '../users/users.format'
import { ClassAssignmentsTab } from './ClassAssignmentsTab'
import { ClassExamsTab } from './ClassExamsTab'
import { ClassFormFields } from './ClassFormFields'
import { ClassLessonsTab } from './ClassLessonsTab'
import { ClassTeachersTab } from './ClassTeachersTab'
import { SeatsBar } from './SeatsBar'
import { describeClassesFailure, failureMessage, isStaleClassAction } from './classes.errors'
import { CLASS_STATUS_REASON_MAX_LENGTH, classFormHasChanges, classFormValuesOf, planClassPatch } from './classes.form'
import type { ClassFormValues } from './classes.form'
import { availableClassActions, isDangerousClassAction, movesEnrollments } from './classes.status'
import type { ClassMenuAction } from './classes.status'

const ICONS: Readonly<Record<ClassMenuAction, ReactNode>> = {
  open: <UnlockOutlined />,
  start: <PlayCircleOutlined />,
  complete: <CheckCircleOutlined />,
  cancel: <StopOutlined />,
  restore: <UndoOutlined />,
  delete: <DeleteOutlined />,
}

const DASH = '—'

type DrawerTab = 'details' | 'teachers' | 'students' | 'learning' | 'schedule' | 'lessons' | 'assignments' | 'exams' | 'gradebook' | 'certificates'

/** The tabs whose editors report unsaved work (KI-052); the details edit form reports to the drawer itself, the learning progress, the gradebook and the certificates tab hold none. */
type EditorTab = Exclude<DrawerTab, 'details' | 'learning' | 'lessons' | 'assignments' | 'exams' | 'gradebook' | 'certificates'>

const NOTHING_UNSAVED: Readonly<Record<EditorTab, boolean>> = { teachers: false, students: false, schedule: false }

// The classes list keeps importing the bar from here (it lives in SeatsBar.tsx since J-F04).
export { SeatsBar }

interface ClassDrawerProps {
  classId: string | null
  onClose: () => void
  /** The class the server returned after an edit, a status change or a teacher replacement. */
  onUpdated: (cls: AcademyClass) => void
  /** A planned class was deleted. */
  onDeleted: (classId: string) => void
  /** CH-0374: `page` = the class's own page (no drawer; `onClose` leaves it), with the lessons/homework/exams tabs. */
  variant?: 'drawer' | 'page'
}

export function ClassDrawer({ classId, onClose, onUpdated, onDeleted, variant = 'drawer' }: ClassDrawerProps) {
  const page = variant === 'page'
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { user, hasPermission } = useAuth()
  const canManage = hasPermission('classes.manage')
  // J-F74: the page's first tab, and the one it opens on.
  const lessonsFirst = page && hasPermission('lessons.read')
  const firstTab: DrawerTab = lessonsFirst ? 'lessons' : 'details'
  const [cls, setCls] = useState<AcademyClass | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)
  // Moved by the drawer's own retry only: an opened students tab reads its roster again (KI-120).
  const [rosterRefresh, setRosterRefresh] = useState(0)
  const [tab, setTab] = useState<DrawerTab>(firstTab)
  const [editing, setEditing] = useState(false)
  const [pending, setPending] = useState<ClassMenuAction | null>(null)
  const [unsavedTabs, setUnsavedTabs] = useState<Readonly<Record<EditorTab, boolean>>>(NOTHING_UNSAVED)
  const [detailsUnsaved, setDetailsUnsaved] = useState(false)
  // J-F75: moved when a lesson card adds (or its exam drawer changes) an exam — the exams tab mounts anew and reads its list.
  const [examsVersion, setExamsVersion] = useState(0)

  // One stable reporter per tab (the tabs report from an effect that depends on it).
  const reportUnsaved = useMemo(() => {
    const reporter = (editor: EditorTab) => (unsaved: boolean) => setUnsavedTabs((current) => (current[editor] === unsaved ? current : { ...current, [editor]: unsaved }))
    return { teachers: reporter('teachers'), students: reporter('students'), schedule: reporter('schedule') }
  }, [])
  // KI-052: while an editor holds unsaved work, Escape and a mask click must not drop it with the drawer.
  const unsaved = (editing && detailsUnsaved) || unsavedTabs.teachers || unsavedTabs.students || unsavedTabs.schedule

  // The load below hands every re-read to the list; a ref, so a new `onUpdated` never restarts the load.
  const onUpdatedRef = useRef(onUpdated)
  useEffect(() => {
    onUpdatedRef.current = onUpdated
  }, [onUpdated])

  useEffect(() => {
    if (!classId) return
    const controller = new AbortController()
    getClass(classId, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return
        setCls(loaded)
        setLoadError(null)
        // A re-read (stale action, stale roster, retry) refreshes the list row too (PR #66 review, note 4).
        if (reloadTick > 0) onUpdatedRef.current(loaded)
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setLoadError(failureMessage(t, describeClassesFailure(error)))
      })
    return () => controller.abort()
  }, [classId, reloadTick, t])

  const reload = useCallback(() => setReloadTick((tick) => tick + 1), [])
  // The retry of the drawer's error: the class, and the roster of an opened students tab with it (KI-120).
  const retry = () => {
    reload()
    setRosterRefresh((count) => count + 1)
  }

  const forget = () => {
    setEditing(false)
    setPending(null)
    setUnsavedTabs(NOTHING_UNSAVED)
    setDetailsUnsaved(false)
  }
  const close = () => {
    setCls(null)
    setLoadError(null)
    setTab(firstTab)
    forget()
    onClose()
  }

  // The close button (Escape and the mask too when nothing is unsaved) asks first while an editor
  // holds unsaved work, and so does a browser back/forward (NavigationBlocker below) — one question
  // (common.unsaved.*); a reload or a tab close gets the browser's own prompt (KI-055).
  // On the page a discarded navigation only forgets the unsaved work: the navigation itself leaves the page.
  const { requestClose, holdNavigation } = useUnsavedChangesGuard(unsaved, page ? forget : close)

  const applyUpdate = (updated: AcademyClass) => {
    setCls(updated)
    onUpdated(updated)
  }

  const actions = cls && !editing ? availableClassActions(cls.status, cls.enrolledCount, canManage) : []
  const menu: MenuProps['items'] = actions.map((action) => ({
    key: action,
    label: t(`classes.actions.${action}`),
    icon: ICONS[action],
    danger: isDangerousClassAction(action),
  }))

  const name = cls ? localizedLabel(cls.name, language) : t('classes.drawer.title')
  const optional = (value: string | null | undefined) => (value === null || value === undefined || value === '' ? DASH : value)

  const details = cls ? (
    editing ? (
      <ClassEditForm
        // Remount per server version so the form starts from what the server holds (KI-049).
        key={`${cls.id}:${cls.updatedAt}`}
        cls={cls}
        onSaved={(updated) => {
          applyUpdate(updated)
          setEditing(false)
        }}
        onCancel={() => setEditing(false)}
        onUnsavedChange={setDetailsUnsaved}
      />
    ) : (
      <Descriptions column={1} bordered size="small">
        <Descriptions.Item label={t('classes.fields.code')}>
          <Typography.Text><bdi dir="ltr">{cls.code}</bdi></Typography.Text>
        </Descriptions.Item>
        <Descriptions.Item label={t('common.status')}>
          <StatusTag value={cls.status} />
        </Descriptions.Item>
        <Descriptions.Item label={t('classes.fields.nameAr')}>{cls.name.ar}</Descriptions.Item>
        <Descriptions.Item label={t('classes.fields.nameEn')}>{optional(cls.name.en)}</Descriptions.Item>
        <Descriptions.Item label={t('classes.fields.course')}>
          <Space wrap>
            <span>
              {localizedLabel(cls.course.name, language)} (<span dir="ltr">{cls.course.code}</span>)
            </span>
            {cls.course.status !== 'published' ? <StatusTag value={cls.course.status} /> : null}
          </Space>
        </Descriptions.Item>
        <Descriptions.Item label={t('classes.fields.seats')}>
          <SeatsBar cls={cls} />
        </Descriptions.Item>
        <Descriptions.Item label={t('classes.fields.startsOn')}>{formatDay(cls.startsOn, language)}</Descriptions.Item>
        <Descriptions.Item label={t('classes.fields.endsOn')}>{formatDay(cls.endsOn, language)}</Descriptions.Item>
        <Descriptions.Item label={t('classes.fields.selfEnrollment')}>
          <Tag color={cls.selfEnrollment ? 'green' : 'default'}>{t(cls.selfEnrollment ? 'classes.selfEnrollment.on' : 'classes.selfEnrollment.off')}</Tag>
        </Descriptions.Item>
        <Descriptions.Item label={t('classes.fields.notes')}>
          <Typography.Paragraph style={{ marginBottom: 0, whiteSpace: 'pre-wrap' }}>{optional(cls.notes)}</Typography.Paragraph>
        </Descriptions.Item>
        <Descriptions.Item label={t('classes.fields.createdAt')}>{formatDateTime(cls.createdAt, language)}</Descriptions.Item>
        <Descriptions.Item label={t('classes.fields.updatedAt')}>{formatDateTime(cls.updatedAt, language)}</Descriptions.Item>
      </Descriptions>
    )
  ) : null

  const headerActions =
    canManage && cls && !editing ? (
      <Space>
        {tab === 'details' ? (
          <Button icon={<EditOutlined />} onClick={() => setEditing(true)}>
            {t('common.edit')}
          </Button>
        ) : null}
        {menu.length > 0 ? (
          <Dropdown trigger={['click']} destroyOnHidden menu={{ items: menu, onClick: ({ key }) => setPending(key as ClassMenuAction) }}>
            <Button icon={<DownOutlined />} iconPlacement="end">
              {t('classes.actions.menu')}
            </Button>
          </Dropdown>
        ) : null}
      </Space>
    ) : null

  const content = (
    <>
      <NavigationBlocker when={unsaved} onBlocked={holdNavigation} />
      {loadError ? (
        <Alert
          type="error"
          showIcon
          message={loadError}
          action={
            <Button size="small" onClick={retry}>
              {t('classes.refresh')}
            </Button>
          }
          style={{ marginBottom: 16 }}
        />
      ) : null}

      {!cls && !loadError ? <Skeleton active paragraph={{ rows: 8 }} data-testid="class-loading" /> : null}

      {cls ? (
        <Tabs
          activeKey={tab}
          onChange={(key) => setTab(key as DrawerTab)}
          items={[
            // CH-0374: the class's own lessons — on the page only, for `lessons.read`; first since J-F74.
            ...(lessonsFirst
              ? [
                  {
                    key: 'lessons',
                    label: t('classPage.tabs.lessons'),
                    // J-F75: an exam added from a lesson card renews the exams tab's list.
                    children: <ClassLessonsTab cls={cls} onExamsChanged={() => setExamsVersion((version) => version + 1)} />,
                    disabled: editing,
                  },
                ]
              : []),
            { key: 'details', label: t('classes.drawer.tabs.details'), children: details },
            {
              key: 'teachers',
              label: t('classes.drawer.tabs.teachers', { count: cls.teachers.length }),
              children: <ClassTeachersTab cls={cls} onUpdated={applyUpdate} onUnsavedChange={reportUnsaved.teachers} />,
              disabled: editing,
            },
            ...(canReadRoster(hasPermission, cls, user?.id)
              ? [
                  {
                    key: 'students',
                    label: t('classes.drawer.tabs.students', { count: cls.enrolledCount }),
                    children: (
                      <ClassEnrollmentsTab
                        cls={cls}
                        onClassChanged={applyUpdate}
                        onStale={reload}
                        classReadFailed={loadError !== null}
                        rosterRefresh={rosterRefresh}
                        onUnsavedChange={reportUnsaved.students}
                      />
                    ),
                    disabled: editing,
                  },
                  // MOD-20 (D-R137): the roster's readers; the server answers 404 to anyone else.
                  { key: 'learning', label: t('learningProgress.tab'), children: <ClassLearningProgressTab cls={cls} />, disabled: editing },
                  // TSK-089 (local): the results of the lessons' exercises — the same readers (API-381).
                  { key: 'exerciseResults', label: t('exercises.results.tab'), children: <ClassExerciseResultsTab cls={cls} />, disabled: editing },
                ]
              : []),
            {
              key: 'schedule',
              label: t('classSchedule.tab'),
              children: <ClassScheduleTab cls={cls} onUnsavedChange={reportUnsaved.schedule} />,
              disabled: editing,
            },
            // CH-0374: the class's own homework and exams — on the page only, each for its read key (the lessons lead the tabs).
            ...(page && hasPermission('assignments.read')
              ? [{ key: 'assignments', label: t('classPage.tabs.assignments'), children: <ClassAssignmentsTab cls={cls} />, disabled: editing }]
              : []),
            ...(page && hasPermission('exams.read')
              ? [{ key: 'exams', label: t('classPage.tabs.exams'), children: <ClassExamsTab key={examsVersion} cls={cls} />, disabled: editing }]
              : []),
            // J-F49: the gradebook the server computes (API-126) for `grades.read_all` — the server adds the class's
            // visibility (404 reads as «not available»); finalize/withdraw for `grades.manage` (API-127/API-128).
            ...(hasPermission('grades.read_all')
              ? [{ key: 'gradebook', label: t('gradebook.tab'), children: <ClassGradebookTab cls={cls} />, disabled: editing }]
              : []),
            ...(canReadCertificates(hasPermission)
              ? [{ key: 'certificates', label: t('certificates.classTab.tab'), children: <ClassCertificatesTab cls={cls} />, disabled: editing }]
              : []),
          ]}
        />
      ) : null}

      {cls && pending ? (
        <ClassActionModal
          // Mounted per action, so the reason never carries over to the next one.
          cls={cls}
          action={pending}
          onDone={(updated) => {
            setPending(null)
            if (updated) applyUpdate(updated)
            else {
              onDeleted(cls.id)
              close()
            }
          }}
          onStale={() => {
            setPending(null)
            reload()
          }}
          onCancel={() => setPending(null)}
        />
      ) : null}
    </>
  )

  if (page) {
    return (
      <Flex vertical gap={16}>
        <Flex justify="space-between" align="center" wrap gap={12}>
          <Flex align="center" gap={12} wrap>
            <Button icon={language === 'ar' ? <ArrowRightOutlined /> : <ArrowLeftOutlined />} onClick={onClose}>
              {t('classPage.back')}
            </Button>
            <Typography.Title level={3} style={{ margin: 0 }}>
              <bdi>{name}</bdi>
            </Typography.Title>
            {cls ? <StatusTag value={cls.status} /> : null}
          </Flex>
          {headerActions}
        </Flex>
        <Card>{content}</Card>
      </Flex>
    )
  }

  return (
    <Drawer
      open={classId !== null}
      onClose={requestClose}
      // KI-052: unsaved work turns off the Escape key and the mask click; an open
      // Select or Dropdown still closes on Escape (it sits on top of the drawer).
      keyboard={!unsaved}
      mask={{ closable: !unsaved }}
      title={name}
      size="large"
      destroyOnHidden
      extra={headerActions}
    >
      {content}
    </Drawer>
  )
}

interface ClassActionModalProps {
  cls: AcademyClass
  action: ClassMenuAction
  /** The class after a status change, or null after a deletion. */
  onDone: (cls: AcademyClass | null) => void
  /** The action became stale (isStaleClassAction — the message is already shown): close the dialog and re-read the class. */
  onStale: () => void
  onCancel: () => void
}

function ClassActionModal({ cls, action, onDone, onStale, onCancel }: ClassActionModalProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message } = App.useApp()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const name = localizedLabel(cls.name, language)

  const confirm = async () => {
    setBusy(true)
    setError(null)
    try {
      if (action === 'delete') {
        await deleteClass(cls.id)
        message.success(t('classes.done.delete'))
        onDone(null)
        return
      }
      const trimmed = reason.trim()
      const updated = await changeClassStatus(cls.id, trimmed ? { action, reason: trimmed } : { action })
      message.success(t(`classes.done.${action}`))
      onDone(updated)
    } catch (caught) {
      const failure = describeClassesFailure(caught)
      const text = failureMessage(t, failure)
      if (isStaleClassAction(failure)) {
        // The same action cannot succeed again: leave the dialog (PR #26 review, note 3).
        message.error(text)
        onStale()
        return
      }
      // Retryable (network, 5xx, 429, 400) or refused (403): the dialog stays open with the message.
      setError(text)
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      title={t('classes.confirm.title', { action: t(`classes.actions.${action}`), name })}
      okText={t(`classes.actions.${action}`)}
      okButtonProps={{ danger: isDangerousClassAction(action) }}
      cancelText={t('common.cancel')}
      confirmLoading={busy}
      onOk={() => void confirm()}
      onCancel={() => {
        if (!busy) onCancel()
      }}
    >
      <Typography.Paragraph>{t(`classes.confirm.${action}`)}</Typography.Paragraph>
      {movesEnrollments(action) && cls.enrolledCount > 0 ? (
        <Alert type="warning" showIcon message={t(`classes.confirm.enrollments.${action}`, { count: cls.enrolledCount })} style={{ marginBottom: 12 }} />
      ) : null}
      {action !== 'delete' ? (
        <Form layout="vertical">
          <Form.Item label={t('classes.confirm.reason')} extra={t('classes.confirm.reasonHint')} htmlFor="class-status-reason">
            <Input.TextArea
              id="class-status-reason"
              rows={2}
              maxLength={CLASS_STATUS_REASON_MAX_LENGTH}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              disabled={busy}
            />
          </Form.Item>
        </Form>
      ) : null}
      {error ? <Alert type="error" showIcon message={error} /> : null}
    </Modal>
  )
}

interface ClassEditFormProps {
  cls: AcademyClass
  onSaved: (cls: AcademyClass) => void
  onCancel: () => void
  /** Whether a field holds a change (KI-052): reported on every edit, false once the form is left. */
  onUnsavedChange: (unsaved: boolean) => void
}

/**
 * The edit form of one edit session. It owns its form so every session starts
 * from the class as the server holds it (a form instance kept across sessions
 * merges the values of a cancelled session — KI-049).
 */
function ClassEditForm({ cls, onSaved, onCancel, onUnsavedChange }: ClassEditFormProps) {
  const { t } = useTranslation()
  const { message } = App.useApp()
  // Untyped so setFields accepts the string[] name paths of the error mapper.
  const [form] = Form.useForm()
  const [saving, setSaving] = useState(false)

  useEffect(() => () => onUnsavedChange(false), [onUnsavedChange])

  const save = async (values: ClassFormValues) => {
    const body = planClassPatch(cls, values)
    if (!body) {
      message.info(t('classes.drawer.nothingChanged'))
      onCancel()
      return
    }
    setSaving(true)
    try {
      const updated = await updateClass(cls.id, body)
      message.success(t('classes.drawer.saved'))
      onSaved(updated)
    } catch (caught) {
      const failure = describeClassesFailure(caught)
      const text = failureMessage(t, failure)
      if (failure.field) form.setFields([{ name: failure.field, errors: [text] }])
      else message.error(text)
      setSaving(false)
    }
  }

  return (
    <Form
      form={form}
      layout="vertical"
      requiredMark={false}
      initialValues={classFormValuesOf(cls)}
      onValuesChange={(_changed, values) => onUnsavedChange(classFormHasChanges(cls, values as ClassFormValues))}
      onFinish={(values) => void save(values as ClassFormValues)}
      disabled={saving}
    >
      <ClassFormFields form={form} mode="edit" enrolledCount={cls.enrolledCount} />
      <Flex gap={8} justify="flex-end">
        <Button onClick={onCancel} disabled={saving}>
          {t('common.cancel')}
        </Button>
        <Button type="primary" htmlType="submit" loading={saving}>
          {t('common.save')}
        </Button>
      </Flex>
    </Form>
  )
}
