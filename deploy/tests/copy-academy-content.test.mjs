#!/usr/bin/env node
// Unit tests of deploy/scripts/copy-academy-content.mjs — the pure planning and mapping rules
// and the HTTP client against a fake fetch. No Docker, no network, no academy:
//
//   node --test deploy/tests/copy-academy-content.test.mjs
//
// The end-to-end check (two throwaway academies, a dry run, --apply, a second run that creates
// nothing) is a manual run described in the tool's header.

import assert from 'node:assert/strict';
import { PassThrough, Writable } from 'node:stream';
import { describe, it } from 'node:test';
import {
  AcademyClient,
  ApiError,
  Refusal,
  canonical,
  classActions,
  classBody,
  contentBody,
  contentWrites,
  courseUrlWarnings,
  createCourseBody,
  curriculumBody,
  curriculumIsEmpty,
  curriculumSize,
  decideResume,
  feePlanBody,
  flattenLessons,
  homeImagePlan,
  isLocalHost,
  isLoopbackHost,
  matchFeePlan,
  normalizeOrigin,
  parseArgs,
  planCourses,
  promptHidden,
  retryAfterSeconds,
  sameAcademy,
  sameStructure,
  selfServiceClasses,
  splitCodes,
  urlProblem,
  writableContent,
} from '../scripts/copy-academy-content.mjs';

const BASE_ARGS = ['--from', 'http://localhost:8094', '--from-email', 'a@x.test', '--to', 'https://academy.example.com', '--to-email', 'b@x.test'];

// --- fixtures -------------------------------------------------------------------------------

function lesson(title, extra = {}) {
  return {
    id: `id-${title}`,
    sortOrder: 0,
    title: { ar: title },
    description: null,
    estimatedMinutes: null,
    kind: 'text',
    content: null,
    resources: [],
    isRequired: true,
    isPublished: true,
    completionMode: 'manual',
    durationSeconds: null,
    progressCount: 3,
    sessionCount: 1,
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...extra,
  };
}

function curriculum(sections, looseItems = []) {
  return {
    courseId: 'c1',
    courseCode: 'C1',
    canManage: true,
    sections: sections.map((items, index) => ({ id: `s${index}`, number: index + 1, sortOrder: index, title: { ar: `مستوى ${index + 1}` }, description: null, releaseAfterDays: null, items })),
    looseItems,
  };
}

function course(code, extra = {}) {
  return {
    id: `id-${code}`,
    code,
    name: { ar: `دورة ${code}` },
    summary: null,
    description: null,
    level: null,
    subject: null,
    status: 'published',
    durationHours: null,
    sessionsCount: null,
    minAge: null,
    maxAge: null,
    syllabusCount: 0,
    sortOrder: 1,
    coverImageUrl: null,
    resources: [],
    pricing: 'free',
    enrollmentFeePlan: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...extra,
  };
}

function plan(extra = {}) {
  return {
    id: 'p1',
    name: { ar: 'خطة' },
    course: null,
    class: null,
    lines: [{ description: { ar: 'رسوم' }, amount: 300 }],
    installments: [{ percent: 100, dueOffsetDays: 0 }],
    total: 300,
    isActive: true,
    invoiceCount: 0,
    ...extra,
  };
}

// --- arguments and origins ------------------------------------------------------------------

describe('parseArgs', () => {
  it('reads the four required options and defaults to a dry run', () => {
    const options = parseArgs(BASE_ARGS);
    assert.equal(options.from, 'http://localhost:8094');
    assert.equal(options.to, 'https://academy.example.com');
    assert.equal(options.fromEmail, 'a@x.test');
    assert.equal(options.toEmail, 'b@x.test');
    assert.equal(options.apply, false);
    assert.deepEqual([options.openCatalog, options.withHomeImages, options.withClasses], [false, false, false]);
  });

  it('takes the flags, --name=value, and code lists repeated or comma separated (upper-cased)', () => {
    const options = parseArgs([...BASE_ARGS, '--apply', '--open-catalog', '--with-home-images', '--with-classes', '--only=crs-1, crs-2', '--only', 'CRS-3', '--skip', 'x-9']);
    assert.equal(options.apply, true);
    assert.equal(options.openCatalog && options.withHomeImages && options.withClasses, true);
    assert.deepEqual(options.only, ['CRS-1', 'CRS-2', 'CRS-3']);
    assert.deepEqual(options.skip, ['X-9']);
  });

  it('refuses missing, unknown, repeated and contradictory options', () => {
    assert.throws(() => parseArgs(BASE_ARGS.slice(0, 6)), /--to-email is required/);
    assert.throws(() => parseArgs([...BASE_ARGS, '--force']), /unknown option --force/);
    assert.throws(() => parseArgs([...BASE_ARGS, '--from', 'http://localhost:1']), /given twice/);
    assert.throws(() => parseArgs([...BASE_ARGS, '--only', 'A', '--skip', 'a']), /both name A/);
    assert.throws(() => parseArgs([...BASE_ARGS, '--apply=yes']), /takes no value/);
    assert.throws(() => parseArgs([...BASE_ARGS, '--only']), /needs a value/);
    assert.throws(() => parseArgs(['stray']), Refusal);
  });

  it('refuses the same academy on both sides, localhost and 127.0.0.1 included', () => {
    const args = ['--from', 'http://localhost:8094', '--from-email', 'a', '--to', 'http://127.0.0.1:8094', '--to-email', 'b'];
    assert.throws(() => parseArgs(args), /same academy/);
    assert.equal(sameAcademy('https://a.example.com', 'https://a.example.com:443'), true);
    assert.equal(sameAcademy('http://localhost:8094', 'http://localhost:8093'), false);
  });

  it('answers --help without other options', () => {
    assert.deepEqual(parseArgs(['--help']), { help: true });
  });
});

describe('origins', () => {
  it('accepts https anywhere and http on a loopback host only', () => {
    assert.equal(normalizeOrigin('https://Academy.Example.com/', '--to'), 'https://academy.example.com');
    assert.equal(normalizeOrigin('http://localhost:8093', '--to'), 'http://localhost:8093');
    assert.equal(normalizeOrigin('http://127.0.0.1:3000', '--to'), 'http://127.0.0.1:3000');
    assert.throws(() => normalizeOrigin('http://academy.example.com', '--to'), /must use https/);
    assert.throws(() => normalizeOrigin('http://192.168.1.4:8080', '--to'), /must use https/);
  });

  it('refuses a path, a query, credentials, another scheme and garbage', () => {
    assert.throws(() => normalizeOrigin('https://a.example.com/api', '--to'), /without a path/);
    assert.throws(() => normalizeOrigin('https://a.example.com/?x=1', '--to'), /without a path/);
    assert.throws(() => normalizeOrigin('https://u:p@a.example.com', '--to'), /credentials/);
    assert.throws(() => normalizeOrigin('ftp://a.example.com', '--to'), /http\(s\)/);
    assert.throws(() => normalizeOrigin('academy', '--to'), /not a URL/);
  });

  it('knows loopback and private hosts', () => {
    for (const host of ['localhost', 'app.localhost', '127.0.0.1', '127.5.4.3', '[::1]']) assert.equal(isLoopbackHost(host), true, host);
    for (const host of ['10.0.0.8', '192.168.1.1', '172.16.0.1', '172.31.255.1', '169.254.1.1', 'nas.local', '0.0.0.0', '[fd00::1]']) assert.equal(isLocalHost(host), true, host);
    for (const host of ['example.com', '172.32.0.1', '8.8.8.8', 'cdn.example.org']) assert.equal(isLocalHost(host), false, host);
  });

  it('splits code lists', () => {
    assert.deepEqual(splitCodes(' a-1 ,,B-2 '), ['A-1', 'B-2']);
  });
});

// --- course and curriculum bodies -----------------------------------------------------------

describe('createCourseBody', () => {
  it('copies the writable fields, keeps the code and never sends ids, status, order or price', () => {
    const source = course('CRS-00007', {
      name: { ar: 'عربي', en: 'English', tr: '' },
      summary: { ar: 'ملخص' },
      description: { ar: 'وصف', en: 'Desc', tr: 'Açıklama' },
      durationHours: 12.5,
      sessionsCount: 8,
      minAge: 0,
      maxAge: 16,
      coverImageUrl: 'https://cdn.example.org/c.jpg',
      level: { id: 'src-level', code: 'ADV' },
      pricing: 'paid',
      sortOrder: 9,
    });
    assert.deepEqual(createCourseBody(source, { levelId: 'tgt-level', subjectId: null }), {
      code: 'CRS-00007',
      name: { ar: 'عربي', en: 'English' },
      summary: { ar: 'ملخص' },
      description: { ar: 'وصف', en: 'Desc', tr: 'Açıklama' },
      levelId: 'tgt-level',
      durationHours: 12.5,
      sessionsCount: 8,
      minAge: 0,
      maxAge: 16,
      coverImageUrl: 'https://cdn.example.org/c.jpg',
    });
  });

  it('leaves out the empty optional fields', () => {
    assert.deepEqual(createCourseBody(course('A')), { code: 'A', name: { ar: 'دورة A' } });
  });
});

describe('curriculumBody', () => {
  it('copies levels (title, description, release day) and lessons in order, without ids', () => {
    const source = curriculum(
      [[lesson('أ', { description: { ar: 'وصف' }, estimatedMinutes: 15 }), lesson('ب', { isRequired: false })], []],
      [lesson('ج', { isPublished: false })],
    );
    source.sections[0].releaseAfterDays = 7;
    source.sections[1].title = null;
    assert.deepEqual(curriculumBody(source), {
      sections: [
        {
          title: { ar: 'مستوى 1' },
          releaseAfterDays: 7,
          items: [
            { title: { ar: 'أ' }, description: { ar: 'وصف' }, estimatedMinutes: 15, isRequired: true, isPublished: true },
            { title: { ar: 'ب' }, isRequired: false, isPublished: true },
          ],
        },
        { items: [] },
      ],
      looseItems: [{ title: { ar: 'ج' }, isRequired: true, isPublished: false }],
    });
  });

  it('flattens, measures and compares structures', () => {
    const a = curriculum([[lesson('أ'), lesson('ب')]], [lesson('ج', { isPublished: false, kind: 'pdf', content: { url: 'https://x.example/a.pdf' } })]);
    assert.deepEqual(flattenLessons(a).map((item) => item.title.ar), ['أ', 'ب', 'ج']);
    assert.deepEqual(curriculumSize(a), { levels: 1, lessons: 3, withContent: 1, unpublished: 1 });
    assert.equal(sameStructure(a, structuredClone(a)), true);
    const renamed = structuredClone(a);
    renamed.sections[0].items[1].title = { ar: 'غير' };
    assert.equal(sameStructure(a, renamed), false);
    assert.equal(sameStructure(a, curriculum([[lesson('أ'), lesson('ب')]])), false);
    assert.equal(curriculumIsEmpty(curriculum([])), true);
    assert.equal(curriculumIsEmpty(curriculum([[]])), false);
  });
});

describe('lesson content', () => {
  it('drops the stored videoId of a YouTube/Vimeo video and keeps every other content as stored', () => {
    assert.deepEqual(writableContent('video', { provider: 'youtube', videoId: 'dQw4w9WgXcQ', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', durationSeconds: null }), {
      provider: 'youtube',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      durationSeconds: null,
    });
    const file = { provider: 'file', url: 'https://m.example/v.mp4', durationSeconds: 60, captions: [{ language: 'ar', url: 'https://m.example/v.vtt' }] };
    assert.deepEqual(writableContent('video', file), file);
    assert.deepEqual(writableContent('image', { url: 'https://m.example/i.png', alt: null }), { url: 'https://m.example/i.png', alt: null });
    assert.equal(writableContent('pdf', null), null);
  });

  it('writes nothing for a new lesson’s default and the whole state otherwise', () => {
    assert.equal(contentBody(lesson('أ')), null);
    assert.deepEqual(contentBody(lesson('أ', { resources: [{ title: { ar: 'ورقة', en: '' }, url: 'https://x.example/s.pdf' }] })), {
      kind: 'text',
      content: null,
      resources: [{ title: { ar: 'ورقة' }, url: 'https://x.example/s.pdf' }],
    });
    assert.deepEqual(contentBody(lesson('ب', { kind: 'live', content: { note: null } })), { kind: 'live', content: { note: null }, resources: [] });
  });

  it('lists the lessons whose content differs from the target', () => {
    const source = curriculum([[lesson('أ'), lesson('ب', { kind: 'pdf', content: { url: 'https://x.example/b.pdf' } })]], [lesson('ج', { kind: 'audio', content: { url: 'https://x.example/c.mp3', durationSeconds: 9 } })]);
    assert.deepEqual(
      contentWrites(source).map((write) => write.index),
      [1, 2],
    );
    const fresh = curriculum([[lesson('أ'), lesson('ب')]], [lesson('ج')]);
    assert.deepEqual(contentWrites(source, fresh).map((write) => write.index), [1, 2]);
    const half = structuredClone(fresh);
    half.sections[0].items[1] = { ...half.sections[0].items[1], kind: 'pdf', content: { url: 'https://x.example/b.pdf' } };
    assert.deepEqual(contentWrites(source, half).map((write) => write.index), [2]);
    assert.deepEqual(contentWrites(source, structuredClone(source)), []);
    // A target lesson that holds content the source lesson lacks goes back to the default.
    const extra = structuredClone(source);
    extra.sections[0].items[0] = { ...extra.sections[0].items[0], kind: 'pdf', content: { url: 'https://x.example/z.pdf' } };
    assert.deepEqual(contentWrites(source, extra), [{ index: 0, body: { kind: 'text', content: null, resources: [] } }]);
  });

  it('compares with a key-order-free canonical JSON', () => {
    assert.equal(canonical({ b: 1, a: [{ d: 2, c: null }] }), canonical({ a: [{ c: null, d: 2 }], b: 1 }));
    assert.notEqual(canonical({ a: 1 }), canonical({ a: '1' }));
  });
});

// --- URL warnings ---------------------------------------------------------------------------

describe('URLs that would break on the target', () => {
  const origins = { sourceOrigin: 'http://localhost:8094', targetOrigin: 'https://academy.example.com' };

  it('flags the source origin, local and private hosts and plain http', () => {
    assert.match(urlProblem('http://localhost:8094/api/x.png', origins), /served by the source academy/);
    assert.match(urlProblem('https://localhost:5173/x.pdf', origins), /local or private host/);
    assert.match(urlProblem('https://192.168.1.10/a.mp4', origins), /local or private host/);
    assert.match(urlProblem('http://cdn.example.org/a.jpg', origins), /plain http/);
    assert.match(urlProblem('/covers/a.jpg', origins), /not an absolute URL/);
    assert.equal(urlProblem('https://cdn.example.org/a.jpg', origins), null);
    assert.equal(urlProblem('http://cdn.example.org/a.jpg', { ...origins, targetOrigin: 'http://localhost:8093' }), null);
  });

  it('names the course, the lesson and the place of each problem', () => {
    const source = course('C9', { coverImageUrl: 'http://localhost:8094/c.png', resources: [{ title: { ar: 'كتاب' }, url: 'https://cdn.example.org/ok.pdf' }] });
    const cur = curriculum([
      [
        lesson('فيديو', { kind: 'video', content: { provider: 'file', url: 'https://10.0.0.5/v.mp4', durationSeconds: 5, captions: [{ language: 'ar', url: 'https://localhost/v.vtt' }] } }),
        lesson('نص', { resources: [{ title: { ar: 'م' }, url: 'https://cdn.example.org/m.pdf' }] }),
      ],
    ]);
    const warnings = courseUrlWarnings(source, cur, origins);
    assert.equal(warnings.length, 3);
    assert.match(warnings[0], /^C9: cover http:\/\/localhost:8094\/c\.png is served by the source academy/);
    assert.match(warnings[1], /^C9: lesson 1 «فيديو» video https:\/\/10\.0\.0\.5\/v\.mp4/);
    assert.match(warnings[2], /captions https:\/\/localhost\/v\.vtt/);
  });
});

// --- the plan -------------------------------------------------------------------------------

describe('planCourses', () => {
  const sources = [
    course('NEW'),
    course('DRAFT', { status: 'draft' }),
    course('ARCH', { status: 'archived' }),
    course('TAKEN'),
    course('OTHER'),
    course('HALF'),
    course('HIDDEN', { id: 'school-course' }),
    course('LEFT'),
  ];
  const targets = [
    course('TAKEN', { id: 't1' }),
    course('OTHER', { id: 't2', name: { ar: 'شيء آخر' } }),
    course('HALF', { id: 't3', status: 'draft' }),
  ];

  it('creates the new published courses and never touches an existing code', () => {
    const plan = planCourses({ sourceCourses: sources, schoolCourseIds: new Set(['school-course']), targetCourses: targets, skip: ['LEFT'] });
    const byCode = Object.fromEntries(plan.map((entry) => [entry.code, entry]));
    assert.equal(byCode.NEW.action, 'create');
    assert.equal(byCode.DRAFT.action, 'skip');
    assert.match(byCode.DRAFT.reason, /not published \(draft\)/);
    assert.match(byCode.ARCH.reason, /archived/);
    assert.equal(byCode.TAKEN.action, 'skip');
    assert.match(byCode.TAKEN.reason, /exists on the target \(published\)$/);
    assert.match(byCode.OTHER.reason, /another course «شيء آخر»/);
    assert.equal(byCode.HALF.action, 'check');
    assert.equal(byCode.HALF.target.id, 't3');
    assert.match(byCode.HIDDEN.reason, /school subject/);
    assert.match(byCode.LEFT.reason, /--skip/);
    assert.deepEqual(plan.map((entry) => entry.code), sources.map((item) => item.code));
  });

  it('keeps to --only', () => {
    const plan = planCourses({ sourceCourses: sources, targetCourses: [], only: ['NEW'] });
    assert.deepEqual(plan.filter((entry) => entry.action !== 'ignored').map((entry) => entry.code), ['NEW']);
  });

  it('resumes a draft whose curriculum is empty or the same, and leaves any other draft alone', () => {
    const source = curriculum([[lesson('أ')]]);
    assert.deepEqual(decideResume(source, curriculum([])), { action: 'resume', curriculum: 'write' });
    assert.deepEqual(decideResume(source, structuredClone(source)), { action: 'resume', curriculum: 'keep' });
    assert.equal(decideResume(source, curriculum([[lesson('ب')]])).action, 'skip');
  });
});

describe('fee plans', () => {
  it('reuses an active general plan of the same name and terms, and refuses one with other amounts', () => {
    const source = plan();
    const same = plan({ id: 't-same' });
    assert.equal(matchFeePlan(source, [same], null).plan.id, 't-same');
    const dearer = plan({ id: 't-dear', lines: [{ description: { ar: 'رسوم' }, amount: 350 }] });
    assert.equal(matchFeePlan(source, [dearer], null).action, 'conflict');
    // Inactive, class or course plans of the same name are not candidates.
    const others = [plan({ id: 'a', isActive: false }), plan({ id: 'b', class: { id: 'k' } }), plan({ id: 'c', course: { id: 'x' } })];
    assert.deepEqual(matchFeePlan(source, others, null), { action: 'create', body: feePlanBody(source) });
  });

  it('binds a course plan to the target course once it exists', () => {
    const source = plan({ course: { id: 'src-course', code: 'C' } });
    assert.deepEqual(matchFeePlan(source, [], null), { action: 'create', body: null });
    const created = matchFeePlan(source, [], 'tgt-course');
    assert.equal(created.action, 'create');
    assert.equal(created.body.courseId, 'tgt-course');
    assert.equal(matchFeePlan(source, [plan({ id: 'mine', course: { id: 'tgt-course' } })], 'tgt-course').plan.id, 'mine');
  });

  it('copies the name, lines and shares only', () => {
    assert.deepEqual(feePlanBody(plan({ name: { ar: 'خطة', en: 'Plan' }, lines: [{ description: { ar: 'رسوم', tr: 'Ücret' }, amount: 250.5 }], installments: [{ percent: 60, dueOffsetDays: 0 }, { percent: 40, dueOffsetDays: 30 }] }), 'cid'), {
      name: { ar: 'خطة', en: 'Plan' },
      lines: [{ description: { ar: 'رسوم', tr: 'Ücret' }, amount: 250.5 }],
      installments: [
        { percent: 60, dueOffsetDays: 0 },
        { percent: 40, dueOffsetDays: 30 },
      ],
      courseId: 'cid',
    });
  });
});

describe('classes and home pictures', () => {
  it('mirrors the classes open to self-enrollment, without teacher or notes', () => {
    const classes = [
      { code: 'A', status: 'open', selfEnrollment: true, name: { ar: 'أ' }, capacity: 25, startsOn: '2026-12-10', endsOn: null, notes: 'داخلي', teachers: [{}] },
      { code: 'B', status: 'open', selfEnrollment: false },
      { code: 'C', status: 'planned', selfEnrollment: true },
      { code: 'D', status: 'running', selfEnrollment: true, name: { ar: 'د' }, capacity: 5, startsOn: null, endsOn: null },
      { code: 'E', status: 'completed', selfEnrollment: true },
    ];
    assert.deepEqual(selfServiceClasses(classes).map((klass) => klass.code), ['A', 'D']);
    assert.deepEqual(classBody(classes[0], 'course-1'), { courseId: 'course-1', code: 'A', name: { ar: 'أ' }, capacity: 25, selfEnrollment: true, startsOn: '2026-12-10' });
    assert.deepEqual(classActions('open'), ['open']);
    assert.deepEqual(classActions('running'), ['open', 'start']);
  });

  it('copies a picture only where the target shows none of its own', () => {
    const plan = homeImagePlan(
      { heroStudent: '/api/academy/media/a.png', aboutLearners: null, promoTraining: '/api/academy/media/b.webp', whyClassroom: null },
      [
        { key: 'heroStudent', custom: false },
        { key: 'promoTraining', custom: true },
      ],
    );
    assert.deepEqual(plan.map((item) => [item.key, item.action]), [
      ['heroStudent', 'copy'],
      ['promoTraining', 'skip'],
    ]);
  });
});

// --- the hidden prompt ----------------------------------------------------------------------

function fakeTerminal() {
  let shown = '';
  const rawModes = [];
  const input = Object.assign(new PassThrough(), { isTTY: true, setRawMode: (mode) => rawModes.push(mode) });
  const output = new Writable({
    write(chunk, _encoding, callback) {
      shown += String(chunk);
      callback();
    },
  });
  return { input, output, rawModes, shown: () => shown };
}

async function until(condition) {
  const deadline = Date.now() + 2000;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('timed out waiting for the prompt');
    await new Promise((done) => setTimeout(done, 5));
  }
}

describe('promptHidden', () => {
  it('turns echo off first, drops what was typed before the question and never shows the answer', async () => {
    const term = fakeTerminal();
    term.input.write('typed-too-early');
    const answer = promptHidden('source password: ', term);
    assert.equal(term.rawModes[0], true);
    await until(() => term.shown().includes('source password: '));
    term.input.write('s3cret\r');
    assert.equal(await answer, 's3cret');
    assert.match(term.shown(), /Input typed before the prompt was ignored/);
    assert.doesNotMatch(term.shown(), /typed-too-early|s3cret/);
    // A second prompt on the same input keeps what is typed ahead (no second drain).
    const second = promptHidden('code: ', term);
    term.input.write('123456\r');
    assert.equal(await second, '123456');
    assert.doesNotMatch(term.shown(), /123456/);
  });
});

// --- HTTP -----------------------------------------------------------------------------------

function respond(status, body, headers = {}) {
  const init = { status, headers: new Headers(headers) };
  if (body !== undefined && body !== null) init.headers.set('content-type', 'application/json');
  return new Response(body === undefined || body === null ? null : JSON.stringify(body), init);
}

function fakeFetch(handlers) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? 'GET', headers: init.headers ?? {}, body: init.body });
    const handler = handlers.shift();
    if (!handler) throw new Error(`unexpected request ${init.method} ${url}`);
    return handler(url, init);
  };
  return { fetch, calls };
}

describe('retryAfterSeconds', () => {
  it('reads Retry-After and the throttler-named variants, the largest wins', () => {
    assert.equal(retryAfterSeconds(new Headers({ 'Retry-After': '7' })), 7);
    assert.equal(retryAfterSeconds(new Headers({ 'Retry-After-login': '3', 'Retry-After-refresh_ip': '12' })), 12);
    assert.equal(retryAfterSeconds(new Headers({ 'Retry-After': new Date(Date.UTC(2026, 0, 1, 0, 0, 30)).toUTCString() }), Date.UTC(2026, 0, 1)), 30);
    assert.equal(retryAfterSeconds(new Headers({})), null);
  });
});

describe('AcademyClient', () => {
  const session = (token) => ({ tokenType: 'Bearer', accessToken: token, expiresIn: 900, user: { id: 'u', permissions: ['courses.read'] } });

  it('signs in without an Origin header, keeps the refresh cookie and sends the bearer token', async () => {
    const { fetch, calls } = fakeFetch([
      () => respond(200, session('tok-1'), { 'set-cookie': 'aca_refresh=r1; Path=/api/auth; HttpOnly' }),
      () => respond(200, { items: [], nextCursor: null }),
    ]);
    const client = new AcademyClient({ origin: 'http://localhost:1', label: 'source', fetch, sleep: async () => {} });
    await client.signIn('a@x.test', 'pw', null);
    await client.getAll('/api/courses?limit=100');
    assert.equal(client.cookie, 'r1');
    assert.equal(calls[0].headers.origin, undefined);
    assert.equal(calls[1].headers.authorization, 'Bearer tok-1');
    assert.equal(calls[1].headers.origin, undefined);
  });

  it('waits out a 429 and retries', async () => {
    const waits = [];
    const { fetch, calls } = fakeFetch([() => respond(429, { code: 'rate_limited' }, { 'retry-after-login': '2' }), () => respond(200, { ok: true })]);
    const client = new AcademyClient({ origin: 'http://localhost:1', label: 'target', fetch, sleep: async (ms) => waits.push(ms) });
    assert.deepEqual(await client.send('POST', '/api/x', { body: {}, auth: false }), { ok: true });
    assert.deepEqual(waits, [2000]);
    assert.equal(calls.length, 2);
  });

  it('renews an expired token with the refresh cookie and replays the request once', async () => {
    const { fetch, calls } = fakeFetch([
      () => respond(401, { code: 'token_expired' }),
      () => respond(200, session('tok-2'), { 'set-cookie': 'aca_refresh=r2; Path=/api/auth' }),
      () => respond(200, { done: true }),
    ]);
    const client = new AcademyClient({ origin: 'http://localhost:1', label: 'target', fetch, sleep: async () => {} });
    client.token = 'tok-1';
    client.cookie = 'r1';
    assert.deepEqual(await client.send('PATCH', '/api/courses/1', { body: { a: 1 } }), { done: true });
    assert.equal(calls[1].url, 'http://localhost:1/api/auth/refresh');
    assert.equal(calls[1].headers.cookie, 'aca_refresh=r1');
    assert.equal(calls[2].headers.authorization, 'Bearer tok-2');
    assert.equal(client.cookie, 'r2');
  });

  it('finishes a two-step sign-in with the code it asks for', async () => {
    const asked = [];
    const { fetch, calls } = fakeFetch([
      () => respond(200, { mfaRequired: true, challenge: 'ch', expiresAt: '2026-12-02T00:05:00Z' }),
      () => respond(401, { code: 'mfa_code_invalid' }),
      () => respond(200, session('tok-3'), { 'set-cookie': 'aca_refresh=r3; Path=/api/auth' }),
    ]);
    const client = new AcademyClient({ origin: 'http://localhost:1', label: 'target', fetch, sleep: async () => {} });
    const codes = ['111111', '222 222'];
    await client.signIn('a@x.test', 'pw', async (question) => {
      asked.push(question);
      return codes.shift();
    });
    assert.equal(asked.length, 2);
    assert.deepEqual(JSON.parse(calls[2].body), { challenge: 'ch', code: '222222' });
    assert.equal(client.token, 'tok-3');
    assert.equal(client.cookie, 'r3');
  });

  it('refuses a two-step sign-in without a terminal, a refused password, a page without JSON and a redirect', async () => {
    const noTerminal = new AcademyClient({ origin: 'http://localhost:1', label: 'target', fetch: fakeFetch([() => respond(200, { mfaRequired: true, challenge: 'c' })]).fetch });
    await assert.rejects(noTerminal.signIn('a', 'b', null), /interactive terminal/);
    const refused = new AcademyClient({ origin: 'http://localhost:1', label: 'target', fetch: fakeFetch([() => respond(401, { code: 'invalid_credentials' })]).fetch });
    await assert.rejects(refused.signIn('a', 'b', null), (error) => error instanceof Refusal && /invalid_credentials/.test(error.message));
    const empty = new AcademyClient({ origin: 'http://127.0.0.1:1', label: 'target', fetch: fakeFetch([() => new Response('', { status: 200 })]).fetch });
    await assert.rejects(empty.send('GET', '/api/health', { auth: false }), /without JSON/);
    const moved = new AcademyClient({ origin: 'http://localhost:1', label: 'target', fetch: fakeFetch([() => respond(301, null, { location: 'https://x.example/api/health' })]).fetch });
    await assert.rejects(moved.send('GET', '/api/health', { auth: false }), /redirected to https:\/\/x\.example/);
  });

  it('retries a waking gateway for reads only, and reports the API error of a write', async () => {
    const read = fakeFetch([() => respond(502, null), () => respond(200, { items: [] })]);
    const reader = new AcademyClient({ origin: 'http://localhost:1', label: 'source', fetch: read.fetch, sleep: async () => {} });
    assert.deepEqual(await reader.send('GET', '/api/levels'), { items: [] });
    const write = fakeFetch([() => respond(502, null)]);
    const writer = new AcademyClient({ origin: 'http://localhost:1', label: 'target', fetch: write.fetch, sleep: async () => {} });
    await assert.rejects(writer.send('POST', '/api/courses', { body: {} }), (error) => error instanceof ApiError && error.status === 502);
    const coded = new AcademyClient({ origin: 'http://localhost:1', label: 'target', fetch: fakeFetch([() => respond(409, { statusCode: 409, code: 'course_code_taken', message: 'taken', code2: 1 })]).fetch });
    await assert.rejects(coded.send('POST', '/api/courses', { body: {} }), (error) => error.code === 'course_code_taken' && error.details.code2 === 1 && /409 course_code_taken: taken/.test(error.message));
  });

  it('turns a sign-in throttled for minutes into a refusal (nothing was written yet)', async () => {
    const throttled = new AcademyClient({ origin: 'http://localhost:1', label: 'source', fetch: fakeFetch([() => respond(429, { code: 'rate_limited' }, { 'retry-after-login': '888' })]).fetch });
    await assert.rejects(throttled.signIn('a', 'b', null), (error) => error instanceof Refusal && /too many sign-ins .* retry after 888 s/.test(error.message));
  });

  it('checks that the origin is an academy API', async () => {
    const platform = new AcademyClient({ origin: 'http://localhost:1', label: 'target', fetch: fakeFetch([() => respond(200, { status: 'ok', service: 'articode-platform-api' })]).fetch });
    await assert.rejects(platform.checkHealth(), /not an ArtiCode academy API/);
  });
});
