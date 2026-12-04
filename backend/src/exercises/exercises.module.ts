import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { ClassExercisesController, ExercisesController } from './exercises.controller.js';
import { ExercisesService } from './exercises.service.js';

/**
 * TSK-089 (local, provisional — roadmap §4u) — a lesson's elements (text, image, video, audio, PDF) and interactive
 * exercises built on the question banks: the authors' routes (API-377..379) and a class's results (API-381). The
 * learner's lesson (API-231) and attempts (API-380) live in MyLearningService and read exercises.read.ts; grading is
 * the ONE engine of questions/question-engine.ts, shared with the online exams. PrismaModule is global.
 */
@Module({
  imports: [AuditModule],
  controllers: [ExercisesController, ClassExercisesController],
  providers: [ExercisesService],
})
export class ExercisesModule {}
