// «نتائج التمارين» of the class drawer (TSK-089 — local, roadmap §4u), on API-381: the interactive exercises of the
// course's published lessons — per exercise how many students answered it, how many were right and the success rate,
// and per student (each active or completed enrollment) what they answered, their points and the required exercises
// not done yet. Read-only; every number is the server's. Shown to the roster's readers (`canReadRoster()`); the server
// stays the boundary (404 otherwise).
import { ReloadOutlined } from '@ant-design/icons'
import { Alert, Button, Empty, Flex, Segmented, Skeleton, Table, Tag, Typography } from 'antd'
import type { TableProps } from 'antd'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AcademyClass } from '../api/classes'
import { getClassExerciseResults } from '../api/lessonBlocks'
import type { ClassExercise, ClassExerciseResults, ClassExerciseStudent } from '../api/lessonBlocks'
import { useLocalized } from '../i18n/useLocalized'
import { displayNameOf, localizedLabel } from '../users/users.format'

type View = 'exercises' | 'students'

export function ClassExerciseResultsTab({ cls }: { cls: Pick<AcademyClass, 'id'> }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const [data, setData] = useState<ClassExerciseResults | null>(null)
  const [failed, setFailed] = useState(false)
  const [tick, setTick] = useState(0)
  const [view, setView] = useState<View>('exercises')

  useEffect(() => {
    const controller = new AbortController()
    getClassExerciseResults(cls.id, controller.signal).then(
      (loaded) => {
        if (controller.signal.aborted) return
        setData(loaded)
        setFailed(false)
      },
      () => {
        if (!controller.signal.aborted) setFailed(true)
      },
    )
    return () => controller.abort()
  }, [cls.id, tick])

  if (failed && !data) {
    return (
      <Alert
        type="error"
        showIcon
        title={t('exercises.results.loadError')}
        action={
          <Button size="small" onClick={() => setTick((value) => value + 1)}>
            {t('exercises.results.retry')}
          </Button>
        }
      />
    )
  }
  if (!data) return <Skeleton active paragraph={{ rows: 4 }} />
  if (data.exercises.length === 0) return <Empty description={t('exercises.results.empty')} />

  const exerciseColumns: TableProps<ClassExercise>['columns'] = [
    { title: t('exercises.results.columns.lesson'), key: 'lesson', render: (_, row) => localizedLabel(row.lesson.title, language) },
    {
      title: t('exercises.results.columns.exercise'),
      key: 'exercise',
      render: (_, row) => (
        <div dir="auto" style={{ maxWidth: 320, overflowWrap: 'anywhere' }}>
          {row.title ? <strong>{localizedLabel(row.title, language)} — </strong> : null}
          {localizedLabel(row.prompt, language)}
        </div>
      ),
    },
    { title: t('exercises.results.columns.type'), key: 'type', render: (_, row) => <Tag>{t(`examOnline.types.${row.questionType}`)}</Tag> },
    { title: t('exercises.results.columns.required'), key: 'required', render: (_, row) => t(row.isRequired ? 'exercises.results.yes' : 'exercises.results.no') },
    { title: t('exercises.results.columns.attempted'), key: 'attempted', render: (_, row) => <bdi dir="ltr">{row.attempted}</bdi> },
    { title: t('exercises.results.columns.correct'), key: 'correct', render: (_, row) => <bdi dir="ltr">{row.correct}</bdi> },
    {
      title: t('exercises.results.columns.passRate'),
      key: 'passRate',
      render: (_, row) => (row.passRate === null ? t('exercises.results.none') : <bdi dir="ltr">{`${row.passRate}%`}</bdi>),
    },
    { title: t('exercises.results.columns.attempts'), key: 'attempts', render: (_, row) => <bdi dir="ltr">{row.attempts}</bdi> },
  ]

  const studentColumns: TableProps<ClassExerciseStudent>['columns'] = [
    { title: t('exercises.results.columns.student'), key: 'student', render: (_, row) => <Typography.Text strong>{displayNameOf(row.student)}</Typography.Text> },
    { title: t('exercises.results.columns.answered'), key: 'answered', render: (_, row) => <bdi dir="ltr">{`${row.answered} / ${data.exercises.length}`}</bdi> },
    { title: t('exercises.results.columns.correct'), key: 'correct', render: (_, row) => <bdi dir="ltr">{row.correct}</bdi> },
    { title: t('exercises.results.columns.points'), key: 'points', render: (_, row) => <bdi dir="ltr">{`${row.points} / ${row.maxPoints}`}</bdi> },
    {
      title: t('exercises.results.columns.pendingRequired'),
      key: 'pending',
      render: (_, row) => (row.pendingRequired > 0 ? <Tag color="orange">{row.pendingRequired}</Tag> : <Tag color="green">0</Tag>),
    },
  ]

  return (
    <Flex vertical gap={12}>
      <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
        {t('exercises.results.intro')}
      </Typography.Paragraph>
      <Flex justify="space-between" align="center" wrap gap={8}>
        <Segmented<View>
          value={view}
          onChange={setView}
          options={[
            { value: 'exercises', label: t('exercises.results.byExercise') },
            { value: 'students', label: t('exercises.results.byStudent') },
          ]}
        />
        <Button icon={<ReloadOutlined />} onClick={() => setTick((value) => value + 1)} aria-label={t('exercises.results.retry')} />
      </Flex>
      {view === 'exercises' ? (
        <Table<ClassExercise> rowKey="blockId" size="small" columns={exerciseColumns} dataSource={data.exercises} pagination={false} scroll={{ x: true }} />
      ) : (
        <Table<ClassExerciseStudent> rowKey="enrollmentId" size="small" columns={studentColumns} dataSource={data.students} pagination={false} scroll={{ x: true }} />
      )}
    </Flex>
  )
}
