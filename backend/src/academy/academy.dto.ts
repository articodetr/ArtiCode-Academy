import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsEmail, IsIn, IsObject, IsString, IsUrl, Matches, MaxLength, ValidateIf, ValidateNested } from 'class-validator';
import { LOCALES } from '../authorization/localized-text.js';
import type { LocaleCode, LocalizedText } from '../authorization/localized-text.js';
import { LocalizedTextDto } from '../roles/roles.dto.js';
import { E164_PATTERN, EMAIL_MAX_LENGTH, nullableIdentifierParam, nullableTextParam, trimParam } from '../users/users.validation.js';
import { CURRENCY_PATTERN, IsIanaTimeZone, TIME_ZONE_MAX_LENGTH, currencyParam } from './academy.validation.js';
import {
  MatchesSchema,
  publicBrowsingSchema,
  selfRegistrationEnabledSchema,
  ACADEMY_OFFERINGS,
  offeringKindSchema,
  serialPrefixSchema,
  videoCompletionPercentSchema,
  weekStartsOnSchema,
  workingDaysSchema,
} from './academy.settings.js';
import type { AcademyOffering, AcademySettings } from './academy.settings.js';
import { PublicHomepageImagesDto } from './homepage-images.dto.js';
import type { HomepageImageKey } from './homepage-images.settings.js';

/** Body values of the settings stay raw JSON: the implicit conversion must not turn "6" into 6. */
function rawValue({ obj, key }: { obj: Record<string, unknown>; key: string }): unknown {
  return obj[key];
}

/** `settings.scheduling` of a PATCH (MOD-02-T03, D-R20): per key, absent = unchanged, `null` = clear. */
export class SchedulingSettingsPatchDto {
  @ApiPropertyOptional({ type: 'integer', nullable: true, minimum: 0, maximum: 6, example: 6, description: 'First day of the week: 0 = Sunday … 6 = Saturday; null clears it' })
  @ValidateIf((dto: SchedulingSettingsPatchDto) => dto.weekStartsOn !== undefined && dto.weekStartsOn !== null)
  @Transform(rawValue)
  @MatchesSchema(weekStartsOnSchema, 'settings.scheduling.weekStartsOn must be an integer 0–6 (0 = Sunday) or null')
  weekStartsOn?: number | null;

  @ApiPropertyOptional({
    nullable: true,
    type: [Number],
    example: [0, 1, 2, 3, 4],
    description: '1–7 distinct weekdays (0 = Sunday … 6 = Saturday), stored in ascending order; null clears it',
  })
  @ValidateIf((dto: SchedulingSettingsPatchDto) => dto.workingDays !== undefined && dto.workingDays !== null)
  @Transform(rawValue)
  @MatchesSchema(workingDaysSchema, 'settings.scheduling.workingDays must be 1–7 distinct integers 0–6 (0 = Sunday) or null')
  workingDays?: number[] | null;
}

/** `settings.certificates` of a PATCH (MOD-10-T02, D-R51): absent = unchanged, `null` = clear (the default `CERT`). */
export class CertificatesSettingsPatchDto {
  @ApiPropertyOptional({ type: String, nullable: true, example: 'ACA', description: 'Prefix of the certificate serials PREFIX-YYYY-NNNNN: 2–10 upper-case letters or digits; null clears it (CERT)' })
  @ValidateIf((dto: CertificatesSettingsPatchDto) => dto.serialPrefix !== undefined && dto.serialPrefix !== null)
  @Transform(rawValue)
  @MatchesSchema(serialPrefixSchema, 'settings.certificates.serialPrefix must be 2–10 upper-case letters or digits, or null')
  serialPrefix?: string | null;
}

/** `settings.learning` of a PATCH (MOD-20, D-R134): absent = unchanged, `null` = clear (the default 90). */
export class LearningSettingsPatchDto {
  @ApiPropertyOptional({
    type: 'integer',
    nullable: true,
    minimum: 50,
    maximum: 100,
    example: 90,
    description: 'Share (%) of a media lesson’s authored duration a learner must have played to complete it by playback; null clears it (the default 90)',
  })
  @ValidateIf((dto: LearningSettingsPatchDto) => dto.videoCompletionPercent !== undefined && dto.videoCompletionPercent !== null)
  @Transform(rawValue)
  @MatchesSchema(videoCompletionPercentSchema, 'settings.learning.videoCompletionPercent must be an integer 50–100 or null')
  videoCompletionPercent?: number | null;
}

/** `settings.catalog` of a PATCH (MOD-20, D-R138): absent = unchanged, `null` = clear (off). */
export class CatalogSettingsPatchDto {
  @ApiPropertyOptional({
    type: Boolean,
    nullable: true,
    example: true,
    description: 'true = visitors who are not signed in may browse the published courses (API-236/237); a JSON boolean; null clears it (off)',
  })
  @ValidateIf((dto: CatalogSettingsPatchDto) => dto.publicBrowsing !== undefined && dto.publicBrowsing !== null)
  @Transform(rawValue)
  @MatchesSchema(publicBrowsingSchema, 'settings.catalog.publicBrowsing must be a JSON boolean or null')
  publicBrowsing?: boolean | null;
}

/** `settings.selfRegistration` of a PATCH (PORTAL-03, #207): absent = unchanged, `null` = clear (off). */
export class SelfRegistrationSettingsPatchDto {
  @ApiPropertyOptional({
    type: Boolean,
    nullable: true,
    example: false,
    description: 'true = visitors may create their own student account, once the server can also send the confirmation e-mail; a JSON boolean; null clears it (off)',
  })
  @ValidateIf((dto: SelfRegistrationSettingsPatchDto) => dto.enabled !== undefined && dto.enabled !== null)
  @Transform(rawValue)
  @MatchesSchema(selfRegistrationEnabledSchema, 'settings.selfRegistration.enabled must be a JSON boolean or null')
  enabled?: boolean | null;
}

/** `settings.offering` of a PATCH (UX-02, D-R214): absent = unchanged, `null` = clear (both). */
export class OfferingSettingsPatchDto {
  @ApiPropertyOptional({
    enum: ACADEMY_OFFERINGS,
    nullable: true,
    example: 'school',
    description: 'What the academy offers: `school`, `courses` or `both` — the interface leaves the other side out of its menus and home pages; null clears it (both)',
  })
  @ValidateIf((dto: OfferingSettingsPatchDto) => dto.kind !== undefined && dto.kind !== null)
  @Transform(rawValue)
  @MatchesSchema(offeringKindSchema, 'settings.offering.kind must be school, courses, both or null')
  kind?: AcademyOffering | null;
}

/** `settings` of a PATCH: the known domains only (unknown keys are 400 through forbidNonWhitelisted). */
export class AcademySettingsPatchDto {
  @ApiPropertyOptional({ type: SchedulingSettingsPatchDto })
  @ValidateIf((dto: AcademySettingsPatchDto) => dto.scheduling !== undefined)
  @IsObject({ message: 'settings.scheduling must be an object' })
  @ValidateNested()
  @Type(() => SchedulingSettingsPatchDto)
  scheduling?: SchedulingSettingsPatchDto;

  @ApiPropertyOptional({ type: CertificatesSettingsPatchDto })
  @ValidateIf((dto: AcademySettingsPatchDto) => dto.certificates !== undefined)
  @IsObject({ message: 'settings.certificates must be an object' })
  @ValidateNested()
  @Type(() => CertificatesSettingsPatchDto)
  certificates?: CertificatesSettingsPatchDto;

  @ApiPropertyOptional({ type: LearningSettingsPatchDto })
  @ValidateIf((dto: AcademySettingsPatchDto) => dto.learning !== undefined)
  @IsObject({ message: 'settings.learning must be an object' })
  @ValidateNested()
  @Type(() => LearningSettingsPatchDto)
  learning?: LearningSettingsPatchDto;

  @ApiPropertyOptional({ type: CatalogSettingsPatchDto })
  @ValidateIf((dto: AcademySettingsPatchDto) => dto.catalog !== undefined)
  @IsObject({ message: 'settings.catalog must be an object' })
  @ValidateNested()
  @Type(() => CatalogSettingsPatchDto)
  catalog?: CatalogSettingsPatchDto;

  @ApiPropertyOptional({ type: SelfRegistrationSettingsPatchDto })
  @ValidateIf((dto: AcademySettingsPatchDto) => dto.selfRegistration !== undefined)
  @IsObject({ message: 'settings.selfRegistration must be an object' })
  @ValidateNested()
  @Type(() => SelfRegistrationSettingsPatchDto)
  selfRegistration?: SelfRegistrationSettingsPatchDto;

  @ApiPropertyOptional({ type: OfferingSettingsPatchDto })
  @ValidateIf((dto: AcademySettingsPatchDto) => dto.offering !== undefined)
  @IsObject({ message: 'settings.offering must be an object' })
  @ValidateNested()
  @Type(() => OfferingSettingsPatchDto)
  offering?: OfferingSettingsPatchDto;
}

/** Upper bound of the logo URL in a request (`logo_url` is unbounded text). */
export const LOGO_URL_MAX_LENGTH = 2048;

/**
 * PATCH semantics (D-R10, as API-018): an absent field is left alone, `null`
 * clears a nullable field (`logoUrl`, `contactEmail`, `contactPhone`), a value
 * replaces. `name`, `defaultLocale`, `timezone` and `currency` are NOT NULL in
 * the database and refuse `null` (ValidateIf runs the rules on every value but
 * `undefined`). `settings` (MOD-02-T03) is patched key by key. `slug` and
 * `platformAcademyId` are out of scope and rejected by the global
 * `forbidNonWhitelisted`, like unknown settings keys.
 */
export class UpdateAcademyDto {
  @ApiPropertyOptional({
    type: LocalizedTextDto,
    description: 'Localized name `{ ar, en?, tr? }` — replaces the whole object; `ar` required, a blank or null `en`/`tr` drops that locale',
  })
  @ValidateIf((dto: UpdateAcademyDto) => dto.name !== undefined)
  @IsObject({ message: 'name must be an object { ar, en?, tr? }' })
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  name?: LocalizedTextDto;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: LOGO_URL_MAX_LENGTH, example: 'https://cdn.example.com/academy/logo.png', description: 'Absolute http(s) URL; null clears it' })
  @ValidateIf((dto: UpdateAcademyDto) => dto.logoUrl !== undefined && dto.logoUrl !== null)
  @Transform(nullableTextParam)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true, require_tld: false }, { message: 'logoUrl must be an absolute http(s) URL' })
  @MaxLength(LOGO_URL_MAX_LENGTH)
  logoUrl?: string | null;

  @ApiPropertyOptional({ enum: LOCALES, description: 'Language of the academy (fallback for users without a preference); not nullable' })
  @ValidateIf((dto: UpdateAcademyDto) => dto.defaultLocale !== undefined)
  @IsIn(LOCALES)
  defaultLocale?: LocaleCode;

  @ApiPropertyOptional({ maxLength: TIME_ZONE_MAX_LENGTH, example: 'Asia/Riyadh', description: 'Canonical IANA time zone name (`Intl.supportedValuesOf("timeZone")`) or `UTC`; not nullable' })
  @ValidateIf((dto: UpdateAcademyDto) => dto.timezone !== undefined)
  @Transform(trimParam)
  @IsString()
  @MaxLength(TIME_ZONE_MAX_LENGTH)
  @IsIanaTimeZone()
  timezone?: string;

  @ApiPropertyOptional({ minLength: 3, maxLength: 3, example: 'SAR', description: 'ISO 4217 alphabetic code; trimmed and upper-cased; not nullable' })
  @ValidateIf((dto: UpdateAcademyDto) => dto.currency !== undefined)
  @Transform(currencyParam)
  @IsString()
  @Matches(CURRENCY_PATTERN, { message: 'currency must be an ISO 4217 code of three letters, e.g. SAR' })
  currency?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: EMAIL_MAX_LENGTH, example: 'info@academy.example', description: 'Trimmed and lower-cased; null clears it' })
  @ValidateIf((dto: UpdateAcademyDto) => dto.contactEmail !== undefined && dto.contactEmail !== null)
  @Transform(nullableIdentifierParam)
  @IsEmail({}, { message: 'contactEmail must be a valid e-mail address' })
  @MaxLength(EMAIL_MAX_LENGTH)
  contactEmail?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '+966500000000', description: 'E.164; null clears it' })
  @ValidateIf((dto: UpdateAcademyDto) => dto.contactPhone !== undefined && dto.contactPhone !== null)
  @Transform(nullableTextParam)
  @IsString()
  @Matches(E164_PATTERN, { message: 'contactPhone must be in E.164 form, e.g. +966500000000' })
  contactPhone?: string | null;

  @ApiPropertyOptional({ type: AcademySettingsPatchDto, description: 'Settings keys, PATCH semantics per key (MOD-02-T03); not nullable' })
  @ValidateIf((dto: UpdateAcademyDto) => dto.settings !== undefined)
  @IsObject({ message: 'settings must be an object' })
  @ValidateNested()
  @Type(() => AcademySettingsPatchDto)
  settings?: AcademySettingsPatchDto;
}

// ---------------------------------------------------------------------------
// Response
// ---------------------------------------------------------------------------

/**
 * The single academy row as every signed-in user may see it (D-R09). Not
 * exposed: `singleton` and `platformAcademyId` (platform-internal). `settings`
 * carries every known key since MOD-02-T03 (`null` = not set).
 */
export class AcademyDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'articode', description: 'Deployment identifier; read-only here' })
  slug: string;

  @ApiProperty({ type: () => LocalizedTextDto, description: 'Localized name `{ ar, en?, tr? }`', example: { ar: 'أكاديمية آرتي كود', en: 'ArtiCode Academy' } })
  name: LocalizedText;

  @ApiProperty({ type: String, nullable: true, description: 'Absolute URL of the logo' })
  logoUrl: string | null;

  @ApiProperty({ enum: LOCALES, example: 'ar' })
  defaultLocale: LocaleCode;

  @ApiProperty({ example: 'Asia/Riyadh', description: 'IANA time zone name' })
  timezone: string;

  @ApiProperty({ example: 'SAR', description: 'ISO 4217 code' })
  currency: string;

  @ApiProperty({ type: String, nullable: true })
  contactEmail: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'E.164' })
  contactPhone: string | null;

  @ApiProperty({ type: () => AcademySettingsDto, description: 'Every known settings key; null = not set (MOD-02-T03)' })
  settings: AcademySettings;

  @ApiProperty({ description: 'ISO 8601' })
  createdAt: string;

  @ApiProperty({ description: 'ISO 8601' })
  updatedAt: string;
}

/**
 * The public branding of the academy (API-205, MOD-02-T04): what the sign-in
 * page shows before anybody is authenticated. Exactly these eight keys — never
 * the id, slug, contact details, time zone, currency or the settings
 * themselves (`catalogPublic` — MOD-20, D-R138 —, `selfRegistration` —
 * PORTAL-03 — and `googleSignIn`/`googleSignUp` — PORTAL-04 — are the derived
 * flags, and `homepageImages` the public URLs of the home page's pictures,
 * nothing else about the files).
 */
export class AcademyPublicDto {
  @ApiProperty({ type: () => LocalizedTextDto, description: 'Localized name `{ ar, en?, tr? }` (only the locales stored)', example: { ar: 'أكاديمية آرتي كود', en: 'ArtiCode Academy' } })
  name: LocalizedText;

  @ApiProperty({ type: String, nullable: true, description: 'Absolute URL of the logo; null when none is set' })
  logoUrl: string | null;

  @ApiProperty({ enum: LOCALES, example: 'ar', description: 'Language of the academy — the sign-in page’s language before the user picks one' })
  defaultLocale: LocaleCode;

  @ApiProperty({
    type: Boolean,
    example: false,
    description: 'true when the academy lets visitors browse its published courses without signing in (`settings.catalog.publicBrowsing` — API-236/237, MOD-20)',
  })
  catalogPublic: boolean;

  @ApiProperty({
    type: () => PublicHomepageImagesDto,
    description:
      'The public home page /home: the root-relative URL of the academy’s own picture for each of the four places (GET /api/academy/media/:file), null = the built-in default',
  })
  homepageImages: Record<HomepageImageKey, string | null>;

  @ApiProperty({
    type: Boolean,
    example: false,
    description:
      'true when visitors may create their own student account: `settings.selfRegistration.enabled` is true (PORTAL-03/04 — the registration creates an active account and signs the visitor in at once; no mail transport needed)',
  })
  selfRegistration: boolean;

  @ApiProperty({
    type: Boolean,
    example: false,
    description:
      'true when Google sign-in is configured on this server (GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET — PORTAL-04): the sign-in page offers «Continue with Google»',
  })
  googleSignIn: boolean;

  @ApiProperty({
    type: Boolean,
    example: false,
    description:
      'true when Google sign-in may also create a new student account: `googleSignIn` AND `settings.selfRegistration.enabled` is true (PORTAL-04)',
  })
  googleSignUp: boolean;
}

export class SchedulingSettingsDto {
  @ApiProperty({ type: 'integer', nullable: true, minimum: 0, maximum: 6, example: 6, description: 'First day of the week: 0 = Sunday … 6 = Saturday' })
  weekStartsOn: number | null;

  @ApiProperty({ nullable: true, type: [Number], example: [0, 1, 2, 3, 4], description: 'Working days in ascending order (0 = Sunday … 6 = Saturday)' })
  workingDays: number[] | null;
}

export class CertificatesSettingsDto {
  @ApiProperty({ type: String, nullable: true, example: 'ACA', description: 'Prefix of the certificate serials; null = the default CERT' })
  serialPrefix: string | null;
}

export class LearningSettingsDto {
  @ApiProperty({ type: 'integer', nullable: true, minimum: 50, maximum: 100, example: 90, description: 'Playback share (%) that completes a media lesson; null = the default 90' })
  videoCompletionPercent: number | null;
}

export class CatalogSettingsDto {
  @ApiProperty({ type: Boolean, nullable: true, example: false, description: 'Visitors may browse the published courses without signing in; null = off' })
  publicBrowsing: boolean | null;
}

export class SelfRegistrationSettingsDto {
  @ApiProperty({ type: Boolean, nullable: true, example: false, description: 'The academy allows visitors to create their own student account; null = off (the `selfRegistration` flag of API-205)' })
  enabled: boolean | null;
}

export class OfferingSettingsDto {
  @ApiProperty({ enum: ACADEMY_OFFERINGS, nullable: true, example: null, description: 'What the academy offers (UX-02): school, courses or both; null = both' })
  kind: AcademyOffering | null;
}

export class AcademySettingsDto {
  @ApiProperty({ type: SchedulingSettingsDto })
  scheduling: SchedulingSettingsDto;

  @ApiProperty({ type: CertificatesSettingsDto })
  certificates: CertificatesSettingsDto;

  @ApiProperty({ type: LearningSettingsDto })
  learning: LearningSettingsDto;

  @ApiProperty({ type: CatalogSettingsDto })
  catalog: CatalogSettingsDto;

  @ApiProperty({ type: SelfRegistrationSettingsDto })
  selfRegistration: SelfRegistrationSettingsDto;

  @ApiProperty({ type: OfferingSettingsDto })
  offering: OfferingSettingsDto;
}
