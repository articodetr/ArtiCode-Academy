// TSK-089 (local, provisional — roadmap §4u): the contracts of a lesson's elements and exercises — the author's list and
// its replacement (API-377/378), the author's check of an answer (API-379), the learner's element (in API-231 and the
// answer of API-380) and the results of a class (API-381).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDefined, IsIn, IsInt, IsObject, IsOptional, IsUUID, Max, Min, ValidateIf, ValidateNested } from 'class-validator';
import type { LocalizedText } from '../authorization/localized-text.js';
import { IsDecimalNumber } from '../common/decimal-number.js';
import { EnrollmentStudentDto } from '../enrollments/enrollments.dto.js';
import { AttemptAnswerDto, AttemptItemDto, AttemptOptionDto } from '../exams/my-attempts.dto.js';
import { OptionTextDto, QuestionTextDto } from '../questions/questions.dto.js';
import { QUESTION_STATUSES, QUESTION_TYPES } from '../questions/questions.rules.js';
import type { QuestionStatusValue, QuestionTypeValue } from '../questions/questions.rules.js';
import { LocalizedTextDto } from '../roles/roles.dto.js';
import { EXERCISE_ATTEMPTS_MAX, EXERCISE_POINTS_LIMIT, EXERCISE_REVEALS, LESSON_BLOCK_KINDS, LESSON_BLOCKS_MAX } from './exercises.policy.js';
import type { ExerciseRevealValue, LessonBlockKindValue } from './exercises.policy.js';

/** Body numbers, booleans and objects are read raw: no implicit "2" → 2 or "yes" → true. */
function rawValue({ obj, key }: { obj: Record<string, unknown>; key: string }): unknown {
  return obj[key];
}

const CONTENT_DESCRIPTION =
  'A media element’s content, by kind — text `{ body }`; image `{ url, alt? }`; video `{ provider: file|youtube|vimeo, url, durationSeconds?, captions? }`; ' +
  'audio `{ url, durationSeconds }`; pdf `{ url }`. https URLs only, linked at their own host (never uploaded). Refused for an exercise.';

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

export class LessonBlockInputDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'An element of this lesson to keep; absent = a new element' })
  @ValidateIf((dto: LessonBlockInputDto) => dto.id !== undefined)
  @IsUUID('all')
  id?: string;

  @ApiProperty({ enum: LESSON_BLOCK_KINDS })
  @IsIn(LESSON_BLOCK_KINDS)
  kind: LessonBlockKindValue;

  @ApiPropertyOptional({ type: LocalizedTextDto, nullable: true, description: 'A heading such as «أسئلة المراجعة»; absent or null = none' })
  @IsOptional()
  @ValidateIf((_dto, value) => value !== null)
  @IsObject({ message: 'title must be an object { ar, en?, tr? } or null' })
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  title?: LocalizedTextDto | null;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true, nullable: true, description: CONTENT_DESCRIPTION })
  @IsOptional()
  @Transform(rawValue)
  @ValidateIf((_dto, value) => value !== null)
  @IsObject({ message: 'content must be an object or null' })
  content?: Record<string, unknown> | null;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true, description: 'An exercise’s bank question; a new link needs a `ready` question of a bank the caller sees' })
  @IsOptional()
  @ValidateIf((_dto, value) => value !== null)
  @IsUUID('all')
  questionId?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true, minimum: 0.01, maximum: EXERCISE_POINTS_LIMIT, description: 'An exercise’s points (two decimals); absent or null = the question’s own points' })
  @IsOptional()
  @Transform(rawValue)
  @ValidateIf((_dto, value) => value !== null)
  @IsDecimalNumber(2)
  @Min(0.01)
  @Max(EXERCISE_POINTS_LIMIT)
  points?: number | null;

  @ApiPropertyOptional({ default: false, description: 'An exercise only: a required exercise must be done before the lesson completes' })
  @ValidateIf((dto: LessonBlockInputDto) => dto.isRequired !== undefined)
  @Transform(rawValue)
  @IsBoolean()
  isRequired?: boolean;

  @ApiPropertyOptional({ type: 'integer', nullable: true, minimum: 1, maximum: EXERCISE_ATTEMPTS_MAX, description: 'An exercise only: 1..20 attempts; absent or null = unlimited' })
  @IsOptional()
  @Transform(rawValue)
  @ValidateIf((_dto, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(EXERCISE_ATTEMPTS_MAX)
  attemptsAllowed?: number | null;

  @ApiPropertyOptional({ enum: EXERCISE_REVEALS, default: 'after_done', description: 'An exercise only: when the answer and the explanation are shown — never, after any attempt, or once done' })
  @ValidateIf((dto: LessonBlockInputDto) => dto.revealAnswer !== undefined)
  @IsIn(EXERCISE_REVEALS)
  revealAnswer?: ExerciseRevealValue;
}

export class ReplaceLessonBlocksDto {
  @ApiProperty({ type: () => [LessonBlockInputDto], maxItems: LESSON_BLOCKS_MAX, description: 'The complete, ordered list of the lesson’s elements' })
  @IsDefined()
  @IsArray()
  @ArrayMaxSize(LESSON_BLOCKS_MAX)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => LessonBlockInputDto)
  blocks: LessonBlockInputDto[];
}

export class CheckExerciseDto {
  @ApiProperty({ format: 'uuid', description: 'A question of a bank the caller sees' })
  @IsUUID('all')
  questionId: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'One answer: `{ optionId }`, `{ value }`, `{ text }`, `{ order: [itemKey…] }` or `{ pairs: { itemKey: matchKey } }` — the keys of `presented`',
  })
  @Transform(rawValue)
  @IsDefined()
  @IsObject()
  response: Record<string, unknown>;
}

export class ExerciseAttemptDto {
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'One answer: `{ optionId }`, `{ value }`, `{ text }`, `{ order: [itemKey…] }` or `{ pairs: { itemKey: matchKey } }`',
  })
  @Transform(rawValue)
  @IsDefined()
  @IsObject()
  response: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

/** A question as a learner may see it — no key (the engine's PresentedQuestion). */
export class PresentedQuestionDto {
  @ApiProperty({ enum: QUESTION_TYPES })
  type: QuestionTypeValue;

  @ApiProperty({ type: () => QuestionTextDto })
  prompt: LocalizedText;

  @ApiProperty({ type: String, nullable: true })
  imageUrl: string | null;

  @ApiProperty({ type: [AttemptOptionDto], description: '`single_choice` only, without the key' })
  options: AttemptOptionDto[];

  @ApiProperty({ type: [AttemptItemDto], description: '`ordering`: the items shuffled; `matching`: the left sides shuffled' })
  items: AttemptItemDto[];

  @ApiProperty({ type: [AttemptItemDto], description: '`matching`: the right sides shuffled' })
  matches: AttemptItemDto[];
}

/** The key of a question and its explanation, once the rule allows it. */
export class ExerciseKeyDto {
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  correctOptionId: string | null;

  @ApiProperty({ type: Boolean, nullable: true })
  correctAnswer: boolean | null;

  @ApiProperty({ type: [OptionTextDto], nullable: true, description: '`fill_blank`: the accepted answers' })
  acceptedAnswers: LocalizedText[] | null;

  @ApiProperty({ type: [String], nullable: true, description: '`ordering`: the item keys in their correct order' })
  correctOrder: string[] | null;

  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, nullable: true, description: '`matching`: item key → match key' })
  correctPairs: Record<string, string> | null;

  @ApiProperty({ type: () => QuestionTextDto, nullable: true })
  explanation: LocalizedText | null;
}

export class ExerciseCheckResultDto {
  @ApiProperty()
  isCorrect: boolean;

  @ApiProperty({ type: () => ExerciseKeyDto })
  key: ExerciseKeyDto;
}

export class AuthorQuestionOptionDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: () => OptionTextDto })
  text: LocalizedText;

  @ApiProperty()
  isCorrect: boolean;

  @ApiProperty({ type: () => OptionTextDto, nullable: true })
  matchText: LocalizedText | null;

  @ApiProperty({ type: String, nullable: true })
  imageUrl: string | null;
}

export class AuthorExerciseQuestionDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  bankId: string;

  @ApiProperty({ enum: QUESTION_TYPES })
  type: QuestionTypeValue;

  @ApiProperty({ enum: QUESTION_STATUSES })
  status: QuestionStatusValue;

  @ApiProperty({ type: () => QuestionTextDto })
  prompt: LocalizedText;

  @ApiProperty({ type: () => QuestionTextDto, nullable: true })
  explanation: LocalizedText | null;

  @ApiProperty({ type: String, nullable: true })
  imageUrl: string | null;

  @ApiProperty({ example: 1, description: 'The question’s own points in its bank' })
  points: number;

  @ApiProperty({ type: Boolean, nullable: true })
  correctAnswer: boolean | null;

  @ApiProperty({ type: [AuthorQuestionOptionDto] })
  options: AuthorQuestionOptionDto[];
}

export class AuthorExerciseDto {
  @ApiProperty({ format: 'uuid' })
  questionId: string;

  @ApiProperty({ example: 1 })
  points: number;

  @ApiProperty()
  isRequired: boolean;

  @ApiProperty({ type: 'integer', nullable: true, description: 'null = unlimited' })
  attemptsAllowed: number | null;

  @ApiProperty({ enum: EXERCISE_REVEALS })
  revealAnswer: ExerciseRevealValue;

  @ApiProperty({ example: 0, description: 'Attempts learners made — above zero, the exercise keeps its question and is not removed' })
  attemptCount: number;

  @ApiProperty({ type: () => AuthorExerciseQuestionDto, nullable: true, description: 'The current bank question with its key; null when the caller does not see its bank' })
  question: AuthorExerciseQuestionDto | null;

  @ApiProperty({ type: () => PresentedQuestionDto, description: 'The question as a learner sees it (for the preview and API-379)' })
  presented: PresentedQuestionDto;
}

export class AuthorBlockDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 0 })
  sortOrder: number;

  @ApiProperty({ enum: LESSON_BLOCK_KINDS })
  kind: LessonBlockKindValue;

  @ApiProperty({ type: () => LocalizedTextDto, nullable: true })
  title: LocalizedText | null;

  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true, description: 'A media element’s content; null for an exercise' })
  content: Record<string, unknown> | null;

  @ApiProperty({ type: () => AuthorExerciseDto, nullable: true })
  exercise: AuthorExerciseDto | null;

  @ApiProperty({ description: 'ISO 8601' })
  updatedAt: string;
}

export class LessonBlocksDto {
  @ApiProperty({ format: 'uuid' })
  itemId: string;

  @ApiProperty({ description: 'Whether the caller may change the elements (API-378)' })
  canManage: boolean;

  @ApiProperty({ type: [AuthorBlockDto] })
  blocks: AuthorBlockDto[];
}

// --- the learner -----------------------------------------------------------

export class LearnerExerciseAttemptDto {
  @ApiProperty({ example: 1 })
  attemptNo: number;

  @ApiProperty()
  isCorrect: boolean;

  @ApiProperty({ example: 1 })
  pointsAwarded: number;

  @ApiProperty({ type: () => AttemptAnswerDto })
  answer: AttemptAnswerDto;

  @ApiProperty({ description: 'ISO 8601' })
  at: string;
}

export class LearnerExerciseDto {
  @ApiProperty({ example: 1 })
  points: number;

  @ApiProperty()
  isRequired: boolean;

  @ApiProperty({ type: 'integer', nullable: true, description: 'null = unlimited' })
  attemptsAllowed: number | null;

  @ApiProperty({ example: 0 })
  attemptsUsed: number;

  @ApiProperty({ description: 'Answered correctly, or no attempt left' })
  done: boolean;

  @ApiProperty({ enum: EXERCISE_REVEALS })
  revealAnswer: ExerciseRevealValue;

  @ApiProperty({ type: () => PresentedQuestionDto })
  question: PresentedQuestionDto;

  @ApiProperty({ type: () => LearnerExerciseAttemptDto, nullable: true, description: 'The learner’s latest attempt' })
  lastAttempt: LearnerExerciseAttemptDto | null;

  @ApiProperty({ type: () => ExerciseKeyDto, nullable: true, description: 'The answer and the explanation, once the exercise’s rule allows it' })
  key: ExerciseKeyDto | null;
}

export class LearnerBlockDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: LESSON_BLOCK_KINDS })
  kind: LessonBlockKindValue;

  @ApiProperty({ type: () => LocalizedTextDto, nullable: true })
  title: LocalizedText | null;

  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true, description: 'A media element’s content; null for an exercise' })
  content: Record<string, unknown> | null;

  @ApiProperty({ type: () => LearnerExerciseDto, nullable: true })
  exercise: LearnerExerciseDto | null;
}

export class ExerciseAttemptOutcomeDto {
  @ApiProperty({ example: 2 })
  attemptNo: number;

  @ApiProperty()
  isCorrect: boolean;

  @ApiProperty({ example: 1 })
  pointsAwarded: number;

  @ApiProperty({ example: 1 })
  maxPoints: number;
}

// --- a class's results -----------------------------------------------------

export class ClassExerciseLessonDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: () => LocalizedTextDto })
  title: LocalizedText;
}

export class ClassExerciseDto {
  @ApiProperty({ format: 'uuid' })
  blockId: string;

  @ApiProperty({ type: () => ClassExerciseLessonDto })
  lesson: ClassExerciseLessonDto;

  @ApiProperty({ type: () => LocalizedTextDto, nullable: true })
  title: LocalizedText | null;

  @ApiProperty({ enum: QUESTION_TYPES })
  questionType: QuestionTypeValue;

  @ApiProperty({ type: () => QuestionTextDto })
  prompt: LocalizedText;

  @ApiProperty({ example: 1 })
  points: number;

  @ApiProperty()
  isRequired: boolean;

  @ApiProperty({ example: 12, description: 'Students of the class who answered it at least once' })
  attempted: number;

  @ApiProperty({ example: 9, description: 'Students who answered it correctly' })
  correct: number;

  @ApiProperty({ type: 'integer', nullable: true, example: 75, description: 'correct ÷ attempted, floored; null when nobody answered' })
  passRate: number | null;

  @ApiProperty({ example: 17, description: 'Every attempt of the class’s students' })
  attempts: number;
}

export class ClassExerciseStudentDto {
  @ApiProperty({ format: 'uuid' })
  enrollmentId: string;

  @ApiProperty({ type: () => EnrollmentStudentDto })
  student: EnrollmentStudentDto;

  @ApiProperty({ example: 4, description: 'Exercises answered at least once' })
  answered: number;

  @ApiProperty({ example: 3, description: 'Exercises answered correctly' })
  correct: number;

  @ApiProperty({ example: 3, description: 'The points of the correct answers' })
  points: number;

  @ApiProperty({ example: 5, description: 'The points of every exercise of the course’s published lessons' })
  maxPoints: number;

  @ApiProperty({ example: 1, description: 'Required exercises not done yet' })
  pendingRequired: number;
}

export class ClassExerciseResultsDto {
  @ApiProperty({ format: 'uuid' })
  classId: string;

  @ApiProperty({ type: [ClassExerciseDto], description: 'Every exercise of the course’s published lessons, in curriculum order' })
  exercises: ClassExerciseDto[];

  @ApiProperty({ type: [ClassExerciseStudentDto], description: 'One row per active or completed enrollment' })
  students: ClassExerciseStudentDto[];
}
