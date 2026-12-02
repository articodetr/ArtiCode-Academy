#!/usr/bin/env node
// Copies the PUBLISHED courses of one academy — with their curriculum, cover, materials and
// price — to another academy, through the HTTP API only (never a database connection).
//
//   node deploy/scripts/copy-academy-content.mjs \
//        --from http://localhost:5173 --from-email admin@example.com \
//        --to https://academy.example.com --to-email admin@example.com \
//        [--apply] [--only CODE1,CODE2] [--skip CODE] [--open-catalog] [--with-home-images] [--with-classes]
//
// A DRY RUN by default: it signs in to both academies, reads everything and prints the plan;
// it writes nothing until --apply is given. Run it from PowerShell or another real terminal:
// each password is asked with a hidden prompt (no echo; what was typed before the prompt is
// dropped). For scripted runs the variables SOURCE_ADMIN_PASSWORD / TARGET_ADMIN_PASSWORD are
// read instead. An account with two-step verification is asked for its 6-digit code.
// Passwords, tokens, cookies, challenges and codes stay in memory and are never printed; both
// sessions are signed out at the end.
//
// ADDITIVE ONLY. Courses are matched by code: a course whose code already exists on the target
// is skipped — never updated, never deleted. A DRAFT of the same code is taken over only when
// its code is named by --resume (a course an earlier run of this tool left half-copied: same
// name, curriculum empty or identical in structure). A copied course is created as a draft,
// given its materials, curriculum (levels + lessons with their content and attachments) and
// price, and published last, so a learner never sees a half-copied course. Re-running after a
// full copy creates nothing. The source and the target must be two academies (two origins of
// one academy — the same academy id — are refused).
//
// Not copied: drafts and archived courses, the hidden courses of the school subjects (MOD-21),
// users, enrollments, teachers, schedules, lesson sessions, exams, grades, certificates,
// invoices, and the learners' progress. Fee plans on the target are only ever reused or created,
// never changed. A course is copied but left as a DRAFT, with a warning, when its price cannot
// be copied (another currency on the target, a source plan that is inactive or unreadable, a
// target plan of that name with other amounts) or when a course material or lesson URL would
// break on the target (the source's own origin, a local/private host, not https) — fix it there
// and publish it. A cover URL of that kind is not copied (the course gets no cover).
// The copied courses take the places after the target's own courses, in the source's order (the
// API sets a place only by moving a course one step). A home picture the target already shows
// is never replaced; a target from CH-0412 on keeps an uploaded one in its database (media_files),
// an older one as a file under MEDIA_STORAGE_DIR (lost without a persistent disk). --with-classes creates classes without a teacher or a schedule; a class it
// could not open is listed at the end, to open by hand.
//
// Exit codes: 0 done (warnings included); 2 refused, nothing written (arguments, origins, the
// same academy, sign-in, permissions); 1 an error, or a stop after something was written (run
// it again — with --resume CODE for a course left as a draft); 130 Ctrl+C at a prompt.
// Every request has a 60 s timeout. Node >= 22, no npm install.

import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';

export const USAGE = `usage: node deploy/scripts/copy-academy-content.mjs --from <source origin> --from-email <admin e-mail>
         --to <target origin> --to-email <admin e-mail> [options]

  --apply              write to the target (without it: a dry run that writes nothing)
  --only CODE[,CODE]   copy these course codes only (repeatable)
  --skip CODE[,CODE]   never copy these course codes (repeatable)
  --resume CODE[,CODE] finish these courses when the target holds them as a DRAFT of the same name that an
                       earlier run of this tool left half-copied (empty or same curriculum); without it,
                       an existing draft is skipped like any existing course
  --open-catalog       let visitors browse the target's published courses (settings.catalog.publicBrowsing)
  --with-home-images   copy the source's home page pictures to the places the target has none.
                       A target from CH-0412 on keeps them in its database (media_files). WARNING: an
                       older target keeps them as files on its disk (MEDIA_STORAGE_DIR), and without a
                       persistent disk there (e.g. a Render web service) it loses them at its next deploy
  --with-classes       for each copied course, one class per source class open to self-enrollment
                       (same code, name, capacity and dates; no teacher, no schedule)
  --help               this text

Passwords: a hidden prompt for each side, or SOURCE_ADMIN_PASSWORD / TARGET_ADMIN_PASSWORD.
An origin is https, or http on localhost/127.0.0.1 only (call a local academy by its own
origin, e.g. http://localhost:8093 — Caddy answers an empty 200 to any other host name).`;

/** A refusal before anything was written: bad input, a refused sign-in, a missing permission (exit 2). */
export class Refusal extends Error {}

/** An answer of the API that is not a success. */
export class ApiError extends Error {
  constructor({ status, code, message, details, method, path }) {
    super(`${method} ${path} → ${status}${code ? ` ${code}` : ''}${message ? `: ${message}` : ''}`);
    this.status = status;
    this.code = code ?? null;
    this.details = details ?? {};
  }
}

// ---------------------------------------------------------------------------
// Arguments and origins
// ---------------------------------------------------------------------------

const VALUE_FLAGS = { from: 'from', 'from-email': 'fromEmail', to: 'to', 'to-email': 'toEmail', only: 'only', skip: 'skip', resume: 'resume' };
const CODE_LISTS = new Set(['only', 'skip', 'resume']);
const BOOLEAN_FLAGS = { apply: 'apply', 'open-catalog': 'openCatalog', 'with-home-images': 'withHomeImages', 'with-classes': 'withClasses', help: 'help' };

/** Course codes as the API stores them: trimmed, upper-case. */
export function splitCodes(value) {
  return value
    .split(',')
    .map((code) => code.trim().toUpperCase())
    .filter((code) => code.length > 0);
}

/** Exactly the loopback names a local academy answers on — localhost, 127.0.0.1 and ::1; nothing else may use plain http. */
export function isLoopbackHost(hostname) {
  const host = hostname.toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
}

/** True for a host that only this machine or a private network reaches (a URL on it breaks on a public site). */
export function isLocalHost(hostname) {
  const host = hostname.toLowerCase();
  if (isLoopbackHost(host) || host.endsWith('.localhost') || /^127(\.\d{1,3}){3}$/.test(host)) return true;
  if (host === '0.0.0.0' || host.endsWith('.local') || host.endsWith('.internal')) return true;
  if (/^10(\.\d{1,3}){3}$/.test(host) || /^192\.168(\.\d{1,3}){2}$/.test(host) || /^169\.254(\.\d{1,3}){2}$/.test(host)) return true;
  const match = /^172\.(\d{1,3})(\.\d{1,3}){2}$/.exec(host);
  if (match && Number(match[1]) >= 16 && Number(match[1]) <= 31) return true;
  return /^\[(fc|fd|fe8|fe9|fea|feb)/.test(host);
}

/** `https://host[:port]` (or http on a loopback host) without a path; anything else is refused. */
export function normalizeOrigin(value, flag) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Refusal(`${flag} "${value}" is not a URL (e.g. https://academy.example.com)`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Refusal(`${flag} must be an http(s) origin`);
  if (url.username || url.password) throw new Refusal(`${flag} must not carry credentials`);
  if ((url.pathname !== '/' && url.pathname !== '') || url.search || url.hash) throw new Refusal(`${flag} must be an origin without a path (got "${value}")`);
  if (url.protocol === 'http:' && !isLoopbackHost(url.hostname)) {
    throw new Refusal(`${flag} must use https (plain http is accepted for localhost / 127.0.0.1 only — a password would cross the network in clear)`);
  }
  return url.origin;
}

/** Two origins that reach the same academy (localhost and 127.0.0.1 count as one host). */
export function sameAcademy(a, b) {
  const key = (origin) => {
    const url = new URL(origin);
    const host = isLoopbackHost(url.hostname) ? 'loopback' : url.hostname.toLowerCase();
    const port = url.port || (url.protocol === 'https:' ? '443' : '80');
    return `${url.protocol}//${host}:${port}`;
  };
  return key(a) === key(b);
}

export function parseArgs(argv) {
  const raw = { only: [], skip: [], resume: [], apply: false, openCatalog: false, withHomeImages: false, withClasses: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) throw new Refusal(`unexpected argument "${arg}"`);
    let name = arg.slice(2);
    let value;
    const equals = name.indexOf('=');
    if (equals >= 0) {
      value = name.slice(equals + 1);
      name = name.slice(0, equals);
    }
    if (name in BOOLEAN_FLAGS) {
      if (value !== undefined) throw new Refusal(`--${name} takes no value`);
      raw[BOOLEAN_FLAGS[name]] = true;
      continue;
    }
    if (!(name in VALUE_FLAGS)) throw new Refusal(`unknown option --${name}`);
    if (value === undefined) {
      value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) throw new Refusal(`--${name} needs a value`);
      i += 1;
    }
    const key = VALUE_FLAGS[name];
    if (CODE_LISTS.has(key)) raw[key].push(...splitCodes(value));
    else if (raw[key] !== undefined) throw new Refusal(`--${name} is given twice`);
    else raw[key] = value.trim();
  }
  if (raw.help) return { help: true };
  for (const name of ['from', 'from-email', 'to', 'to-email']) {
    if (!raw[VALUE_FLAGS[name]]) throw new Refusal(`--${name} is required`);
  }
  const both = raw.only.filter((code) => raw.skip.includes(code));
  if (both.length > 0) throw new Refusal(`--only and --skip both name ${both.join(', ')}`);
  const resumedSkipped = raw.resume.filter((code) => raw.skip.includes(code));
  if (resumedSkipped.length > 0) throw new Refusal(`--resume and --skip both name ${resumedSkipped.join(', ')}`);
  const from = normalizeOrigin(raw.from, '--from');
  const to = normalizeOrigin(raw.to, '--to');
  if (sameAcademy(from, to)) throw new Refusal('--from and --to are the same academy');
  return {
    help: false,
    from,
    to,
    fromEmail: raw.fromEmail,
    toEmail: raw.toEmail,
    apply: raw.apply,
    only: [...new Set(raw.only)],
    skip: [...new Set(raw.skip)],
    resume: [...new Set(raw.resume)],
    openCatalog: raw.openCatalog,
    withHomeImages: raw.withHomeImages,
    withClasses: raw.withClasses,
  };
}

// ---------------------------------------------------------------------------
// Mapping a source course to target request bodies (pure)
// ---------------------------------------------------------------------------

/** `{ ar, en?, tr? }` with only those keys (the API refuses any other key). */
export function localized(text) {
  const out = { ar: text.ar };
  if (typeof text.en === 'string' && text.en !== '') out.en = text.en;
  if (typeof text.tr === 'string' && text.tr !== '') out.tr = text.tr;
  return out;
}

export function sameLocalized(a, b) {
  if (!a || !b) return !a && !b;
  return (a.ar ?? '') === (b.ar ?? '') && (a.en ?? '') === (b.en ?? '') && (a.tr ?? '') === (b.tr ?? '');
}

/** The text to show for a localized value. */
export function textOf(text) {
  return text?.ar ?? text?.en ?? '';
}

/**
 * API-044 body: the course as a draft with the same code; the level and subject ids already
 * resolved on the target (or null); `dropCover` leaves out a cover URL that would break there.
 */
export function createCourseBody(course, { levelId = null, subjectId = null, dropCover = false } = {}) {
  const body = { code: course.code, name: localized(course.name) };
  if (course.summary) body.summary = localized(course.summary);
  if (course.description) body.description = localized(course.description);
  if (levelId) body.levelId = levelId;
  if (subjectId) body.subjectId = subjectId;
  for (const key of ['durationHours', 'sessionsCount', 'minAge', 'maxAge']) if (course[key] !== null && course[key] !== undefined) body[key] = course[key];
  if (course.coverImageUrl && !dropCover) body.coverImageUrl = course.coverImageUrl;
  return body;
}

/**
 * The target's catalog level of the same code, and its ACTIVE school subject of the same code and
 * Arabic name (the API refuses an inactive subject — 422 subject_inactive); else none, with a warning.
 */
export function resolveLevelAndSubject(course, targetLevels, targetSubjects) {
  const out = { levelId: null, subjectId: null, warnings: [] };
  if (course.level) {
    out.levelId = targetLevels.find((level) => level.code === course.level.code)?.id ?? null;
    if (!out.levelId) out.warnings.push(`${course.code}: the target has no level ${course.level.code} — copied without a level`);
  }
  if (course.subject) {
    const same = targetSubjects.filter((subject) => subject.code === course.subject.code && textOf(subject.name) === textOf(course.subject.name));
    out.subjectId = same.find((subject) => subject.isActive === true)?.id ?? null;
    if (!out.subjectId) {
      const why = same.length > 0 ? 'is inactive there' : 'does not exist there';
      out.warnings.push(`${course.code}: the target subject ${course.subject.code} «${textOf(course.subject.name)}» ${why} — copied without a subject`);
    }
  }
  return out;
}

/** The course's own materials as API-045 takes them. */
export function courseResources(course) {
  return (course.resources ?? []).map((resource) => ({ title: localized(resource.title), url: resource.url }));
}

function lessonInput(item) {
  const out = { title: localized(item.title), isRequired: item.isRequired === true, isPublished: item.isPublished === true };
  if (item.description) out.description = localized(item.description);
  if (item.estimatedMinutes !== null && item.estimatedMinutes !== undefined) out.estimatedMinutes = item.estimatedMinutes;
  return out;
}

/** API-227 body from an API-226 answer: the levels (title, description, release day) and lessons in order, no ids. */
export function curriculumBody(curriculum) {
  return {
    sections: curriculum.sections.map((section) => {
      const out = { items: section.items.map(lessonInput) };
      if (section.title) out.title = localized(section.title);
      if (section.description) out.description = localized(section.description);
      if (section.releaseAfterDays !== null && section.releaseAfterDays !== undefined) out.releaseAfterDays = section.releaseAfterDays;
      return out;
    }),
    looseItems: curriculum.looseItems.map(lessonInput),
  };
}

/** Every lesson in the learning order: the levels' lessons, then the loose ones (the order API-227 answers in). */
export function flattenLessons(curriculum) {
  return [...curriculum.sections.flatMap((section) => section.items), ...curriculum.looseItems];
}

export function curriculumIsEmpty(curriculum) {
  return curriculum.sections.length === 0 && curriculum.looseItems.length === 0;
}

/** Same levels and lesson titles in the same order (how a resumed course is recognised). */
export function sameStructure(a, b) {
  if (a.sections.length !== b.sections.length || a.looseItems.length !== b.looseItems.length) return false;
  const titles = (items) => items.map((item) => textOf(item.title)).join('\u0001');
  if (titles(a.looseItems) !== titles(b.looseItems)) return false;
  return a.sections.every((section, index) => titles(section.items) === titles(b.sections[index].items) && sameLocalized(section.title, b.sections[index].title));
}

/** A stored content as the write schema of API-228 takes it (a stored YouTube/Vimeo video carries its `videoId`, which the input refuses). */
export function writableContent(kind, content) {
  if (content === null || content === undefined) return null;
  if (kind === 'video') {
    const { videoId: _videoId, ...rest } = content;
    return rest;
  }
  return { ...content };
}

/** API-228 body for a lesson, or null when the lesson is a new lesson's default (text, no content, no attachment). */
export function contentBody(item) {
  const content = writableContent(item.kind, item.content);
  const resources = (item.resources ?? []).map((resource) => ({ title: localized(resource.title), url: resource.url }));
  if (item.kind === 'text' && content === null && resources.length === 0) return null;
  return { kind: item.kind, content, resources };
}

/** Stable JSON (sorted keys), to compare a wanted state with a stored one. */
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/** The lessons whose content must be written on the target: index in the learning order and the body. */
export function contentWrites(sourceCurriculum, targetCurriculum = null) {
  const sources = flattenLessons(sourceCurriculum);
  const targets = targetCurriculum ? flattenLessons(targetCurriculum) : [];
  const writes = [];
  sources.forEach((item, index) => {
    const wanted = contentBody(item);
    const stored = targets[index] ? contentBody(targets[index]) : null;
    if (canonical(wanted) !== canonical(stored)) writes.push({ index, body: wanted ?? { kind: 'text', content: null, resources: [] } });
  });
  return writes;
}

/** How many levels and lessons a curriculum holds, for the plan. */
export function curriculumSize(curriculum) {
  const lessons = flattenLessons(curriculum);
  return {
    levels: curriculum.sections.length,
    lessons: lessons.length,
    withContent: lessons.filter((item) => contentBody(item) !== null).length,
    unpublished: lessons.filter((item) => item.isPublished !== true).length,
  };
}

// ---------------------------------------------------------------------------
// URLs that would break on the target
// ---------------------------------------------------------------------------

/** Why a URL copied as it is would not work on the target, or null: the source's own origin, a local/private host, plain http. */
export function urlProblem(url, { sourceOrigin }) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return 'is not an absolute URL';
  }
  if (parsed.origin === sourceOrigin) return `is served by the source academy (${sourceOrigin})`;
  if (isLocalHost(parsed.hostname)) return `points at a local or private host (${parsed.host})`;
  if (parsed.protocol !== 'https:') return 'is not https (an https site blocks or upgrades it)';
  return null;
}

/** Every URL of a course card: the cover and the materials. */
export function courseUrls(course) {
  const out = [];
  if (course.coverImageUrl) out.push({ where: 'cover', url: course.coverImageUrl });
  (course.resources ?? []).forEach((resource, index) => out.push({ where: `material ${index + 1}`, url: resource.url }));
  return out;
}

/** Every URL of a lesson: its content (file, video, captions…) and its attachments. */
export function lessonUrls(item) {
  const out = [];
  const content = item.content;
  if (content && typeof content === 'object') {
    if (typeof content.url === 'string') out.push({ where: `${item.kind}`, url: content.url });
    for (const caption of Array.isArray(content.captions) ? content.captions : []) if (typeof caption?.url === 'string') out.push({ where: 'captions', url: caption.url });
  }
  (item.resources ?? []).forEach((resource, index) => out.push({ where: `attachment ${index + 1}`, url: resource.url }));
  return out;
}

/**
 * The URLs of a course that would break on the target. A bad cover is not copied (`dropCover`,
 * the course gets no cover); a bad course material or lesson URL (content, captions, attachment)
 * is a `blocker`: the course is copied but stays a DRAFT, so no learner meets a broken lesson.
 */
export function reviewCourseUrls(course, curriculum, origins) {
  const review = { dropCover: false, coverWarning: null, blockers: [] };
  for (const { where, url } of courseUrls(course)) {
    const problem = urlProblem(url, origins);
    if (!problem) continue;
    if (where === 'cover') {
      review.dropCover = true;
      review.coverWarning = `${course.code}: cover ${url} ${problem} — not copied, the course gets no cover`;
    } else review.blockers.push(`${course.code}: ${where} ${url} ${problem}`);
  }
  if (curriculum) {
    flattenLessons(curriculum).forEach((item, index) => {
      for (const { where, url } of lessonUrls(item)) {
        const problem = urlProblem(url, origins);
        if (problem) review.blockers.push(`${course.code}: lesson ${index + 1} «${textOf(item.title)}» ${where} ${url} ${problem}`);
      }
    });
  }
  return review;
}

// ---------------------------------------------------------------------------
// The plan (pure)
// ---------------------------------------------------------------------------

/**
 * One entry per source course, in the source's order: `create`, `check` (a draft of the same code
 * and name named by --resume — resumed or skipped once its curriculum is read), `skip`, or
 * `ignored` (not named by --only). A target draft is never taken over without --resume.
 */
export function planCourses({ sourceCourses, schoolCourseIds = new Set(), targetCourses, only = [], skip = [], resume = [] }) {
  const byCode = new Map(targetCourses.map((course) => [course.code, course]));
  return sourceCourses.map((source) => {
    const entry = { code: source.code, source, target: byCode.get(source.code) ?? null };
    if (schoolCourseIds.has(source.id)) return { ...entry, action: 'skip', reason: 'the hidden course of a school subject (MOD-21)' };
    if (only.length > 0 && !only.includes(source.code)) return { ...entry, action: 'ignored' };
    if (skip.includes(source.code)) return { ...entry, action: 'skip', reason: 'named by --skip' };
    if (source.status !== 'published') return { ...entry, action: 'skip', reason: `not published (${source.status})` };
    if (!entry.target) return { ...entry, action: 'create' };
    const sameName = sameLocalized(entry.target.name, source.name);
    const other = sameName ? '' : ` as another course «${textOf(entry.target.name)}» — check that it is not the same one`;
    if (entry.target.status === 'draft') {
      if (!resume.includes(source.code)) return { ...entry, action: 'skip', reason: `exists on the target as a draft${other} — pass --resume ${source.code} if an earlier run of this tool created it` };
      if (!sameName) return { ...entry, action: 'skip', reason: `--resume ${source.code}: the target draft is another course «${textOf(entry.target.name)}» — left untouched` };
      return { ...entry, action: 'check' };
    }
    return { ...entry, action: 'skip', reason: `the code exists on the target (${entry.target.status})${other}` };
  });
}

/** Whether a draft of the same code and name is this tool's half-done copy (resumed) or something else (skipped). */
export function decideResume(sourceCurriculum, targetCurriculum) {
  if (curriculumIsEmpty(targetCurriculum)) return { action: 'resume', curriculum: 'write' };
  if (sameStructure(sourceCurriculum, targetCurriculum)) return { action: 'resume', curriculum: 'keep' };
  return { action: 'skip', reason: 'a draft of the same code and name exists with another curriculum — left untouched' };
}

/** Lines and shares of a plan in a comparable form. */
export function planTerms(plan) {
  return canonical({
    lines: plan.lines.map((line) => ({ description: textOf(line.description), amount: Number(line.amount) })),
    installments: plan.installments.map((share) => ({ percent: Number(share.percent), dueOffsetDays: Number(share.dueOffsetDays) })),
  });
}

/** API-141 body: the source plan's name, lines and shares; a course plan is bound to the target course. */
export function feePlanBody(plan, courseId = null) {
  const body = {
    name: localized(plan.name),
    lines: plan.lines.map((line) => ({ description: localized(line.description), amount: Number(line.amount) })),
    installments: plan.installments.map((share) => ({ percent: Number(share.percent), dueOffsetDays: Number(share.dueOffsetDays) })),
  };
  if (courseId) body.courseId = courseId;
  return body;
}

/**
 * The target plan that prices a copied course: an active plan of the same scope (general, or
 * the target course's own) and the same Arabic name — reused when its lines and shares are the
 * same, a conflict when they differ — else a new one to create.
 */
export function matchFeePlan(sourcePlan, targetPlans, targetCourseId) {
  const scoped = sourcePlan.course !== null && sourcePlan.course !== undefined;
  if (scoped && !targetCourseId) return { action: 'create', body: null };
  const candidates = targetPlans.filter(
    (plan) =>
      plan.isActive &&
      !plan.class &&
      (scoped ? plan.course?.id === targetCourseId : !plan.course) &&
      textOf(plan.name).trim() === textOf(sourcePlan.name).trim(),
  );
  const same = candidates.find((plan) => planTerms(plan) === planTerms(sourcePlan));
  if (same) return { action: 'reuse', plan: same };
  if (candidates.length > 0) return { action: 'conflict', reason: `the target has an active plan «${textOf(sourcePlan.name)}» with other amounts or installments` };
  return { action: 'create', body: feePlanBody(sourcePlan, scoped ? targetCourseId : null) };
}

/**
 * How a course's price is copied: `free`, `keep` (a resumed draft already priced), `reuse` /
 * `create` a target plan, or `draft` with the reason the course stays a draft. The tool only ever
 * CREATES plans on the target — it never changes one, and never sends `isActive` — so a course
 * whose source plan is inactive is left as a draft instead of mirroring that state.
 */
export function decidePricing({ course, sourcePlan, sourceCurrency, targetCurrency, targetPlans, targetCourseId = null, alreadyPriced = false }) {
  if (course.pricing !== 'paid') return { action: 'free' };
  if (alreadyPriced) return { action: 'keep' };
  if (sourceCurrency !== targetCurrency) return { action: 'draft', reason: `the source prices in ${sourceCurrency}, the target in ${targetCurrency} — the price is not copied` };
  if (!sourcePlan) return { action: 'draft', reason: 'its fee plan cannot be read on the source (fee_plans.manage or invoices.manage)' };
  if (sourcePlan.isActive === false) return { action: 'draft', reason: `source price plan «${textOf(sourcePlan.name)}» is inactive` };
  const match = matchFeePlan(sourcePlan, targetPlans, targetCourseId);
  if (match.action === 'conflict') return { action: 'draft', reason: match.reason };
  return { ...match, sourcePlan };
}

/** The source classes a copied course gets: open to self-enrollment, open or running. */
export function selfServiceClasses(classes) {
  return classes.filter((klass) => klass.selfEnrollment === true && (klass.status === 'open' || klass.status === 'running'));
}

/** API-051 body of a mirrored class (no teacher, no notes, no schedule). */
export function classBody(klass, courseId) {
  const body = { courseId, code: klass.code, name: localized(klass.name), capacity: klass.capacity, selfEnrollment: true };
  if (klass.startsOn) body.startsOn = klass.startsOn;
  if (klass.endsOn) body.endsOn = klass.endsOn;
  return body;
}

/** The status actions that bring a new (planned) class to the source class's status. */
export function classActions(status) {
  return status === 'running' ? ['open', 'start'] : ['open'];
}

/** Which home page pictures to copy: a place with a source picture and no picture of the target's own. */
export function homeImagePlan(sourceImages, targetItems) {
  const custom = new Map(targetItems.map((item) => [item.key, item.custom === true]));
  return Object.entries(sourceImages ?? {})
    .filter(([, url]) => typeof url === 'string' && url.length > 0)
    .map(([key, url]) => (custom.get(key) ? { key, url, action: 'skip', reason: 'the target already shows its own picture there' } : { key, url, action: 'copy' }));
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

const RETRY_AFTER_CAP_SECONDS = 90;
const RATE_LIMIT_RETRIES = 5;
// A hosted API that sleeps when idle answers 502/503 for up to a minute while it wakes up: reads and
// the sign-in are retried after these waits (about 80 s in all); other writes never are (a gateway
// error does not say whether the write happened — the next run resumes instead).
const TRANSIENT_WAITS_SECONDS = [2, 5, 10, 15, 20, 30];
const TRANSIENT_STATUSES = new Set([502, 503, 504]);
const SESSION_PATHS = new Set(['/api/auth/login', '/api/auth/login/mfa']);

/** Seconds to wait from a 429's `Retry-After` / `Retry-After-<throttler>` headers (the largest), else null. */
export function retryAfterSeconds(headers, now = Date.now()) {
  let wait = null;
  for (const [name, value] of headers.entries()) {
    if (!name.toLowerCase().startsWith('retry-after')) continue;
    let seconds = Number(value);
    if (!Number.isFinite(seconds)) {
      const at = Date.parse(value);
      seconds = Number.isNaN(at) ? NaN : Math.ceil((at - now) / 1000);
    }
    if (Number.isFinite(seconds)) wait = Math.max(wait ?? 0, Math.max(0, seconds));
  }
  return wait;
}

function errorOf(status, json, method, path) {
  const message = Array.isArray(json?.message) ? json.message.join('; ') : json?.message;
  const { statusCode: _s, error: _e, code, message: _m, ...details } = json && typeof json === 'object' ? json : {};
  return new ApiError({ status, code, message, details, method, path });
}

/** The value of the `aca_refresh` cookie a response sets ('' when it clears it), or undefined. */
function refreshCookieOf(headers) {
  const cookies = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [];
  for (const cookie of cookies) {
    const match = /^aca_refresh=([^;]*)/.exec(cookie);
    if (match) return match[1];
  }
  return undefined;
}

/** How long one request may take, answer body included, before it counts as a 504. */
export const REQUEST_TIMEOUT_MS = 60_000;

function isTimeout(error) {
  return error?.name === 'TimeoutError' || error?.name === 'AbortError';
}

/** One academy API: a signed-in session, JSON requests, retries on 429 and on a gateway that is waking up. */
export class AcademyClient {
  constructor({ origin, label, fetch = globalThis.fetch, sleep = (ms) => new Promise((done) => setTimeout(done, ms)), log = () => {}, timeoutMs = REQUEST_TIMEOUT_MS }) {
    this.origin = origin;
    this.label = label;
    this.fetchImpl = fetch;
    this.sleep = sleep;
    this.log = log;
    this.timeoutMs = timeoutMs;
    this.token = null;
    this.cookie = null;
    this.user = null;
    this.credentials = null;
    /** True once a write (anything but a GET or a sign-in) was sent: from then on a stop is an error, not a refusal. */
    this.wrote = false;
  }

  /** fetch() with the timeout, the whole body read: `{ status, ok, headers, text }`. A timeout throws a TimeoutError. */
  async exchange(url, init) {
    const response = await this.fetchImpl(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(this.timeoutMs) });
    const text = await response.text();
    return { status: response.status, ok: response.ok, headers: response.headers, text };
  }

  async send(method, path, { body, raw, contentType, auth = true, retryTransient = method === 'GET' || method === 'PUT' } = {}) {
    let rateLimited = 0;
    let transient = 0;
    let renewed = false;
    const retryLater = async (why) => {
      transient += 1;
      this.log(`  … ${this.label}: ${method} ${path} ${why}, retrying`);
      await this.sleep(TRANSIENT_WAITS_SECONDS[transient - 1] * 1000);
    };
    for (;;) {
      const headers = { accept: 'application/json' };
      let payload;
      if (raw !== undefined) {
        payload = raw;
        headers['content-type'] = contentType;
      } else if (body !== undefined) {
        payload = JSON.stringify(body);
        headers['content-type'] = 'application/json';
      }
      if (auth && this.token) headers.authorization = `Bearer ${this.token}`;
      if (method !== 'GET' && !SESSION_PATHS.has(path)) this.wrote = true;
      let response;
      try {
        // No Origin header: a non-browser client passes OriginGuard. Redirects are not followed (a POST would turn into a GET).
        response = await this.exchange(this.origin + path, { method, headers, body: payload });
      } catch (error) {
        const canRetry = retryTransient && transient < TRANSIENT_WAITS_SECONDS.length;
        if (isTimeout(error)) {
          // No answer in time counts like a 504: retried for reads, an error for other writes (it may have happened).
          if (canRetry) {
            await retryLater(`got no answer within ${this.timeoutMs / 1000} s`);
            continue;
          }
          throw new ApiError({ status: 504, code: 'timeout', message: `no answer within ${this.timeoutMs / 1000} s`, method, path });
        }
        if (canRetry) {
          await retryLater(`failed (${error?.cause?.code ?? error?.message ?? 'network error'})`);
          continue;
        }
        throw new Error(`${this.label}: ${method} ${path} failed: ${error?.cause?.code ?? error?.message ?? error}`);
      }
      if (response.status === 429 && rateLimited < RATE_LIMIT_RETRIES) {
        const seconds = retryAfterSeconds(response.headers) ?? 5 * (rateLimited + 1);
        if (seconds > RETRY_AFTER_CAP_SECONDS) throw new ApiError({ status: 429, code: 'rate_limited', message: `retry after ${seconds} s`, method, path });
        rateLimited += 1;
        this.log(`  … ${this.label}: rate limited, waiting ${seconds} s`);
        await this.sleep(seconds * 1000);
        continue;
      }
      if (TRANSIENT_STATUSES.has(response.status) && retryTransient && transient < TRANSIENT_WAITS_SECONDS.length) {
        await retryLater(`answered ${response.status}`);
        continue;
      }
      if (response.status >= 300 && response.status < 400) {
        throw new Refusal(`${this.label}: ${method} ${path} was redirected to ${response.headers.get('location') ?? '?'} — use the final origin`);
      }
      // The sign-in answers set the refresh cookie (API-006 renews the session with it; API-008 revokes it at the end).
      if (SESSION_PATHS.has(path) && response.ok) {
        const cookie = refreshCookieOf(response.headers);
        if (cookie !== undefined) this.cookie = cookie || null;
      }
      let json = null;
      if (response.text.length > 0) {
        try {
          json = JSON.parse(response.text);
        } catch {
          json = undefined;
        }
      }
      if (response.status === 401 && auth && !renewed && this.token) {
        renewed = true;
        await this.renew();
        continue;
      }
      if (!response.ok) throw errorOf(response.status, json, method, path);
      if (response.status === 204) return null;
      if (json === null || json === undefined) {
        throw new Refusal(
          `${this.label}: ${method} ${path} answered ${response.status} without JSON — is ${this.origin} the academy's own origin? ` +
            '(a local academy answers an empty page to any other host name: use http://localhost:<port>)',
        );
      }
      return json;
    }
  }

  get(path) {
    return this.send('GET', path);
  }

  /** Every item of a keyset-paginated list. */
  async getAll(path) {
    const items = [];
    let cursor = null;
    do {
      const separator = path.includes('?') ? '&' : '?';
      const page = await this.get(cursor ? `${path}${separator}cursor=${encodeURIComponent(cursor)}` : path);
      items.push(...page.items);
      cursor = page.nextCursor ?? null;
    } while (cursor);
    return items;
  }

  /** The API answers as an ArtiCode academy (not a platform API, not a static page). */
  async checkHealth() {
    let health;
    try {
      health = await this.send('GET', '/api/health', { auth: false });
    } catch (error) {
      if (error instanceof ApiError) throw new Refusal(`${this.label}: ${this.origin}/api/health answered ${error.status} — not an academy API`);
      throw error;
    }
    if (health?.service !== 'articode-academy-api') throw new Refusal(`${this.label}: ${this.origin} is not an ArtiCode academy API (service: ${health?.service ?? '?'})`);
    return health;
  }

  /** API-005 (+ API-211 when the account has two-step verification). */
  async signIn(identifier, password, askCode) {
    this.credentials = { identifier, password, askCode };
    let answer;
    try {
      answer = await this.send('POST', '/api/auth/login', { body: { identifier, password }, auth: false, retryTransient: true });
    } catch (error) {
      if (error instanceof ApiError && [400, 401, 403, 423].includes(error.status)) throw new Refusal(`${this.label}: sign-in refused (${error.code ?? error.status})`);
      // The sign-in throttle counts per (IP, e-mail) over 15 minutes: nothing was written yet, so it is a refusal.
      if (error instanceof ApiError && error.status === 429) throw new Refusal(`${this.label}: too many sign-ins for this account from this address — ${error.message.replace(/^.*: /, '')}; try again later`);
      throw error;
    }
    if (answer?.mfaRequired === true) answer = await this.finishMfa(answer.challenge, askCode);
    if (typeof answer?.accessToken !== 'string') throw new Refusal(`${this.label}: the sign-in answer carries no session`);
    this.token = answer.accessToken;
    this.user = answer.user;
    return answer.user;
  }

  async finishMfa(challenge, askCode) {
    if (!askCode) throw new Refusal(`${this.label}: the account has two-step verification — run in an interactive terminal to type its code`);
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const code = (await askCode(`${this.label}: 6-digit verification code: `)).replace(/\s+/g, '');
      try {
        return await this.send('POST', '/api/auth/login/mfa', { body: { challenge, code }, auth: false });
      } catch (error) {
        if (error instanceof ApiError && error.code === 'mfa_code_invalid' && attempt < 3) {
          this.log(`  ${this.label}: the code was not accepted, try again`);
          continue;
        }
        if (error instanceof ApiError) throw new Refusal(`${this.label}: two-step verification refused (${error.code ?? error.status})`);
        throw error;
      }
    }
    throw new Refusal(`${this.label}: two-step verification refused`);
  }

  /** A new access token: the refresh cookie first (API-006), else a new sign-in with the same credentials. */
  async renew() {
    if (this.cookie) {
      try {
        const response = await this.exchange(`${this.origin}/api/auth/refresh`, { method: 'POST', headers: { accept: 'application/json', cookie: `aca_refresh=${this.cookie}` } });
        const cookie = refreshCookieOf(response.headers);
        if (cookie !== undefined) this.cookie = cookie || null;
        let json = null;
        try {
          json = JSON.parse(response.text);
        } catch {
          json = null;
        }
        if (response.ok && typeof json?.accessToken === 'string') {
          this.token = json.accessToken;
          return;
        }
      } catch {
        // A refresh that times out or fails falls back to a new sign-in below.
      }
    }
    if (!this.credentials) throw new Refusal(`${this.label}: the session ended`);
    this.log(`  … ${this.label}: the session ended, signing in again`);
    this.token = null;
    const { identifier, password, askCode } = this.credentials;
    await this.signIn(identifier, password, askCode);
  }

  /** Revokes the session behind the refresh cookie (best effort). */
  async signOut() {
    if (!this.cookie) return;
    try {
      await this.exchange(`${this.origin}/api/auth/logout`, { method: 'POST', headers: { cookie: `aca_refresh=${this.cookie}` } });
    } catch {
      // The session dies on its own with its refresh token.
    }
    this.cookie = null;
    this.token = null;
  }
}

// ---------------------------------------------------------------------------
// Hidden prompt (the project's rule — backend/scripts/hidden-prompt.ts, KI-088)
// ---------------------------------------------------------------------------

const EARLY_INPUT_DRAIN_MS = 100;
const drained = new WeakSet();

/** Ctrl+C (or Ctrl+D on an empty line) at a prompt: the run ends with exit code 130. */
export class Interrupted extends Error {}

/**
 * Reads a secret without echo; the first prompt on a terminal drops what was typed before it.
 * Ctrl+C at the question or during that drain — or Ctrl+D on an empty line — rejects with
 * Interrupted after turning raw mode off again (the terminal echoes as before).
 */
export function promptHidden(question, { input = process.stdin, output = process.stderr } = {}) {
  const interrupted = () => {
    input.setRawMode?.(false);
    output.write('\n');
    return new Interrupted('interrupted at the prompt');
  };
  const ask = () =>
    new Promise((resolveAnswer, reject) => {
      let muted = false;
      let answered = false;
      const echo = new Writable({
        write(chunk, _encoding, callback) {
          if (!muted) output.write(chunk);
          callback();
        },
      });
      const rl = createInterface({ input, output: echo, terminal: true });
      // Ctrl+C: readline emits SIGINT on the interface (raw mode turns it into a key, not a signal).
      rl.on('SIGINT', () => rl.close());
      rl.on('close', () => {
        if (!answered) reject(interrupted());
      });
      rl.question(question, (answer) => {
        answered = true;
        rl.close();
        output.write('\n');
        resolveAnswer(answer);
      });
      muted = true;
    });
  if (input.isTTY !== true || drained.has(input)) return ask();
  drained.add(input);
  input.setRawMode?.(true);
  return new Promise((resolveDrain) => {
    let dropped = '';
    const drop = (chunk) => {
      dropped += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    };
    input.on('data', drop);
    input.resume();
    setTimeout(() => {
      input.removeListener('data', drop);
      input.pause();
      resolveDrain(dropped);
    }, EARLY_INPUT_DRAIN_MS);
  }).then((dropped) => {
    if (dropped.includes('\u0003') || dropped.includes('\u0004')) throw interrupted();
    if (/[^\r\n]/.test(dropped)) output.write('\nInput typed before the prompt was ignored. Type it now.\n');
    return ask();
  });
}

// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------

const PERMISSIONS = {
  courses: ['courses.read', 'courses.manage'],
  feePlans: 'fee_plans.manage',
  feePlanRead: ['fee_plans.manage', 'invoices.manage'],
  settings: 'academy.settings.manage',
  classes: ['classes.read', 'classes.manage'],
};

function lacks(user, keys) {
  return keys.filter((key) => !(user.permissions ?? []).includes(key));
}

function describeCourse(course, curriculum) {
  const size = curriculumSize(curriculum);
  const parts = [`${size.levels} level(s)`, `${size.lessons} lesson(s)`, `${size.withContent} with content or attachments`];
  if (size.unpublished) parts.push(`${size.unpublished} unpublished`);
  const price = course.pricing === 'paid' ? `paid ${course.enrollmentFeePlan?.total ?? '?'} ${course.enrollmentFeePlan?.currency ?? ''}`.trim() : 'free';
  return `«${textOf(course.name)}» — ${parts.join(', ')}; ${price}`;
}

/** A refusal (or an error) after something was written on the target: exit 1, never 2 ("nothing written"). */
export class StoppedAfterWrites extends Error {}

export const HOME_IMAGES_WARNING =
  "--with-home-images: a target from CH-0412 on keeps the pictures in its database (media_files); an older target keeps them as files " +
  'on its disk (MEDIA_STORAGE_DIR), and without a persistent disk there (e.g. a Render web service) it loses them at its next deploy';

/**
 * Reads both academies, prints the plan and, with `options.apply`, copies. Returns the exit code.
 * A Refusal thrown before any write is exit 2; once something was written on the target, a stop is
 * a StoppedAfterWrites (exit 1). `deps`: { fetch, sleep, out(line), env, stdin, prompt }.
 */
export async function run(options, deps = {}) {
  const out = deps.out ?? ((line) => console.log(line));
  const env = deps.env ?? process.env;
  const stdin = deps.stdin ?? process.stdin;
  const prompt = deps.prompt ?? ((question) => promptHidden(question, { input: stdin }));
  const counts = { created: 0, resumed: 0, skipped: 0, failed: 0, warnings: 0 };
  const warn = (message) => {
    counts.warnings += 1;
    out(`  ! ${message}`);
  };
  const origins = { sourceOrigin: options.from, targetOrigin: options.to };
  const resume = options.resume ?? [];
  const source = new AcademyClient({ origin: options.from, label: 'source', fetch: deps.fetch, sleep: deps.sleep, log: out });
  const target = new AcademyClient({ origin: options.to, label: 'target', fetch: deps.fetch, sleep: deps.sleep, log: out });
  const interactive = stdin.isTTY === true;
  const askCode = interactive ? prompt : null;
  const passwordFor = async (client, variable, email) => {
    if (env[variable]) return env[variable];
    if (!interactive) throw new Refusal(`no password for the ${client.label} — set ${variable} or run in an interactive terminal`);
    const answer = await prompt(`${client.label} password for ${email} (${client.origin}): `);
    if (!answer) throw new Refusal(`no password for the ${client.label}`);
    return answer;
  };

  out(`${options.apply ? 'APPLY' : 'DRY RUN — nothing is written (add --apply to copy)'}: ${options.from} → ${options.to}`);
  await source.checkHealth();
  await target.checkHealth();

  try {
    const sourceUser = await source.signIn(options.fromEmail, await passwordFor(source, 'SOURCE_ADMIN_PASSWORD', options.fromEmail), askCode);
    const targetUser = await target.signIn(options.toEmail, await passwordFor(target, 'TARGET_ADMIN_PASSWORD', options.toEmail), askCode);
    out('signed in to both academies');

    // --- permissions (before any read that needs them, and before any write) ----------------
    const needs = [
      [sourceUser, 'source', PERMISSIONS.courses, ''],
      [targetUser, 'target', PERMISSIONS.courses, ''],
    ];
    if (options.openCatalog || options.withHomeImages) needs.push([targetUser, 'target', [PERMISSIONS.settings], ' for --open-catalog / --with-home-images']);
    if (options.withClasses) needs.push([sourceUser, 'source', PERMISSIONS.classes, ' for --with-classes'], [targetUser, 'target', PERMISSIONS.classes, ' for --with-classes']);
    for (const [user, side, keys, why] of needs) {
      const gap = lacks(user, keys);
      if (gap.length > 0) throw new Refusal(`${side}: the account lacks ${gap.join(', ')}${why}`);
    }

    // --- read ------------------------------------------------------------------------------
    const sourceAcademy = await source.get('/api/academy');
    const targetAcademy = await target.get('/api/academy');
    // Two origins of ONE academy (a frontend host and a backend host, a proxy and its API) carry the same id.
    if (sourceAcademy.id === targetAcademy.id) throw new Refusal(`the source and the target are the same academy (academy id ${targetAcademy.id}) — nothing to copy`);
    out(`source «${textOf(sourceAcademy.name)}» (${sourceAcademy.currency}) → target «${textOf(targetAcademy.name)}» (${targetAcademy.currency})`);
    const sourceCourses = await source.getAll('/api/courses?limit=100&sort=position');
    // MOD-21: GET /api/courses already leaves out the hidden courses of the school subjects; the
    // school classes name those courses again, as a second guard (an older API refuses the filter: 400).
    const schoolCourseIds = new Set();
    try {
      for (const klass of await source.getAll('/api/classes?school=only&limit=100')) schoolCourseIds.add(klass.course.id);
    } catch (error) {
      if (!(error instanceof ApiError) || (error.status !== 400 && error.status !== 403)) throw error;
    }
    const targetCourses = await target.getAll('/api/courses?limit=100&sort=code');
    for (const code of options.only) if (!sourceCourses.some((course) => course.code === code)) warn(`--only ${code}: no such course on the source`);

    const entries = planCourses({ sourceCourses, schoolCourseIds, targetCourses, only: options.only, skip: options.skip, resume });
    for (const code of resume) {
      const entry = entries.find((item) => item.code === code);
      if (!entry) warn(`--resume ${code}: no such course on the source`);
      else if (!entry.target) warn(`--resume ${code}: the target has no course ${code} — it is created as usual`);
      else if (entry.target.status !== 'draft') warn(`--resume ${code}: the target course is ${entry.target.status}, not a draft — not touched`);
    }
    for (const entry of entries) {
      if (entry.action !== 'create' && entry.action !== 'check') continue;
      entry.sourceCurriculum = await source.get(`/api/courses/${entry.source.id}/curriculum`);
      if (entry.action === 'check') {
        entry.targetCurriculum = await target.get(`/api/courses/${entry.target.id}/curriculum`);
        const decision = decideResume(entry.sourceCurriculum, entry.targetCurriculum);
        entry.action = decision.action;
        entry.reason = decision.reason;
      }
    }
    const copying = entries.filter((entry) => entry.action === 'create' || entry.action === 'resume');
    const targetLevels = (await target.get('/api/levels')).items;
    const targetSubjects = (await target.get('/api/subjects')).items;
    let sourcePlans = [];
    const targetPlans = [];
    if (copying.some((entry) => entry.source.pricing === 'paid')) {
      if (lacks(targetUser, [PERMISSIONS.feePlans]).length > 0) throw new Refusal(`target: the paid courses need ${PERMISSIONS.feePlans} to be priced`);
      if (lacks(sourceUser, PERMISSIONS.feePlanRead).length < PERMISSIONS.feePlanRead.length) sourcePlans = (await source.get('/api/fee-plans')).items;
      targetPlans.push(...(await target.get('/api/fee-plans')).items);
    }

    // --- the plan ----------------------------------------------------------------------------
    out('');
    out('plan:');
    const plannedPlans = [];
    const notSelected = entries.filter((entry) => entry.action === 'ignored').length;
    if (notSelected > 0) out(`  (${notSelected} course(s) not named by --only)`);
    for (const entry of entries) {
      if (entry.action === 'ignored') continue;
      if (entry.action === 'skip') {
        counts.skipped += 1;
        out(`  skip    ${entry.code} — ${entry.reason}`);
        continue;
      }
      const course = entry.source;
      const resumeNote = entry.action === 'resume' ? ` [--resume: finishes the target draft; its curriculum is ${curriculumIsEmpty(entry.targetCurriculum) ? 'empty' : 'already there'}]` : '';
      out(`  ${entry.action.padEnd(7)} ${entry.code} ${describeCourse(course, entry.sourceCurriculum)}${resumeNote}`);
      const draftBecause = [];
      // Catalog level and school subject: the target's own of the same code (an active subject of the same name), else none.
      const mapped = resolveLevelAndSubject(course, targetLevels, targetSubjects);
      entry.levelId = mapped.levelId;
      entry.subjectId = mapped.subjectId;
      for (const message of mapped.warnings) warn(message);
      // URLs: a bad cover is dropped; a bad material or lesson URL keeps the course a draft.
      entry.urls = reviewCourseUrls(course, entry.sourceCurriculum, origins);
      if (entry.urls.coverWarning) warn(entry.urls.coverWarning);
      for (const blocker of entry.urls.blockers) warn(blocker);
      if (entry.urls.blockers.length > 0) draftBecause.push(`${entry.urls.blockers.length} URL(s) above would break on the target`);
      // The price: only ever a plan reused or CREATED on the target, never one changed.
      const sourcePlan = sourcePlans.find((plan) => plan.id === course.enrollmentFeePlan?.id) ?? null;
      entry.pricing = decidePricing({
        course,
        sourcePlan,
        sourceCurrency: sourceAcademy.currency,
        targetCurrency: targetAcademy.currency,
        targetPlans: [...targetPlans, ...plannedPlans],
        targetCourseId: entry.action === 'resume' ? entry.target.id : null,
        alreadyPriced: entry.action === 'resume' && Boolean(entry.target.enrollmentFeePlan),
      });
      if (entry.pricing.action === 'keep') out(`          price: the draft is already priced («${textOf(entry.target.enrollmentFeePlan.name)}»)`);
      else if (entry.pricing.action === 'draft') draftBecause.push(entry.pricing.reason);
      else if (entry.pricing.action === 'reuse' || entry.pricing.action === 'create') {
        if (entry.pricing.action === 'create' && !sourcePlan.course) plannedPlans.push({ ...sourcePlan, course: null, class: null, planned: true });
        const how = entry.pricing.action === 'create' ? 'to create' : entry.pricing.plan.planned ? 'created for an earlier course of this run' : 'already on the target';
        out(`          price: ${sourcePlan.total} ${sourceAcademy.currency}, fee plan «${textOf(sourcePlan.name)}» ${sourcePlan.course ? '(of this course) ' : ''}${how}`);
      }
      entry.keepDraft = draftBecause.length > 0;
      for (const reason of draftBecause) warn(`${course.code}: ${reason} — left as a DRAFT on the target`);
      if (options.withClasses) {
        entry.classes = selfServiceClasses(await source.getAll(`/api/classes?courseId=${course.id}&limit=100&school=exclude`));
        for (const klass of entry.classes) {
          const existing = (await target.getAll(`/api/classes?q=${encodeURIComponent(klass.code)}&limit=100`)).find((item) => item.code === klass.code);
          klass.exists = Boolean(existing);
          out(`          class ${klass.code} (capacity ${klass.capacity}, self-enrollment, ${klass.status}) — ${existing ? 'its code exists on the target: skipped' : entry.keepDraft ? 'not created while the course stays a draft' : 'to create'}`);
        }
      }
    }

    const catalogOpen = targetAcademy.settings?.catalog?.publicBrowsing === true;
    if (options.openCatalog) out(`  catalog: ${catalogOpen ? 'already open to visitors' : 'to open to visitors'}`);
    else if (!catalogOpen) warn('the target catalog is closed to visitors (settings.catalog.publicBrowsing) — its /home shows no programs; add --open-catalog or switch it on in the settings');
    let homeImages = [];
    if (options.withHomeImages) {
      warn(HOME_IMAGES_WARNING);
      const publicSource = await source.send('GET', '/api/academy/public', { auth: false });
      homeImages = homeImagePlan(publicSource.homepageImages, (await target.get('/api/academy/homepage-images')).items);
      if (homeImages.length === 0) out('  home pictures: the source has none of its own');
      for (const image of homeImages) out(`  home picture ${image.key}: ${image.action === 'copy' ? 'to copy' : `skipped — ${image.reason}`}`);
    }

    if (!options.apply) {
      const created = copying.filter((entry) => entry.action === 'create').length;
      out('');
      out(`summary (dry run): would create ${created}, resume ${copying.length - created}, skip ${counts.skipped}; warnings ${counts.warnings}`);
      return 0;
    }

    // --- apply -------------------------------------------------------------------------------
    out('');
    out('copying:');
    const classIssues = [];
    for (const entry of copying) {
      try {
        const done = await copyCourse(entry, { target, out, warn, targetPlans });
        counts[entry.action === 'create' ? 'created' : 'resumed'] += 1;
        if (done.published && options.withClasses) await copyClasses(entry, done.course, { target, out, warn, counts, classIssues });
      } catch (error) {
        if (error instanceof Refusal) throw error;
        counts.failed += 1;
        const next = entry.createdOnTarget || entry.action === 'resume' ? `it is a draft on the target now: run again with --resume ${entry.code} to finish it` : `run the tool again (if a draft of it appeared on the target, add --resume ${entry.code})`;
        out(`  x ${entry.code}: ${error.message} — ${next}`);
      }
    }
    if (options.openCatalog && !catalogOpen) {
      await target.send('PATCH', '/api/academy', { body: { settings: { catalog: { publicBrowsing: true } } } });
      out('  catalog: opened to visitors');
    }
    for (const image of homeImages.filter((item) => item.action === 'copy')) {
      try {
        await copyHomeImage(image, { source, target, out });
      } catch (error) {
        counts.failed += 1;
        out(`  x home picture ${image.key}: ${error.message}`);
      }
    }
    out('');
    if (classIssues.length > 0) {
      out('classes to finish by hand on the target (the next run skips their course):');
      for (const issue of classIssues) out(`  - ${issue}`);
    }
    out(`summary: created ${counts.created}, resumed ${counts.resumed}, skipped ${counts.skipped}, failed ${counts.failed}, warnings ${counts.warnings}`);
    return counts.failed > 0 ? 1 : 0;
  } catch (error) {
    if (error instanceof Refusal && target.wrote) {
      throw new StoppedAfterWrites(`stopped after writes — ${error.message}; run the tool again to finish (add --resume CODE for a course it left as a draft)`);
    }
    throw error;
  } finally {
    await source.signOut();
    await target.signOut();
  }
}

/** Copies (or resumes) one course; returns the target course and whether it was published. */
async function copyCourse(entry, { target, out, warn, targetPlans }) {
  const source = entry.source;
  const sourceCurriculum = entry.sourceCurriculum;
  let course;
  let targetCurriculum = null;
  if (entry.action === 'create') {
    course = await target.send('POST', '/api/courses', { body: createCourseBody(source, { levelId: entry.levelId, subjectId: entry.subjectId, dropCover: entry.urls.dropCover }) });
    entry.createdOnTarget = true;
    out(`  + ${source.code}: course created (draft)`);
  } else {
    course = entry.target;
    targetCurriculum = entry.targetCurriculum;
    out(`  ~ ${source.code}: resuming the target draft (--resume)`);
  }
  const resources = courseResources(source);
  if (resources.length > 0 && (course.resources ?? []).length === 0) {
    course = await target.send('PATCH', `/api/courses/${course.id}`, { body: { resources } });
    out(`    ${source.code}: ${resources.length} material(s)`);
  }
  if (!curriculumIsEmpty(sourceCurriculum) && (targetCurriculum === null || curriculumIsEmpty(targetCurriculum))) {
    targetCurriculum = await target.send('PUT', `/api/courses/${course.id}/curriculum`, { body: curriculumBody(sourceCurriculum) });
    const size = curriculumSize(sourceCurriculum);
    out(`    ${source.code}: curriculum — ${size.levels} level(s), ${size.lessons} lesson(s)`);
  }
  targetCurriculum ??= { sections: [], looseItems: [] };
  const lessons = flattenLessons(targetCurriculum);
  if (!sameStructure(sourceCurriculum, targetCurriculum)) throw new Error('the target curriculum does not match the source after the write');
  const writes = contentWrites(sourceCurriculum, targetCurriculum);
  for (const write of writes) await target.send('PUT', `/api/courses/${course.id}/curriculum/items/${lessons[write.index].id}/content`, { body: write.body });
  if (writes.length > 0) out(`    ${source.code}: content of ${writes.length} lesson(s)`);

  let keepDraft = entry.keepDraft;
  const pricing = entry.pricing;
  if ((pricing.action === 'reuse' || pricing.action === 'create') && !course.enrollmentFeePlan) {
    // Matched again with the course id: a course plan is bound to it. A plan is only ever reused or created.
    const match = matchFeePlan(pricing.sourcePlan, targetPlans, course.id);
    let plan = null;
    if (match.action === 'reuse') plan = match.plan;
    else if (match.action === 'conflict') {
      warn(`${source.code}: ${match.reason} — left as a DRAFT on the target`);
      keepDraft = true;
    } else {
      plan = await target.send('POST', '/api/fee-plans', { body: match.body });
      targetPlans.push(plan);
      out(`    ${source.code}: fee plan «${textOf(plan.name)}» created (${plan.total})`);
    }
    if (plan) {
      course = await target.send('PATCH', `/api/courses/${course.id}`, { body: { enrollmentFeePlanId: plan.id } });
      out(`    ${source.code}: priced with «${textOf(plan.name)}»`);
    }
  }
  if (keepDraft) {
    out(`    ${source.code}: left as a DRAFT (see the warnings above)`);
    return { course, published: false };
  }
  if (course.status !== 'published') course = await target.send('POST', `/api/courses/${course.id}/status`, { body: { action: 'publish' } });
  out(`    ${source.code}: published`);
  return { course, published: true };
}

/** One class per source class open to self-enrollment; what could not be finished is listed for the operator. */
async function copyClasses(entry, course, { target, out, warn, counts, classIssues }) {
  for (const klass of entry.classes ?? []) {
    if (klass.exists) continue;
    let created;
    try {
      created = await target.send('POST', '/api/classes', { body: classBody(klass, course.id) });
    } catch (error) {
      if (error instanceof Refusal) throw error;
      counts.failed += 1;
      out(`  x ${entry.code}: class ${klass.code} not created: ${error.message}`);
      classIssues.push(`${klass.code} (course ${entry.code}): NOT created — create it by hand (${error.message})`);
      continue;
    }
    let status = 'planned';
    try {
      for (const action of classActions(klass.status)) {
        await target.send('POST', `/api/classes/${created.id}/status`, { body: { action } });
        status = action === 'open' ? 'open' : 'running';
      }
      out(`    ${entry.code}: class ${klass.code} created and ${status === 'running' ? 'started' : 'opened'} (self-enrollment, no teacher)`);
    } catch (error) {
      if (error instanceof Refusal) throw error;
      warn(`${entry.code}: class ${klass.code} created but left ${status}: ${error.message}`);
      classIssues.push(`${klass.code} (course ${entry.code}): left ${status} — ${klass.status === 'running' ? 'open and start' : 'open'} it by hand`);
    }
  }
}

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const IMAGE_MAX_BYTES = 5 * 1024 * 1024;

async function copyHomeImage(image, { source, target, out }) {
  const url = new URL(image.url, source.origin);
  if (url.origin !== source.origin) throw new Error(`${image.url} is not served by the source academy — not copied`);
  const response = await source.fetchImpl(url.href, { redirect: 'manual', signal: AbortSignal.timeout(source.timeoutMs) });
  if (!response.ok) throw new Error(`the source answered ${response.status} for ${url.pathname}`);
  const type = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (!IMAGE_TYPES.has(type)) throw new Error(`the source picture is ${type || 'of no type'}, not png/jpeg/webp`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length === 0 || bytes.length > IMAGE_MAX_BYTES) throw new Error(`the source picture is ${bytes.length} bytes`);
  await target.send('PUT', `/api/academy/homepage-images/${image.key}`, { raw: bytes, contentType: type });
  out(`  home picture ${image.key}: copied (${type}, ${bytes.length} bytes)`);
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

function isMain() {
  if (!process.argv[1]) return false;
  const self = resolve(fileURLToPath(import.meta.url));
  const invoked = resolve(process.argv[1]);
  return process.platform === 'win32' ? self.toLowerCase() === invoked.toLowerCase() : self === invoked;
}

export async function main(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(`copy-academy-content: ${error.message}\n\n${USAGE}`);
    return 2;
  }
  if (options.help) {
    console.log(USAGE);
    return 0;
  }
  return exitCodeOf(() => run(options), (line) => console.error(line));
}

/** The exit code: the run's own (0/1); 2 a refusal, nothing written; 1 a stop after writes or an error; 130 Ctrl+C at a prompt. */
export async function exitCodeOf(work, report) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof Interrupted) {
      report('copy-academy-content: interrupted');
      return 130;
    }
    if (error instanceof Refusal) {
      report(`copy-academy-content: refused, nothing written — ${error.message}`);
      return 2;
    }
    report(`copy-academy-content: error — ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

if (isMain()) {
  // Global fetch and Headers.getSetCookie() need Node >= 22.
  if (Number(process.versions.node.split('.')[0]) < 22) {
    console.error('copy-academy-content: Node >= 22 is required');
    process.exitCode = 2;
  } else {
    // exitCode, never process.exit(): on Windows, exiting while fetch's sockets close aborts Node
    // (libuv assertion UV_HANDLE_CLOSING) and the exit code is lost. The idle sockets end on their own.
    main().then((code) => {
      process.exitCode = code;
    });
  }
}
