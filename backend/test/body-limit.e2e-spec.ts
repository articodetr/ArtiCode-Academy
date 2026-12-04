// KI-050 (TEST-064): JSON body limits per route. A minimal Nest app with the
// real configureApp() and two probe routes — PUT /courses/:id/syllabus with
// the real ReplaceSyllabusDto behind the global ValidationPipe, and a plain
// PUT/POST elsewhere. No database.
import { randomUUID } from 'node:crypto';
import { Body, Controller, Post, Put } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { APP_CREATE_OPTIONS, configureApp } from '../src/app.setup.js';
import { validateEnv } from '../src/config/env.schema.js';
import { ReplaceSyllabusDto, SYLLABUS_ITEMS_MAX, SYLLABUS_MINUTES_MAX } from '../src/courses/syllabus.dto.js';
import { ATTENDANCE_BATCH_MAX, ATTENDANCE_NOTE_MAX_LENGTH, MINUTES_LATE_MAX, RecordAttendanceDto } from '../src/lessons/attendance.dto.js';
import { RESULT_FEEDBACK_MAX_LENGTH, RESULTS_BATCH_MAX, RecordExamResultsDto } from '../src/exams/exam-results.dto.js';
import { EXAM_SCORE_LIMIT } from '../src/exams/exams.dto.js';
import { CURRICULUM_SECTIONS_MAX, ReplaceCurriculumDto, ReplaceLessonContentDto } from '../src/learning/curriculum.dto.js';
import { RESOURCES_MAX, SHORT_TEXT_MAX, TEXT_BODY_MAX, URL_MAX } from '../src/learning/learning.content.js';
import { ReplaceLessonBlocksDto } from '../src/exercises/exercises.dto.js';
import { LESSON_BLOCKS_MAX } from '../src/exercises/exercises.policy.js';
import { LOCALIZED_TEXT_MAX_LENGTH } from '../src/roles/roles.dto.js';

@Controller('courses/:id/syllabus')
class SyllabusProbeController {
  @Put()
  replace(@Body() body: ReplaceSyllabusDto): { items: number } {
    return { items: body.items.length };
  }
}

// MOD-06-T03 (API-100): PUT /lessons/:id/attendance with the real RecordAttendanceDto.
@Controller('lessons/:id/attendance')
class AttendanceProbeController {
  @Put()
  record(@Body() body: RecordAttendanceDto): { records: number } {
    return { records: body.records.length };
  }
}

// MOD-09-T04 (API-120): PUT /exams/:id/results with the real RecordExamResultsDto.
@Controller('exams/:id/results')
class ExamResultsProbeController {
  @Put()
  record(@Body() body: RecordExamResultsDto): { results: number } {
    return { results: body.results.length };
  }
}

// MOD-20 (API-227): PUT /courses/:id/curriculum with the real ReplaceCurriculumDto.
@Controller('courses/:id/curriculum')
class CurriculumProbeController {
  @Put()
  replace(@Body() body: ReplaceCurriculumDto): { sections: number } {
    return { sections: body.sections.length };
  }

  // MOD-20 (API-228): PUT /courses/:id/curriculum/items/:itemId/content with the real ReplaceLessonContentDto.
  @Put('items/:itemId/content')
  content(@Body() body: ReplaceLessonContentDto): { resources: number } {
    return { resources: body.resources.length };
  }

  // TSK-089 (local — API-378): PUT /courses/:id/curriculum/items/:itemId/blocks with the real ReplaceLessonBlocksDto.
  @Put('items/:itemId/blocks')
  blocks(@Body() body: ReplaceLessonBlocksDto): { blocks: number } {
    return { blocks: body.blocks.length };
  }
}

@Controller('probe')
class ProbeController {
  @Put()
  put(@Body() body: Record<string, unknown>): { keys: number } {
    return { keys: Object.keys(body).length };
  }

  @Post()
  post(@Body() body: Record<string, unknown>): { keys: number } {
    return { keys: Object.keys(body).length };
  }
}

const KB = 1024;
const SYLLABUS_PATH = `/api/courses/${randomUUID()}/syllabus`;
const ATTENDANCE_PATH = `/api/lessons/${randomUUID()}/attendance`;
const RESULTS_PATH = `/api/exams/${randomUUID()}/results`;
const CURRICULUM_PATH = `/api/courses/${randomUUID()}/curriculum`;
const CONTENT_PATH = `${CURRICULUM_PATH}/items/${randomUUID()}/content`;
const BLOCKS_PATH = `${CURRICULUM_PATH}/items/${randomUUID()}/blocks`;

/** The largest curriculum the DTO accepts: 50 levels and 200 lessons with Arabic, English and Turkish text (two-byte letters for ar and tr). */
function largestCurriculum(): { sections: unknown[] } {
  const text = (letter: string) => letter.repeat(LOCALIZED_TEXT_MAX_LENGTH);
  const localized = () => ({ ar: text('ش'), en: text('a'), tr: text('ş') });
  const lesson = () => ({ id: randomUUID(), title: localized(), description: localized(), estimatedMinutes: SYLLABUS_MINUTES_MAX, isRequired: false, isPublished: false });
  const perSection = SYLLABUS_ITEMS_MAX / CURRICULUM_SECTIONS_MAX;
  return {
    sections: Array.from({ length: CURRICULUM_SECTIONS_MAX }, () => ({
      id: randomUUID(),
      title: localized(),
      description: localized(),
      items: Array.from({ length: perSection }, lesson),
    })),
  };
}

/** The largest lesson content the limits allow: the longest text body and 20 resources, in three-byte letters. */
function largestContent(): Record<string, unknown> {
  const text = (length: number) => ({ ar: '漢'.repeat(length), en: '漢'.repeat(length), tr: '漢'.repeat(length) });
  return {
    kind: 'text',
    content: { body: text(TEXT_BODY_MAX) },
    resources: Array.from({ length: RESOURCES_MAX }, () => ({ title: text(SHORT_TEXT_MAX), url: `https://${'a'.repeat(URL_MAX - 8)}` })),
  };
}

/** The largest elements list of a lesson (TSK-089): 30 text elements with the longest body and heading in three-byte letters. */
function largestBlocks(): { blocks: unknown[] } {
  const text = (length: number) => ({ ar: '漢'.repeat(length), en: '漢'.repeat(length), tr: '漢'.repeat(length) });
  return {
    blocks: Array.from({ length: LESSON_BLOCKS_MAX }, () => ({ id: randomUUID(), kind: 'text', title: text(LOCALIZED_TEXT_MAX_LENGTH), content: { body: text(TEXT_BODY_MAX) } })),
  };
}

/** The largest results batch the DTO accepts: 500 scored students with the highest score and the longest feedback in three-byte letters. */
function largestResults(): { results: unknown[] } {
  return {
    results: Array.from({ length: RESULTS_BATCH_MAX }, () => ({
      studentId: randomUUID(),
      status: 'scored',
      score: EXAM_SCORE_LIMIT,
      feedback: '漢'.repeat(RESULT_FEEDBACK_MAX_LENGTH),
    })),
  };
}

/** The largest attendance batch the DTO accepts: 500 late students with the longest note in three-byte letters. */
function largestAttendance(): { records: unknown[] } {
  return {
    records: Array.from({ length: ATTENDANCE_BATCH_MAX }, () => ({
      studentId: randomUUID(),
      status: 'late',
      minutesLate: MINUTES_LATE_MAX,
      note: '漢'.repeat(ATTENDANCE_NOTE_MAX_LENGTH),
    })),
  };
}

/** The largest syllabus the DTO accepts with Arabic, English and Turkish text (two-byte letters for ar and tr). */
function largestSyllabus(): { items: unknown[] } {
  const text = (letter: string) => letter.repeat(LOCALIZED_TEXT_MAX_LENGTH);
  const localized = () => ({ ar: text('ش'), en: text('a'), tr: text('ş') });
  return {
    items: Array.from({ length: SYLLABUS_ITEMS_MAX }, () => ({
      id: randomUUID(),
      title: localized(),
      description: localized(),
      estimatedMinutes: SYLLABUS_MINUTES_MAX,
    })),
  };
}

describe('JSON body limits (KI-050, TEST-064)', () => {
  let app: NestExpressApplication;
  const body = largestSyllabus();
  const bytes = Buffer.byteLength(JSON.stringify(body));
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          // Only these values: the developer's .env must not change what is tested.
          validate: () => validateEnv({ SWAGGER_ENABLED: 'false' }),
        }),
      ],
      controllers: [SyllabusProbeController, AttendanceProbeController, ExamResultsProbeController, CurriculumProbeController, ProbeController],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>(APP_CREATE_OPTIONS);
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('the largest valid syllabus is above 100 KB and below 512 KB', () => {
    expect(bytes).toBeGreaterThan(100 * KB);
    expect(bytes).toBeLessThan(512 * KB);
  });

  it('PUT /courses/:id/syllabus reads it and validates it (the query string is ignored)', async () => {
    const res = await api().put(`${SYLLABUS_PATH}?from=test`).send(body).expect(200);
    expect(res.body).toEqual({ items: SYLLABUS_ITEMS_MAX });
  });

  it('every other route keeps 100 KB: the same body is 413 there', async () => {
    await api().put('/api/probe').send(body).expect(413);
    await api().put('/api/probe').send({ small: true }).expect(200, { keys: 1 });
  });

  it('only the listed method gets the larger limit: a POST of that body to the syllabus path is 413', async () => {
    await api().post(SYLLABUS_PATH).send(body).expect(413);
  });

  it('the larger limit has a ceiling: a syllabus body above 512 KB is 413', async () => {
    await api().put(SYLLABUS_PATH).send({ items: [], pad: 'x'.repeat(530 * KB) }).expect(413);
  });

  it('MOD-06-T03: the largest valid attendance batch is above 100 KB and below 1 MB, PUT /lessons/:id/attendance reads and validates it, every other route and method keeps its limit', async () => {
    const attendance = largestAttendance();
    const attendanceBytes = Buffer.byteLength(JSON.stringify(attendance));
    expect(attendanceBytes).toBeGreaterThan(512 * KB);
    expect(attendanceBytes).toBeLessThan(1024 * KB);
    const res = await api().put(ATTENDANCE_PATH).send(attendance).expect(200);
    expect(res.body).toEqual({ records: ATTENDANCE_BATCH_MAX });
    await api().post(ATTENDANCE_PATH).send(attendance).expect(413);
    await api().put('/api/probe').send(attendance).expect(413);
    await api().put(SYLLABUS_PATH).send(attendance).expect(413); // above the syllabus route's 512 KB
    await api().put(ATTENDANCE_PATH).send({ records: [], pad: 'x'.repeat(1030 * KB) }).expect(413);
  });

  it('bodies stay JSON only (ADR-026): a valid syllabus sent as text/plain is not read', async () => {
    // A small body on purpose (KI-070): no parser reads text/plain, so a large one stays unread on the
    // socket and Windows may reset the connection (ECONNRESET) before the client reads the 400.
    const res = await api()
      .put(SYLLABUS_PATH)
      .set('Content-Type', 'text/plain')
      .send(JSON.stringify({ items: [{ title: { ar: 'مقدمة' } }] }));
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body.message)).toContain('items');
  });

  it('MOD-09-T04: the largest valid results batch is above 512 KB and below 1 MB, PUT /exams/:id/results reads and validates it, every other route and method keeps its limit', async () => {
    const results = largestResults();
    const resultsBytes = Buffer.byteLength(JSON.stringify(results));
    expect(resultsBytes).toBeGreaterThan(512 * KB);
    expect(resultsBytes).toBeLessThan(1024 * KB);
    const res = await api().put(RESULTS_PATH).send(results).expect(200);
    expect(res.body).toEqual({ results: RESULTS_BATCH_MAX });
    await api().post(RESULTS_PATH).send(results).expect(413);
    await api().put('/api/probe').send(results).expect(413);
    await api().put(SYLLABUS_PATH).send(results).expect(413);
  });

  it('MOD-20: the largest valid curriculum is above 512 KB and below 640 KB, PUT /courses/:id/curriculum reads and validates it, every other route and method keeps its limit', async () => {
    const curriculum = largestCurriculum();
    const curriculumBytes = Buffer.byteLength(JSON.stringify(curriculum));
    expect(curriculumBytes).toBeGreaterThan(512 * KB);
    expect(curriculumBytes).toBeLessThan(640 * KB);
    const res = await api().put(CURRICULUM_PATH).send(curriculum).expect(200);
    expect(res.body).toEqual({ sections: CURRICULUM_SECTIONS_MAX });
    await api().post(CURRICULUM_PATH).send(curriculum).expect(413);
    await api().put('/api/probe').send(curriculum).expect(413);
    await api().put(SYLLABUS_PATH).send(curriculum).expect(413); // above the syllabus route's 512 KB
    await api().put(CONTENT_PATH).send(curriculum).expect(413); // above the content route's 192 KB
    await api().put(CURRICULUM_PATH).send({ sections: [], pad: 'x'.repeat(650 * KB) }).expect(413);
  });

  it('MOD-20: the largest lesson content is above 100 KB and below 192 KB, PUT /courses/:id/curriculum/items/:itemId/content reads it, every other route keeps its limit', async () => {
    const content = largestContent();
    const contentBytes = Buffer.byteLength(JSON.stringify(content));
    expect(contentBytes).toBeGreaterThan(100 * KB);
    expect(contentBytes).toBeLessThan(192 * KB);
    const res = await api().put(CONTENT_PATH).send(content).expect(200);
    expect(res.body).toEqual({ resources: RESOURCES_MAX });
    await api().post(CONTENT_PATH).send(content).expect(413);
    await api().put('/api/probe').send(content).expect(413);
    await api().put(CONTENT_PATH).send({ kind: 'text', content: null, resources: [], pad: 'x'.repeat(200 * KB) }).expect(413);
  });

  it('TSK-089 (local): the largest elements list of a lesson is above 2 MB and below 2.5 MB, PUT …/items/:itemId/blocks reads and validates it, every other route and method keeps its limit', async () => {
    const blocks = largestBlocks();
    const blocksBytes = Buffer.byteLength(JSON.stringify(blocks));
    expect(blocksBytes).toBeGreaterThan(2 * KB * KB);
    expect(blocksBytes).toBeLessThan(2500 * KB);
    const res = await api().put(BLOCKS_PATH).send(blocks).expect(200);
    expect(res.body).toEqual({ blocks: LESSON_BLOCKS_MAX });
    await api().post(BLOCKS_PATH).send(blocks).expect(413);
    await api().put('/api/probe').send(blocks).expect(413);
    await api().put(CONTENT_PATH).send(blocks).expect(413); // above the content route's 192 KB
    await api().put(BLOCKS_PATH).send({ blocks: [], pad: 'x'.repeat(2600 * KB) }).expect(413);
    // The DTO itself refuses a 31st element.
    await api().put(BLOCKS_PATH).send({ blocks: [...blocks.blocks, { kind: 'text', content: { body: { ar: 'نص' } } }] }).expect(400);
  });
});
