// TEST-393 (local, provisional — TSK-089, roadmap §4u): a lesson's elements and interactive exercises against the
// local database (skipped without one): the new question types in the banks (fill-in-the-blank, ordering, matching,
// images), the author's list of a lesson's elements (API-377/378/379) with its rules and its one audit event, the
// learner's lesson and answers (API-231, API-380) graded on the server with no key before the exercise's rule shows
// it, a required exercise holding back the completion (API-234) and the playback (API-233), what learners' answers lock
// for the author, a class's results (API-381), and an online exam taking the same new types (one shared engine).
// Fixtures carry a unique prefix and are deleted at the end — attempts, progress and elements first (Restrict).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { itemKey } from '../src/questions/question-engine.js';
import type { Harness } from './online-exams.helpers.js';
import { available, bootHarness, leakedKeys } from './online-exams.helpers.js';

const ME = '/api/me/learning';

interface PresentedBody {
  type: string;
  options: { id: string }[];
  items: { key: string; text: { ar: string } }[];
  matches: { key: string; text: { ar: string } }[];
}
interface LearnerBlockBody {
  id: string;
  kind: string;
  content: Record<string, unknown> | null;
  exercise: {
    points: number;
    isRequired: boolean;
    attemptsAllowed: number | null;
    attemptsUsed: number;
    done: boolean;
    question: PresentedBody;
    lastAttempt: { attemptNo: number; isCorrect: boolean } | null;
    key: Record<string, unknown> | null;
  } | null;
}

describe.skipIf(!available)('TSK-089 lesson exercises (e2e, TEST-393)', () => {
  let h: Harness;
  const items: Record<string, string> = {};
  const questions: Record<string, { id: string; options: { id: string; text: { ar: string }; isCorrect: boolean }[] }> = {};
  const blocks: Record<string, string> = {};
  let bankId: string;

  const lessonOf = (student: string, item: string) => h.api().get(`${ME}/items/${items[item]}`).set(h.as(student));
  const answer = (student: string, item: string, block: string, response: unknown) =>
    h.api().post(`${ME}/items/${items[item]}/blocks/${blocks[block]}/attempts`).set(h.as(student)).send({ response });
  const putBlocks = (user: string, item: string, list: unknown[]) =>
    h.api().put(`/api/courses/${h.courses['C']}/curriculum/items/${items[item]}/blocks`).set(h.as(user)).send({ blocks: list });
  const getBlocks = (user: string, item: string) => h.api().get(`/api/courses/${h.courses['C']}/curriculum/items/${items[item]}/blocks`).set(h.as(user));
  const blockOf = (body: { blocks: LearnerBlockBody[] }, name: string) => body.blocks.find((block) => block.id === blocks[name])!;
  const optionId = (question: string, text: string) => questions[question]!.options.find((option) => option.text.ar === text)!.id;

  async function lesson(name: string, sortOrder: number, data: Record<string, unknown>): Promise<void> {
    const row = await h.prisma.courseSyllabusItem.create({
      data: { courseId: h.courses['C']!, sortOrder, title: { ar: `درس ${name}` }, isPublished: true, isRequired: true, ...data } as never,
      select: { id: true },
    });
    items[name] = row.id;
  }

  async function makeQuestion(name: string, body: Record<string, unknown>): Promise<void> {
    questions[name] = (await h.question('author', bankId, body)) as never;
  }

  beforeAll(async () => {
    h = await bootHarness('TEST-393');
    const author = await h.createRole('exauthor', ['courses.read', 'courses.manage', 'questions.manage', 'classes.read', 'classes.manage', 'enrollments.read', 'enrollments.manage', 'exams.read', 'exams.manage']);
    const outsider = await h.createRole('exoutsider', ['courses.read', 'enrollments.read']);
    await h.createUser('author', [author]);
    await h.createUser('outsider', [outsider]);
    await h.createUser('teacher', [await h.systemRole('teacher')]);
    for (const name of ['s1', 's2']) await h.createUser(name, [await h.systemRole('student')]);
    await h.course('C');
    await h.klass('A', 'C', ['teacher']);
    await h.enroll('A', 's1');
    await h.enroll('A', 's2');

    await lesson('FATIHA', 0, { kind: 'text', content: { body: { ar: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ ۝ الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ' } } });
    await lesson('AUDIO', 1, { kind: 'audio', content: { url: 'https://cdn.example.org/ikhlas.mp3', durationSeconds: 100 } });

    bankId = (await h.bank('author', { name: { ar: 'بنك أسئلة قصار السور' }, courseId: h.courses['C'] })).id;
    await makeQuestion('choice', {
      type: 'single_choice',
      status: 'ready',
      prompt: { ar: 'كم عدد آيات سورة الفاتحة؟' },
      explanation: { ar: 'سورة الفاتحة سبع آيات.' },
      imageUrl: 'https://cdn.example.org/fatiha.png',
      options: [
        { text: { ar: 'خمس آيات' }, isCorrect: false },
        { text: { ar: 'سبع آيات' }, isCorrect: true, imageUrl: 'https://cdn.example.org/seven.png' },
        { text: { ar: 'ست آيات' }, isCorrect: false },
      ],
    });
    await makeQuestion('blank', { type: 'fill_blank', status: 'ready', prompt: { ar: 'أكمل: «قُلْ هُوَ اللَّهُ ...»' }, options: [{ text: { ar: 'أَحَدٌ' } }] });
    await makeQuestion('order', {
      type: 'ordering',
      status: 'ready',
      prompt: { ar: 'رتّب السور كما في المصحف' },
      options: [{ text: { ar: 'الإخلاص' } }, { text: { ar: 'الفلق' } }, { text: { ar: 'الناس' } }],
    });
    await makeQuestion('match', {
      type: 'matching',
      status: 'ready',
      prompt: { ar: 'صِل السورة بعدد آياتها' },
      options: [
        { text: { ar: 'الفاتحة' }, matchText: { ar: '7' } },
        { text: { ar: 'الإخلاص' }, matchText: { ar: '4' } },
        { text: { ar: 'الفلق' }, matchText: { ar: '5' } },
      ],
    });
    await makeQuestion('tf', { type: 'true_false', status: 'ready', prompt: { ar: 'سورة الناس آخر سور المصحف.' }, correctAnswer: true });
    await makeQuestion('draft', { type: 'fill_blank', status: 'draft', prompt: { ar: 'مسودة' }, options: [] });
  }, 180_000);

  afterAll(async () => {
    if (!h) return;
    try {
      await h.prisma.exerciseAttempt.deleteMany({ where: { studentUserId: { in: h.createdUserIds } } });
      await h.prisma.learningProgress.deleteMany({ where: { studentUserId: { in: h.createdUserIds } } });
      if (h.courses['C']) await h.prisma.lessonBlock.deleteMany({ where: { courseId: h.courses['C'] } });
      await h.prisma.examAttempt.deleteMany({ where: { studentUserId: { in: h.createdUserIds } } });
    } finally {
      await h.close();
    }
  });

  it('AC1 — the banks take fill-in-the-blank, ordering and matching questions and images, with their own rules', async () => {
    expect(questions['blank']).toMatchObject({ type: 'fill_blank', options: [{ isCorrect: true }] });
    expect(questions['match']).toMatchObject({ type: 'matching', options: [{ matchText: { ar: '7' } }, { matchText: { ar: '4' } }, { matchText: { ar: '5' } }] });
    expect(questions['choice']).toMatchObject({ imageUrl: 'https://cdn.example.org/fatiha.png', lessonCount: 0 });
    const incomplete = await h.api().post(`${h.BANKS}/${bankId}/questions`).set(h.as('author')).send({ type: 'matching', status: 'ready', prompt: { ar: 'ناقص' }, options: [{ text: { ar: 'أ' }, matchText: { ar: '1' } }, { text: { ar: 'ب' } }] });
    expect(incomplete.status).toBe(400);
    expect(incomplete.body).toMatchObject({ code: 'question_invalid', problems: ['match_text_required'] });
    const same = await h.api().post(`${h.BANKS}/${bankId}/questions`).set(h.as('author')).send({ type: 'fill_blank', status: 'ready', prompt: { ar: 'مكرر' }, options: [{ text: { ar: 'أَحَدٌ' } }, { text: { ar: 'احد' } }] });
    expect(same.body).toMatchObject({ code: 'question_invalid', problems: ['duplicate_options'] });
    const http = await h.api().post(`${h.BANKS}/${bankId}/questions`).set(h.as('author')).send({ type: 'true_false', status: 'draft', prompt: { ar: 'صورة' }, imageUrl: 'http://cdn.example.org/a.png' });
    expect(http.status).toBe(400);
  });

  it('AC2 — the author replaces a lesson’s elements in one write with one event; the same list records nothing', async () => {
    const markId = await h.mark();
    const res = await putBlocks('author', 'FATIHA', [
      { kind: 'text', title: { ar: 'تمهيد' }, content: { body: { ar: 'سورة الفاتحة أم الكتاب.' } } },
      { kind: 'image', content: { url: 'https://cdn.example.org/mushaf-fatiha.png', alt: { ar: 'صفحة الفاتحة' } } },
      { kind: 'exercise', questionId: questions['choice']!.id, isRequired: true, attemptsAllowed: 2, revealAnswer: 'after_done' },
      { kind: 'exercise', title: { ar: 'أسئلة المراجعة' }, questionId: questions['blank']!.id, revealAnswer: 'after_attempt', points: 2 },
      { kind: 'exercise', questionId: questions['order']!.id },
      { kind: 'exercise', questionId: questions['match']!.id, revealAnswer: 'never' },
    ]);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const list = res.body.blocks as { id: string; kind: string; exercise: { points: number; question: { id: string } | null; presented: PresentedBody } | null }[];
    expect(list.map((block) => block.kind)).toEqual(['text', 'image', 'exercise', 'exercise', 'exercise', 'exercise']);
    [, , blocks['choice'], blocks['blank'], blocks['order'], blocks['match']] = list.map((block) => block.id);
    expect(list[2]!.exercise).toMatchObject({ points: 1, question: { id: questions['choice']!.id } });
    expect(list[3]!.exercise!.points).toBe(2);
    expect(list[4]!.exercise!.presented.items).toHaveLength(3);
    const events = await h.eventsSince(markId);
    expect(events.map((event) => [event.action, (event.metadata as Record<string, unknown>)['exercises']])).toEqual([['courses.curriculum.blocks.changed', 4]]);
    expect(JSON.stringify(events[0]!.metadata)).not.toContain('سورة');

    const again = await putBlocks(
      'author',
      'FATIHA',
      (await getBlocks('author', 'FATIHA')).body.blocks.map((block: Record<string, unknown>) => {
        const exercise = block['exercise'] as Record<string, unknown> | null;
        return exercise
          ? { id: block['id'], kind: 'exercise', title: block['title'], questionId: exercise['questionId'], points: exercise['points'], isRequired: exercise['isRequired'], attemptsAllowed: exercise['attemptsAllowed'], revealAnswer: exercise['revealAnswer'] }
          : { id: block['id'], kind: block['kind'], title: block['title'], content: block['content'] };
      }),
    );
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    expect(await h.eventsSince(markId)).toHaveLength(1);

    // A lesson of the audio: a required exercise that its playback waits for.
    const audio = await putBlocks('author', 'AUDIO', [{ kind: 'exercise', questionId: questions['tf']!.id, isRequired: true }]);
    expect(audio.status, JSON.stringify(audio.body)).toBe(200);
    blocks['tf'] = audio.body.blocks[0].id;
  });

  it('AC3 — the author’s refusals: a draft question, a malformed element, a caller who is not an author', async () => {
    const draft = await putBlocks('author', 'FATIHA', [{ kind: 'exercise', questionId: questions['draft']!.id }]);
    expect(draft.status).toBe(422);
    expect(draft.body).toMatchObject({ code: 'question_not_available', questionIds: [questions['draft']!.id] });
    const malformed = await putBlocks('author', 'FATIHA', [{ kind: 'pdf' }, { kind: 'text', questionId: questions['tf']!.id, content: { body: { ar: 'x' } } }]);
    expect(malformed.status).toBe(400);
    expect(malformed.body).toMatchObject({ code: 'blocks_invalid', problems: [{ index: 0, problem: 'content_required' }, { index: 1, problem: 'exercise_fields_not_allowed' }] });
    expect((await putBlocks('outsider', 'FATIHA', [])).status).toBe(403);
    expect((await getBlocks('outsider', 'FATIHA')).status).toBe(404);
    // The class's teacher reads, without managing.
    const read = await getBlocks('teacher', 'FATIHA');
    expect(read.status).toBe(200);
    expect(read.body.canManage).toBe(false);
  });

  it('AC4 — the learner sees the elements with no key, and the required exercise holds the lesson back', async () => {
    const res = await lessonOf('s1', 'FATIHA');
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const body = res.body as { blocks: LearnerBlockBody[]; pendingExercises: string[] };
    expect(body.blocks).toHaveLength(6);
    expect(body.pendingExercises).toEqual([blocks['choice']]);
    expect(leakedKeys(body.blocks)).toEqual([]);
    expect(JSON.stringify(body.blocks)).not.toContain(optionId('order', 'الإخلاص'));
    expect(blockOf(body, 'match').exercise!.question.matches.map((match) => match.text.ar).sort()).toEqual(['4', '5', '7']);
    const refused = await h.api().post(`${ME}/items/${items['FATIHA']}/complete`).set(h.as('s1')).send({});
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: 'exercises_pending', blockIds: [blocks['choice']] });
  });

  it('AC5 — the server grades every type; the key shows by the exercise’s rule; a done exercise takes no new attempt', async () => {
    const malformed = await answer('s1', 'FATIHA', 'choice', { value: true });
    expect(malformed.status).toBe(400);
    expect(malformed.body).toMatchObject({ code: 'exercise_response_invalid', problem: 'unexpected_field' });

    const wrong = await answer('s1', 'FATIHA', 'choice', { optionId: optionId('choice', 'خمس آيات') });
    expect(wrong.status, JSON.stringify(wrong.body)).toBe(200);
    expect(wrong.body).toMatchObject({ attempt: { attemptNo: 1, isCorrect: false, pointsAwarded: 0, maxPoints: 1 }, block: { exercise: { attemptsUsed: 1, done: false, key: null } } });
    const right = await answer('s1', 'FATIHA', 'choice', { optionId: optionId('choice', 'سبع آيات') });
    expect(right.body).toMatchObject({ attempt: { attemptNo: 2, isCorrect: true, pointsAwarded: 1 }, pendingExercises: [], block: { exercise: { done: true, key: { correctOptionId: optionId('choice', 'سبع آيات'), explanation: { ar: 'سورة الفاتحة سبع آيات.' } } } } });
    expect((await answer('s1', 'FATIHA', 'choice', { optionId: optionId('choice', 'سبع آيات') })).body.code).toBe('exercise_done');

    // Fill-in-the-blank: the typed answer without its marks is right; the key shows after any attempt.
    const typed = await answer('s1', 'FATIHA', 'blank', { text: '  احد ' });
    expect(typed.body).toMatchObject({ attempt: { isCorrect: true, pointsAwarded: 2 }, block: { exercise: { key: { acceptedAnswers: [{ ar: 'أَحَدٌ' }] } } } });

    // Ordering and matching name the opaque keys; all or nothing.
    const order = ['الإخلاص', 'الفلق', 'الناس'].map((text) => itemKey(optionId('order', text), 'left'));
    expect((await answer('s1', 'FATIHA', 'order', { order: [order[1], order[0], order[2]] })).body.attempt.isCorrect).toBe(false);
    expect((await answer('s1', 'FATIHA', 'order', { order })).body.attempt.isCorrect).toBe(true);
    const pairs = Object.fromEntries(questions['match']!.options.map((option) => [itemKey(option.id, 'left'), itemKey(option.id, 'right')]));
    const matched = await answer('s1', 'FATIHA', 'match', { pairs });
    expect(matched.body).toMatchObject({ attempt: { isCorrect: true }, block: { exercise: { done: true, key: null } } }); // never shows its key

    // The required exercise done, the lesson completes.
    const done = await h.api().post(`${ME}/items/${items['FATIHA']}/complete`).set(h.as('s1')).send({});
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(done.body.completedNow).toBe(true);
  });

  it('AC6 — a limited exercise is done once its attempts are used up, and then shows its key', async () => {
    const wrong = optionId('choice', 'ست آيات');
    expect((await answer('s2', 'FATIHA', 'choice', { optionId: wrong })).body).toMatchObject({ block: { exercise: { done: false, key: null } }, pendingExercises: [blocks['choice']] });
    const last = await answer('s2', 'FATIHA', 'choice', { optionId: wrong });
    expect(last.body).toMatchObject({ attempt: { attemptNo: 2, isCorrect: false }, pendingExercises: [], block: { exercise: { done: true, key: { correctOptionId: optionId('choice', 'سبع آيات') } } } });
    const third = await answer('s2', 'FATIHA', 'choice', { optionId: wrong });
    expect(third.status).toBe(409);
    expect(third.body).toMatchObject({ code: 'exercise_attempts_exhausted', attemptsAllowed: 2 });
    // Nobody else's attempts: the other learner's lesson shows their own state only.
    expect(blockOf((await lessonOf('s1', 'FATIHA')).body, 'choice').exercise!.lastAttempt).toMatchObject({ attemptNo: 2, isCorrect: true });
  });

  it('AC7 — a played medium waits for its required exercise and completes with it', async () => {
    await h.api().post(`${ME}/items/${items['AUDIO']}/visit`).set(h.as('s1')).send({}).expect(200);
    const ago = new Date(Date.now() - 600_000);
    await h.prisma.learningProgress.update({
      where: { studentUserId_syllabusItemId: { studentUserId: h.id('s1'), syllabusItemId: items['AUDIO']! } },
      data: { lastOpenedAt: ago, lastPlaybackAt: ago },
    });
    const played = await h.api().put(`${ME}/items/${items['AUDIO']}/playback`).set(h.as('s1')).send({ positionSeconds: 100, ranges: [[0, 100]] });
    expect(played.status, JSON.stringify(played.body)).toBe(200);
    expect(played.body).toMatchObject({ completedNow: false, pendingExercises: [blocks['tf']], progress: { state: 'in_progress', watchedPercent: 100 } });
    const answered = await answer('s1', 'AUDIO', 'tf', { value: true });
    expect(answered.body).toMatchObject({ attempt: { isCorrect: true }, completedNow: true, pendingExercises: [], progress: { state: 'completed', completionSource: 'playback' } });
  });

  it('AC8 — answered exercises keep their question and stay; a used question is archived, not deleted; answers record no event', async () => {
    const markId = await h.mark();
    const current = (await getBlocks('author', 'FATIHA')).body.blocks as { id: string; kind: string; title: unknown; content: unknown; exercise: Record<string, unknown> | null }[];
    const asInput = (block: (typeof current)[number]) =>
      block.exercise
        ? { id: block.id, kind: 'exercise', title: block.title, questionId: block.exercise['questionId'], points: block.exercise['points'], isRequired: block.exercise['isRequired'], attemptsAllowed: block.exercise['attemptsAllowed'], revealAnswer: block.exercise['revealAnswer'] }
        : { id: block.id, kind: block.kind, title: block.title, content: block.content };
    expect(current.find((block) => block.id === blocks['choice'])!.exercise!['attemptCount']).toBe(4);
    const removed = await putBlocks('author', 'FATIHA', current.filter((block) => block.id !== blocks['choice']).map(asInput));
    expect(removed.status).toBe(409);
    expect(removed.body).toMatchObject({ code: 'exercise_has_attempts', blockIds: [blocks['choice']] });
    const swapped = await putBlocks(
      'author',
      'FATIHA',
      current.map((block) => (block.id === blocks['choice'] ? { ...asInput(block), questionId: questions['tf']!.id } : asInput(block))),
    );
    expect(swapped.body.code).toBe('exercise_has_attempts');
    // Its points may change: the past attempts keep their own.
    const repriced = await putBlocks(
      'author',
      'FATIHA',
      current.map((block) => (block.id === blocks['choice'] ? { ...asInput(block), points: 3 } : asInput(block))),
    );
    expect(repriced.status, JSON.stringify(repriced.body)).toBe(200);
    const stored = await h.prisma.exerciseAttempt.findMany({ where: { blockId: blocks['choice'] }, select: { maxPoints: true } });
    expect(stored.every((row) => row.maxPoints.toFixed(2) === '1.00')).toBe(true);

    const inUse = await h.api().delete(`${h.QUESTIONS}/${questions['choice']!.id}`).set(h.as('author'));
    expect(inUse.status).toBe(409);
    expect(inUse.body).toMatchObject({ code: 'question_in_use', examCount: 0, lessonCount: 1 });
    // The learners' answers recorded nothing; the repricing recorded its one event.
    const events = await h.eventsSince(markId);
    expect(events.map((event) => event.action)).toEqual(['courses.curriculum.blocks.changed']);
  });

  it('AC9 — a class’s results: per exercise and per student; the class’s teacher reads, an outsider does not', async () => {
    const res = await h.api().get(`/api/classes/${h.classes['A']}/exercise-results`).set(h.as('teacher'));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const choice = (res.body.exercises as { blockId: string }[]).find((entry) => entry.blockId === blocks['choice']);
    expect(choice).toMatchObject({ attempted: 2, correct: 1, passRate: 50, attempts: 4, isRequired: true, questionType: 'single_choice' });
    const students = res.body.students as { student: { id: string }; answered: number; correct: number; pendingRequired: number }[];
    expect(students.find((row) => row.student.id === h.id('s1'))).toMatchObject({ answered: 5, correct: 5, pendingRequired: 0 });
    expect(students.find((row) => row.student.id === h.id('s2'))).toMatchObject({ answered: 1, correct: 0, pendingRequired: 1 });
    expect((await h.api().get(`/api/classes/${h.classes['A']}/exercise-results`).set(h.as('outsider'))).status).toBe(404);
  });

  it('AC10 — an online exam takes the new types through the same engine', async () => {
    const examId = await h.onlineExam('author', 'A', [{ questionId: questions['blank']!.id }, { questionId: questions['order']!.id }, { questionId: questions['match']!.id }], { maxScore: 3 });
    const started = await h.startAttempt('s2', examId);
    expect([200, 201]).toContain(started.status);
    const attempt = started.body as { id: string; questions: { id: string; type: string; items: { key: string }[]; matches: { key: string }[] }[] };
    expect(leakedKeys(attempt.questions)).toEqual([]);
    const [blank, order, match] = attempt.questions;
    expect(order!.items).toHaveLength(3);
    expect(match!.matches).toHaveLength(3);
    const saved = await h.saveAnswers('s2', attempt.id, [
      { examQuestionId: blank!.id, text: 'أحدٌ' },
      { examQuestionId: order!.id, order: ['الإخلاص', 'الفلق', 'الناس'].map((text) => itemKey(optionId('order', text), 'left')) },
      { examQuestionId: match!.id, pairs: Object.fromEntries(questions['match']!.options.map((option) => [itemKey(option.id, 'left'), itemKey(option.id, 'right')])) },
    ]);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect((await h.saveAnswers('s2', attempt.id, [{ examQuestionId: order!.id, order: ['x'] }])).body.code).toBe('answers_invalid');
    const submitted = await h.submitAttempt('s2', attempt.id);
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
    const graded = await h.prisma.examAttempt.findUniqueOrThrow({ where: { id: attempt.id }, select: { score: true, correctCount: true } });
    expect(graded.correctCount).toBe(3);
    expect(graded.score!.toFixed(2)).toBe('3.00');
  });
});
