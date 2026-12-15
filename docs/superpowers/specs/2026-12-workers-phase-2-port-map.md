# Workers Phase 2 — port map of the Nest routes (spec)

Read-only survey of `backend/src` (Mongoose 9.12.2, driver 7.8.0), 2026-12-15. This is the authority the Phase 2 plan (`docs/superpowers/plans/2026-12-15-workers-phase-2.md`) argues from: the Worker must reproduce this behaviour. File:line references are into `backend/src` unless stated.

Unverified: Mixed-field nulls and toJSON shape claims come from local Mongoose runs, not the live database — the plan's parity diff checks them against production.

## 0. Global behaviour every route inherits

- **Mounting** (`application.ts:46-47`): global prefix `api` (excluding `health`, `ready`); URI versioning `defaultVersion: [VERSION_NEUTRAL,'1']` → every route answers at `/api/x` and `/api/v1/x`. Express routing is case-insensitive and ignores a trailing slash.
- **Middleware order** (`application.ts:33-37`): edgeClientIp → securityMiddleware → compressionMiddleware → queryValidationMiddleware → global filter/pipe.
- **securityMiddleware** (`common/security.middleware.ts:6-43`): `X-Request-ID` reuse if `/^[\w-]{1,64}$/` else `randomUUID()`; headers `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Cache-Control: no-store`; production adds `Strict-Transport-Security: max-age=31536000; includeSubDomains`. App-version gate when `MIN_APP_VERSION` set and (header sent or `REQUIRE_APP_VERSION=true`), exempt `/api/config`, `/health`, `/ready`, `/api/health`, `/api/ready` → 426 `{statusCode:426, code:'APP_UPDATE_REQUIRED', message:'Update the app to continue.', minimumVersion, request_id}`. Every non-GET/OPTIONS: fire-and-forget `audit_logs` insert (already ported in Phase 1, `workers/api/src/audit.ts`).
- **Query allowlist** (`common/query-validation.middleware.ts:2-21`): skips OPTIONS; path normalised (`/api/v1`→`/api`, trailing slash stripped, lowercase). Non-GET: no query params at all. GET: only listed keys per exact path, each a single string. Failure: 400 `{statusCode:400, code:'INVALID_REQUEST', message:'Unknown or invalid query parameter', request_id}`. In scope: `/api/sync`: resource, since, cursor, limit · `/api/workouts`: limit, before, date, timezone · `/api/workouts/summary`: timezone · `/api/activity/state`: timezone · `/api/progress`: metric, limit, skip · `/api/leaderboard`: period · `/api/leaderboard/strength`: exerciseId, metric · `/api/leaderboard/photos`: ids · `/api/nutrition/foods/search`: q. Every other in-scope path accepts zero query params.
- **ValidationPipe** (`application.ts:37`): `{whitelist:true, forbidNonWhitelisted:true, transform:true}`; skipped for `@Body() body: unknown` (coach) and Object-typed `@Query()` (sync). class-transformer gives every declared DTO field as an own property (= `undefined`). `@IsOptional()` lets `null` through. `@ValidateNested()` without `@IsDefined()` lets a missing object through (PUT `/settings` `{}` and PUT `/activity/state` `{}` pass validation then TypeError → 500). Captured messages: `{"message":["values.property foo should not exist","values.threshold must be one of the following values: 30, 45, 60"],"error":"Bad Request","statusCode":400}`; `["property x should not exist","date must be a valid ISO 8601 date string","date must match /^\\d{4}-\\d{2}-\\d{2}$/ regular expression","glasses must not be greater than 30"]`; `["result should not be null or undefined"]`. ParseIntPipe: `{"message":"Validation failed (numeric string is expected)","error":"Bad Request","statusCode":400}`.
- **Body parser**: JSON limit `128kb` (`application.ts:53`; `/nutrition/scan` larger, L52). 413 `Request body is too large`; malformed 400 `Request body is not valid JSON`. PUT `/profile/photo` is therefore capped at 128 KB despite `MaxLength(700000)`.
- **Error envelope** (`common/safe-exception.filter.ts:9-26`): `{statusCode, code:'HTTP_<status>', ...body, request_id}` (a body `code` overrides). Shapes: `BadRequestException('x')` → `{message:'x', error:'Bad Request', statusCode:400}`; `HttpException('x',429)` → `{message:'x'}`; `UnauthorizedException()` → `{message:'Unauthorized', statusCode:401}`; `NotFoundException('Profile not found')` → `{message, error:'Not Found', statusCode:404}`. **Every ≥500 is masked** to `{statusCode, code:'INTERNAL', message:'Internal server error', request_id}`. `Retry-After` set by guards is kept.
- **Status codes**: every POST below → **201** (no `@HttpCode`); PUT/PATCH/DELETE/GET → 200; returning `undefined` (DELETE `/profile`) → 200 empty body; GET `/workouts/active` writes JSON explicitly → literal `null` when empty.
- **JwtAuthGuard**: ported in Phase 1 (`workers/api/src/auth/jwt.ts` `verifyAccess` + `guardUser`). For these routes email verification exempts exactly `profile`. Nest's `validateUser` (`auth/auth.service.ts:153-161`) answers 403 `Account data is unavailable.` for a missing/invalid lifecycle and 401 `Invalid user` for a missing or inactive user (the Worker's verifyAccess answers 401 for both — Phase 1 ruling). `req.user` carries `lifecycleGeneration`.
- **AuthThrottleGuard**: no-op for all in-scope routes.
- **LifecycleContextInterceptor** (`privacy/lifecycle-context.ts:5-15`): AsyncLocalStorage pins every fence write to `req.user.lifecycleGeneration` → **the Worker passes the generation explicitly to every fenced write**.
- **AccountLifecycleFence** (`privacy/account-lifecycle-fence.ts:11-66`): transaction, `writeConcern majority`; `account_lifecycle.updateOne({_id, status:'active', <gen filter>}, {$inc:{writeVersion:1}})` (gen 0 → `{$or:[{generation:0},{generation:{$exists:false}}]}`); no match → 403 `Account data is unavailable.`; then the write in the same session. Already ported as the holder's `fenced` op.
- **Mongoose implicit behaviour** (verified locally):
  - Timestamps: create → `createdAt`+`updatedAt`; updates → `$set.updatedAt`; upserts → `$setOnInsert.createdAt`; **pipeline updates only get an appended `{$set:{updatedAt}}` stage** (no `createdAt`, no `__v`).
  - `__v`: `create()` writes `__v:0`; **`findOneAndUpdate` upsert adds `$setOnInsert.__v=0`**; `updateOne` upsert does not.
  - Defaults: upserts apply schema defaults (setDefaultsOnInsert); **`$push` of a typed subdoc applies its defaults** (`{id,name,meal,date}` → `+calories:null, detail:'', time:'', source:'Manual', edited:false, protein:null, carbs:null, fat:null`).
  - undefined vs null: stripped from top-level `$set`/`$setOnInsert` (incl. Mixed sub-paths like `values.threshold`) and inside typed subdocs; **kept inside Mixed and `[Object]` values in updates and in class instances on `create()` → stored as BSON null** (driver `ignoreUndefined:false`). Affected: `workout_sessions.exercises[]` (`prescription:null`, `trackingPresetId:null`), `workout_sessions.sets[]` (unsent `SetResultDto` keys → null), `nutrition.dietaryPlan.activity`/`startedAt` via `$literal`.
  - Strict mode drops unknown paths on typed schemas; Mixed (`values`, `state`, `plan`, `exercises`, `sets`) accept anything.
  - Casting: ObjectId strings, ISO strings → Date, numbers. `runValidators` failure → 500.
  - toJSON (no custom transforms): `_id` hex string, keeps `__v`, Dates ISO, **no virtual `id`**; **`minimize` drops empty objects** (Settings `values:{}` → no `values` key; Activity `state:{}` → no `state`); **hydrated (non-lean) docs fill schema defaults for missing paths** (Nutrition gains `consumedScanEvidence:[]`, `previousCalorieTarget:null`, `scanSaveReceipts:[]`, meal subdoc defaults); `.lean()` returns raw driver output; unknown DB fields survive.
  - Indexes: `autoIndex`/`autoCreate` off in production (`config/database.config.ts:15-16`); `NutritionService.onModuleInit` creates `{userId:1}` unique (`nutrition/nutrition.service.ts:29-33`); `WorkoutsService.onModuleInit` calls `model.init()` (`workouts/workouts.service.ts:48-50`). Indexes already exist in Atlas.

## 1. Field encryption — byte-exact target (`privacy/health-encryption.ts:1-65`)

```ts
export const HEALTH_FIELDS = ['conditions', 'healthNotes', 'contactName', 'contactPhone', 'contactRelationship', 'injuries', 'healthRisks'] as const;
const PREFIX = 'pqenc:v1:';
function encryptionKey() {
  const value = process.env.HEALTH_DATA_ENCRYPTION_KEY;
  if (!value) return undefined;
  const key = Buffer.from(value, 'base64');
  if (key.length !== 32 || key.toString('base64') !== value) throw new Error('Health data encryption unavailable');
  return key;
}
function transform(value: unknown, owner: unknown, field: string, encrypt: boolean, scope = 'profile'): unknown {
  if (typeof value !== 'string' || value === '') return value;
  try {
    const key = encryptionKey();
    if (!key) { if (value.startsWith(PREFIX)) throw new Error(); return value; }
    if (!/^[a-f0-9]{24}$/i.test(String(owner))) throw new Error();
    const aad = Buffer.from(`${scope}:${owner}:${field}`);
    if (value.startsWith(PREFIX)) {
      const parts = value.slice(PREFIX.length).split('.');
      if (parts.length !== 3) throw new Error();
      const [iv, tag, body] = parts.map(part => Buffer.from(part, 'base64url'));
      if (iv.length !== 12 || tag.length !== 16) throw new Error();
      const decipher = createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAAD(aad); decipher.setAuthTag(tag);
      const plain = Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
      return encrypt ? value : plain;
    }
    if (!encrypt) return value;
    const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(aad);
    const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return PREFIX + [iv, cipher.getAuthTag(), body].map(part => part.toString('base64url')).join('.');
  } catch { throw new Error('Health data encryption unavailable'); }
}
export function transformProfile(profile, encrypt) {
  for (const field of HEALTH_FIELDS) {
    const value = profile[field];
    const result = Array.isArray(value)
      ? value.map((entry, index) => transform(entry, profile.userId, `${field}.${index}`, encrypt))
      : transform(value, profile.userId, field, encrypt);
    const changed = Array.isArray(value) && Array.isArray(result) ? value.some((entry, index) => entry !== result[index]) : value !== result;
    if (value !== undefined && changed) { profile[field] = result; /* unmarkModified on decrypt */ }
  }
  return profile;
}
export function transformFeedbackHealth(record, encrypt) {
  const owner = record.userId;
  if (Array.isArray(record.painLocations)) record.painLocations = record.painLocations.map((entry, index) => transform(entry, owner, `painLocations.${index}`, encrypt, 'feedback'));
  if (record.notes !== undefined) record.notes = transform(record.notes, owner, 'notes', encrypt, 'feedback');
  return record;
}
```

- AES-256-GCM, 12-byte random IV, 16-byte tag, **no key derivation** (raw 32 bytes from base64). Key must re-encode to the identical padded base64 string (44 chars). Required in production (`config/environment.ts:22-25,56`).
- Stored: `pqenc:v1:` + base64url(iv) + `.` + base64url(tag) + `.` + base64url(ciphertext), unpadded.
- AAD: UTF-8 `${scope}:${ownerHex}:${field}`; scope `profile` | `feedback`; owner `String(userId)` matching `/^[a-f0-9]{24}$/i`; arrays use `field.index` (`profile:665f…:injuries.0`).
- Web Crypto: encrypt output = ciphertext‖tag (split last 16 bytes); decrypt input = body‖tag; `additionalData`=AAD, `tagLength:128`.
- Non-strings and `''` pass through; plaintext passes through on decrypt; an already-prefixed value is authenticated then kept on encrypt; no key + prefixed value → throw; any failure → `Health data encryption unavailable` → client 500 INTERNAL.
- Fields: `profiles` conditions[], healthNotes, contactName, contactPhone, contactRelationship, injuries[], healthRisks[]; `workout_feedback` painLocations[], notes (scope feedback). `healthConsentAt` not encrypted.
- Where applied (`profile/schemas/profile.schema.ts:127-161`): pre-save encrypts new/modified fields; post find/findOne/findOneAndUpdate/save decrypt (also on `.lean()`); pre update hooks allow health fields only via `$set`/`$setOnInsert`, no dotted paths, no pipelines (else `Unsupported profile update`); `updateMany` touching health fields throws. `sync/sync.service.ts:87` decrypts raw rows manually; `leaderboard/strength.service.ts:30,57` reads non-health fields raw.

## 2. Routes

### 2.1 `/api/profile*` — `profile/profile.controller.ts:14-44` (JwtAuthGuard L15), `profile/profile.service.ts`, collection `profiles`

| Route | Ctl | DTO | Service | DB | Response |
|---|---|---|---|---|---|
| POST `/profile` | L19-22 | CreateProfileDto | `create` L15-37 | `findOne({userId})` → 409 if found; fence + `create([{...dto,userId}])` | 201 hydrated doc (decrypted) |
| GET `/profile` | L24-27 | — | `findByUserId` L39-45 | `findOne({userId})` | hydrated doc; 404 `Profile not found` |
| PUT `/profile` | L29-32 | UpdateProfileDto | `update` L47-79 | `findOne` then fence + `findOneAndUpdate({userId,...consentFilter},{$set:patch},{returnDocument:'after',runValidators:true})` | doc; 404 |
| PUT `/profile/photo` | L34-35 | ProfilePhotoDto: `@IsString @MaxLength(700000) @Matches(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/) photo` | `updatePhoto` L81-86 | fence + `findOneAndUpdate({userId},{$set:{photo}},{returnDocument:'after'})` | doc; 404 |
| DELETE `/profile/photo` | L37-38 | — | `updatePhoto(userId,'')` | same, `photo:''` | doc; 404 |
| DELETE `/profile` | L40-43 | — | `delete` L88-93 | fence + `deleteOne({userId})` | 200 empty; 404 if deletedCount 0 |

CreateProfileDto (`profile/dto/profile.dto.ts:18-141`), required unless optional: `name` trim·IsString·1–100 · `age` IsNumberString · `height` IsNumberString · `heightInches` opt, ''→undefined, IsNumberString · `heightUnit` IsIn ['cm','ft & in.'] · `weight` IsNumberString · `weightUnit` IsIn ['kg','lbs'] · `gender` IsIn ['Male','Female','Other'] · `chest`/`waist`/`arms` opt, ''→undefined, IsNumberString · `chestUnit`/`waistUnit`/`armsUnit`/`measurementUnit` opt IsIn ['cm','inch'] · `activity` IsIn ['Sedentary','Light','Moderate','Active','Athlete'] · `goal` IsString 1–80 · `targetWeight` opt ''→undefined IsNumberString · `targetDate` opt ''→undefined IsDateString · `seriousness` opt IsString ≤40 · `equipment` IsArray 1–40 IsString each · `days` IsArray 1–7 IsString each · `duration` IsString 1–30 · `split` opt IsIn TRAINING_SPLITS keys (`coach/coach-planner.ts:86-118`: fb-1, fb-ab-2, ppl-3, fb-4, fb-hf, ul-6, ul-2, fbeod, fb-u-l-3, u-l-fb-3, ul-4, ant-post-4, ppl-ul-5, bro-5, ppl-6, arnold-6, arnold-golden-era, ronnie-heavy-mass, dorian-hit, mentzer-heavy-duty, reeves-classic, zane-symmetry, cbum-classic, sulek-volume, knee-friendly-3, back-care-3, shoulder-safe-3, heart-healthy-3, asthma-friendly-3) · `conditions` IsArray ≤30 IsString each (required) · `healthNotes` opt IsString ≤500 · `contactName` trim IsString 1–100 · `contactPhone` IsString 3–30 · `contactRelationship` opt IsIn ['Parent','Partner','Sibling','Friend','Other'] · `injuries`/`healthRisks` opt IsArray ≤30, IsString each ≤80 · `healthConsentAt` opt IsDateString.

UpdateProfileDto (L143-178): all optional, same rules except no trim transforms; `goal` ≤80 only; `equipment`/`days` no ArrayMinSize; `duration` ≤30 only; `split` IsIn [...TRAINING_SPLIT_IDS, '']; extra `restSeconds` IsIn [0,90,120,180]. (`src` newer than `dist` — `src` is authoritative.)

Service: `validateProfileMeasurements` (L96-143), run on the DTO for create and on `{...current.toObject(), ...patch}` for update — age integer 13–100 else 400 `Age must be between 13 and 100.`; weight kg (lbs/2.2046226218) 25–350 else `Weight must be between 25 and 350 kg (or the equivalent in lbs).`; ft & in.: feet integer 2–8, inches 0–<12 else `Height in ft & in. must have 2–8 feet and 0–11.9 inches.`; heightCm 80–250 else `Height must be between 80 and 250 cm (or the equivalent in ft & in.).`; measurements chest ≤250, waist ≤250, arms ≤150 (per-field unit, fallback `measurementUnit`): no unit `A unit is required for ${field}.`, out of range `${field} must be greater than 0 and no more than ${max} cm (or the equivalent in inches).`; targetWeight same kg range `Target weight must be between 25 and 350 kg (or the equivalent in lbs).`. Create: injuries/healthRisks without healthConsentAt → 400 `Consent is required to store injuries or health risks.`; existing or 11000 → 409 `Profile already exists for this user`. Update (L53-72): patch = keys whose value !== undefined (`null` passes and is `$set`); `healthConsentAt === null` also sets `injuries:[]`, `healthRisks:[]`; storing health without consent (patch or stored) → 400 same message; when storing health without a new consent value the filter adds `healthConsentAt: current.healthConsentAt` (a concurrent withdrawal wins → 404); `null` on a required field → 500. Photo: non-empty must start with JPEG magic `FF D8 FF` after the prefix (`foodscan/foodscan.schemas.ts:26-29`) else 400 `Please choose a valid image.`

Schema `profiles` (`profile/schemas/profile.schema.ts:7-125`), timestamps: `userId` ObjectId required unique; `photo` default ''; required strings name, age, height, weight, gender, activity, goal, duration, contactName, contactPhone; `heightUnit` enum [cm, ft & in.] required; `weightUnit` enum [kg, lbs] required; chestUnit/waistUnit/armsUnit/measurementUnit enum [cm, inch]; `equipment`,`days` [String] required; `conditions`,`injuries`,`healthRisks` [String] default []; `healthNotes` default ''; `healthConsentAt` Date; `restSeconds` Number; optional strings heightInches, chest, waist, arms, targetWeight, targetDate, seriousness, split, contactRelationship.

### 2.2 `/api/settings*` — `settings/settings.controller.ts:9-14`, collection `settings`

- GET `/settings` (L13, `get` L12-14): `findOne({userId}).exec()` hydrated → toJSON (empty `values` dropped by minimize); missing doc → `{values:{}}`.
- PUT `/settings` (L14, `update` L16-19): fence + `findOneAndUpdate({userId},{$set:{'values.<k>':v…}},{upsert:true, returnDocument:'after', runValidators:true, setDefaultsOnInsert:true})` → doc (upsert adds `__v`, `createdAt`, default `values:{}`).
- DTO (`settings/dto/settings.dto.ts`): `values` ValidateNested SettingsValuesDto (missing → passes → TypeError → 500). SettingsValuesDto all optional: `nutritionTargets` nested `{calories IsInt 1–10000, protein IsInt 0–1000, carbs IsInt 0–2000, fats IsInt 0–1000}` (all required inside); `inactivity`, `alarmVolume`, `showLeaderboard`, `notifications` IsBoolean; `threshold` IsIn [30,45,60]. Undefined keys stripped.
- Schema (L4-13): `userId` ObjectId required unique; `values` Mixed default {}; timestamps.

### 2.3 `/api/activity/state*` — `activity/activity.controller.ts:7-12`, `activity/activity.service.ts`

- GET `/activity/state?timezone=` → `summary(userId, tz, includeLeaderboard=true, persistChain=true)` L86-161. PUT `/activity/state` (`UpdateActivityDto`, `update` L183-193).
- DTO: `state` ValidateNested ActivityPreferencesDto (missing → 500); `timezone` optional IsString matching `/^[A-Za-z_+-]+(?:\/[A-Za-z0-9_+.-]+)*$/`.
- PUT: invalid `Intl.DateTimeFormat` timezone → 400 `Timezone is not supported`; `userState` (L64-70) fence + upsert `$setOnInsert:{userId, state:{timezone:'UTC'}}`; then **`current.state = {timezone: tz ?? current.state.timezone ?? 'UTC'}` + fence `save()` — replaces the whole Mixed `state`, wiping `questChain` and `rankerQuest`** (probable bug: decide keep-or-fix with the owner); returns `get(userId)`.
- GET order: `leaderboard.ensureRankerWeek()` (errors swallowed) → `activity.findOne` → timezone resolve (invalid → 'UTC') → parallel: `NutritionService.read(projection)`, `workouts.creditHistory` (`workouts.service.ts:609-657`), `workouts.personalRecordDays` (L599-602), `leaderboard.get(userId,'all')` capture=true (errors → null), `users.findById(...).select('createdAt').lean()`, `workouts.summary(userId,tz)` (L485-593) → profiles select → `trainingToday` (L604-608) → `trainingLog` (L595-598) → `advanceChain` (`activity/quest-chain.ts:106-125`) + `saveChain` (L55-62, errors swallowed) → pure math (`activity/quests.ts`, `computeStreak` L238-252, `computeExp` L254-264, level, `buildDailyMissions` L211-222 rules L21-27, `buildBadges` L266-313) → `rankerView` (L164-180).
- Response `{state:{timezone, questProgress:{workout,meals,water}, level, currentExp, nextLevelExp:100, dayStreak, activityDates, accountCreatedAt, earnedPoints, questWeeks:{plan,challenges}, personalQuestsCompleted}, dailyMissions, personalQuests, personalQuestLog, weeklyChallenges, badges, rankerQuest}`. Strings/thresholds/badge ids literal at L21-29, L285-312.
- Schema `activity`: `userId` unique required; `state` Mixed default {}; timestamps. `state.questChain {version, completed, xp, quests[], recent[] ≤100}`, `state.rankerQuest` (`leaderboard/ranker-quest.ts:10`).

### 2.4 `/api/nutrition*` — `nutrition/nutrition.controller.ts:12-27`, collection `nutrition`

| Route | Line | Guards | DTO | Service |
|---|---|---|---|---|
| GET `/nutrition` | L17 | — | — | `read` L35-39: `findOne({userId}).lean()` or `{meals:[],water:[]}` |
| PUT `/nutrition/plan` | L18 | — | DietaryPlanDto | `setPlan` L91-105 |
| POST `/nutrition/plan/recommend` | L19 | CoachRateLimitGuard, AiRateLimitGuard | — | AI (stays on Render) |
| POST `/nutrition/meals` | L20 | — | MealDto | `addMeal` L56-63 |
| POST `/nutrition/meals/from-scan` | L22 | — | MealFromScanDto | `addMealsFromScan` L123-260 |
| GET `/nutrition/meals/from-scan/receipts/:key` | L23 | — | — | `scanSaveReceipt` L41-46 |
| PUT `/nutrition/meals/:id` | L24 | — | MealDto | `updateMeal` L65-77 |
| DELETE `/nutrition/meals/:id` | L25 | — | — | `deleteMeal` L79-89 |
| GET `/nutrition/water` | L26 | — | — | `read().water` |
| PUT `/nutrition/water` | L27 | — | WaterDto | `setWater` L107-117 |

DTOs (`nutrition/dto/nutrition.dto.ts`): MealDto (L20-47) `saturatedFat, transFat, fiber, sugars, addedSugar, sodium, cholesterol` opt IsNumber 0–10000000; `brand` opt ≤120; `servingQuantity, estWeightG, servingSizeG` opt 0.000001–100000; `servingUnit` opt IsIn [g, ml]; `barcode` opt `/^(?:\d{8}|\d{12,14})$/`; `id` opt ≤80; `name` trim 1–120; `meal` IsIn [Breakfast, Lunch, Snack, Dinner]; `calories` opt ≥0; `detail` opt ≤240; `time` opt ≤20; `source` opt ≤30; `protein, carbs, fat` opt ≥0; `fdcId` opt IsInt ≥1; `date` opt `/^\d{4}-\d{2}-\d{2}$/` + IsDateString({strict, strictSeparator}). WaterDto (L49-52) `date` required (same), `glasses` IsInt 0–30. DietaryPlanDto (L54-62) `goal` IsIn [Clean Bulk, Weight Loss, Maintenance, Hypertrophy]; `calories` IsInt 1000–6000; `protein, carbs, fat` IsInt 1–80; `activity` opt activity enum; `startedAt` opt IsDateString. MealFromScanDto (L129-141) and ScannedMealItemDto (L86-127): see source; idempotency key `/^[A-Za-z0-9_-]{16,80}$/`, items ≤50.

Service (`nutrition/nutrition.service.ts`): `assertLoggableDate` (L16-20) day ≤ now+1 day and ≥ now−31 days else 400 `Meals and water can be logged for today or up to 30 days back.` · `addMeal`: `{...dto, id: dto.id || randomUUID(), date: dto.date || UTC today}`, fence + `findOneAndUpdate({userId},{$push:{meals:meal}},{upsert, returnDocument:'after', setDefaultsOnInsert})` (subdoc defaults applied, undefined stripped) → hydrated full doc · `updateMeal`: `$set` `meals.$.edited=true` plus each non-undefined of name, meal, calories, detail, protein, carbs, fat, saturatedFat, transFat, fiber, sugars, addedSugar, sodium, cholesterol, fdcId, estWeightG, servingQuantity, servingUnit, servingSizeG (not date/time/source/brand), filter `{userId,'meals.id':id}`, runValidators; none → 404 `Meal not found` · `deleteMeal`: `findOneAndUpdate({userId,'meals.id':id},{$pull:{meals:{id}}})`; none → 404 `Meal not found` · `setPlan`: macros sum 100 else 400 `Macro percentages must add up to 100`; pipeline upsert: `previousCalorieTarget: $cond[$and[$isNumber $dietaryPlan.calories, $ne[$dietaryPlan.calories, dto.calories]], $dietaryPlan.calories, $ifNull[$previousCalorieTarget,null]]`, `dietaryPlan: {$literal:{...dto, startedAt: dto.startedAt ?? new Date().toISOString()}}` (unsent `activity` stored as null), `meals: $ifNull[$meals,[]]`, `water: $ifNull[$water,[]]`, Mongoose appends only `updatedAt` (no createdAt, no __v) · `setWater`: pipeline upsert, meals defaulted, water = filter out same date then concat `{$literal:[{date, glasses}]}`, `createdAt: $ifNull[$createdAt,$$NOW]` · `scanSaveReceipt`: key regex else 400 `Invalid save ID`; `{status:'confirmed', save_id, meal_ids}` or `{status:'unknown'}` · `addMealsFromScan`: long error ladder, HMAC evidence proofs (`ev1.<b64url json>.<b64url HMAC(JWT_SECRET,'food-evidence-v1:'+data)>`, `foodscan/services/evidence-proof.ts:7,18-29`), USDA fetch, consumption CAS, receipts; 201 either way (stays on Render in Phase 2).

Schema `nutrition` (`nutrition/schemas/nutrition.schema.ts`), timestamps: `userId` unique required; `meals:[MealEntry]` (`_id:false`, default []): defaults calories/protein/carbs/fat null (min 0), detail '', time '', source 'Manual', edited false; required id, name, meal, date; provenance fields L36-51; `scanSaveReceipts:[{key,hash,mealIds[]}]` default []; `consumedScanEvidence:[String]` default []; `dietaryPlan` Object default null; `previousCalorieTarget` Number default null min 0; `water:[{date, glasses ≥0}]` (`_id:false`).

Also under the glob but **left on Render**: POST `/nutrition/scan`, `/nutrition/scan/label`, GET `/nutrition/scan-usage`, `/nutrition/foods/search`, `/nutrition/foods/:fdcId` (FoodScanModule, own filter, AI/USDA).

### 2.5 `/api/progress*` — `progress/progress.controller.ts:7-13`, collection `progress_entries`

- POST `/progress` (L11, CreateProgressDto, `add` L11-19): fence + `create([{userId, metric, value, unit, measuredAt}])` → 201 hydrated.
- GET `/progress?metric&limit&skip` (L12): `metric` default ''; `limit` DefaultValuePipe(90)+ParseIntPipe; `skip` DefaultValuePipe(0)+ParseIntPipe; `list` L20-26: `find({userId[,metric]}).sort({measuredAt:-1,_id:-1}).skip(skip).limit(clamp(limit,1,365))` → hydrated array.
- DELETE `/progress/:id` (L13, `remove` L27-32): fence + `findOneAndDelete({_id,userId})` → deleted doc.
- DTO: `metric` IsIn [weight, chest, waist, arms, benchPress]; `value` IsNumber 0.1–1000; `unit` IsIn [kg, lb, cm, in]; `measuredAt` IsDateString({strict, strictSeparator}).
- Errors: 400 `Measurement value is outside the allowed range`; 400 `Unit is not valid for this metric` (chest/waist/arms cm|in, others kg|lb); 400 `Measurement date is invalid`; 400 `Measurement date cannot be in the future` (>60 s ahead); 400 `Invalid measurement metric`; 400 `Invalid measurement offset`; ParseIntPipe 400; 404 `Measurement not found` (bad ObjectId or no match).
- Schema: `userId` indexed; `metric` enum required; `value` 0.1–1000 required; `unit` enum required; `measuredAt` Date required; timestamps. Indexes `{userId, metric, measuredAt:-1}`, `{userId, measuredAt:-1}`.

### 2.6 `/api/workouts*` (excluding `/:id/ai-summary`) — `workouts/workouts.controller.ts:11-31`, `workouts/workouts.service.ts`, collection `workout_sessions`

Routes: POST `/workouts` (L15, CreateWorkoutDto, `create` L93-128 → `insertOnce` L67-92) · GET `/workouts?limit&before&date&timezone` (L16, limit DefaultValuePipe(20)+ParseIntPipe; `date !== undefined` → `forDay` L191-205 else `list` L164-190) · GET `/workouts/active` (L17-21, `active` L206-214, raw `res.json` literal null, `Cache-Control: no-store`) · GET `/workouts/summary?timezone` (L22, `summary` L485-593) · GET `/workouts/:id` (L23, `detail`→`owned` L218-229) · POST `/workouts/recorded` (L25, `record` L129-163) · POST `/workouts/recorded/:id/apply` (L26, `applyRecording` L314-369) · PATCH `/workouts/:id/sets` (L27, `saveSet` L282-313) · PATCH `/workouts/:id/routine` (L28, `updateRoutine` L254-273) · PATCH `/workouts/:id/pause` (L29, `setPaused` L370-397) · POST `/workouts/:id/complete` (L30, `complete` L398-484) · POST `/workouts/:id/cancel` (L31, `cancel` L274-281). `summary` and `active` are declared before `:id`.

DTOs (`workouts/dto/workout.dto.ts`) L24-148: WorkoutExerciseDto, CreateWorkoutDto (exerciseIds 1–50 **ArrayUnique**, startedAt strict ISO, requestKey 8–100, origin IsIn [planned, standalone, recorded-set], exercises ≤50, programVersion ≤100, dayIndex 0–6, scheduledDate regex, timezone IsTimeZone), PauseWorkoutDto, SetResultDto (setType IsIn [normal, warmup, drop, failure]; rpe IsIn RPE_STEPS 1,1.5…10; durationSeconds 0–86400; setId 1–100; exerciseId 1–80; setIndex 0–9; reps 0–1000; loadKg 0–1000; loadValue 0–2204.63; loadUnit [kg, lbs]; barWeightKg 0–100; status [completed, skipped]; source [manual, local-video]; detectedReps 0–1000; side [left, right]; algorithmVersion ≤40; clipDurationSeconds 0–120; trackingPresetId ≤80), SaveSetDto (expectedRevision ≥0; result IsDefined+nested), RoutineItemDto, UpdateRoutineDto, CancelWorkoutDto, ApplyRecordingDto, CompleteWorkoutDto, RecordedWorkoutDto.

Service: `hash(v)` (L27-40) sha256 of JSON with recursively sorted object keys (arrays keep order); `validTime` (L51-59) `${name} is invalid or in the future` (names: Workout start time, Activity time, History boundary, Pause time, End time; 60 s skew); `validateLoad` (L60-66) 400 `Weight and unit must match the saved kilogram value.` (|loadKg − loadValue/(lbs?2.2046226218:1)| ≤ 0.001; value/unit together); `insertOnce` (L67-92) with requestKey upsert + requestHash, 11000 → re-read, hash mismatch → 409 `This save key was already used for different data.`; `create` weekday/snapshot checks (`The scheduled date must match the selected plan weekday.`, `A planned workout needs exercise snapshots.`, `Exercise snapshots must match the selected exercise IDs.`) and payload `{exerciseIds, routineName: trim, exercises: dto.exercises ?? [], startedAt, status:'active', pausedSeconds:0, exerciseResults:[], sets:[], revision:0, origin: ?? 'standalone', timezone: ?? 'UTC', programVersion, dayIndex, scheduledDate, creditPolicyVersion:2}`; `record` (`The reviewed set must match this recording.`); `list` (cursor `"ISO|objectId"`, 400 `History cursor is invalid`, limit clamp 1–100, hydrated); `forDay` (400 `Choose a valid workout date.` / `Choose a valid timezone.`, Monday −36 h → next Monday +36 h window, lean, filtered by `workoutCalendarDate` `workouts/workout-contract.ts:118-124`); `active`; `owned` 404 `Workout not found`; `change` (L230-253) revision CAS, 409 `This workout changed on another screen. Reload it before retrying.`; `updateRoutine`, `cancel` (`{cancelled:true}` 201), `saveSet`, `applyRecording`, `setPaused`, `complete` (error ladders listed in source; complete side effect: `notifications.addOnce(userId,'workout:'+id,{icon:'clipboard', title:'Workout completed', subtitle:'', body:'Your workout is saved. Review your progress in the app.', time:'now', group:'Today', unread:true})` → push enqueue, errors swallowed); `summary` aggregate (`$facet` dates/personalRecords/volumes) → `{trainingDates[], personalRecords[{exerciseId, name, reps, durationSeconds, loadKg, loadValue, loadUnit, date, volumeKg, volumeDate}], policyVersion:2}`, 400 `Timezone is invalid`.

Schema `workout_sessions`, timestamps: routineName ≤120; userId required indexed; exerciseIds [String] required; startedAt required; endedAt, pausedAt; pausedSeconds default 0; status enum [active, completed] default active; durationSeconds ≥0; exerciseResults `[{exerciseId, reps ≥0, loadKg ≥0}]` default []; exercises, sets [Object] default []; appliedRecordingIds [String] default []; revision default 0; origin enum; requestKey, requestHash, lastRoutineHash, completionHash, programVersion, dayIndex, scheduledDate, timezone, activityDate, creditPolicyVersion. Indexes: unique `{userId, requestKey}` partial (string); `{userId, status, endedAt:-1}`; `{status, endedAt:-1}`; `{userId, startedAt:-1, _id:-1}`; `{userId, activityDate}`; `{userId, scheduledDate}`; unique `{userId, appliedRecordingIds}` partial.

### 2.7 `/api/coach/plan*` — `coach/coach.controller.ts:15-52` — **moved with the rest of coach in Phase 3**

GET `/coach/plan` runs `AiRateLimitGuard` (quota writes on every read), builds a `contextHash` (must be byte-identical or every `coach_programs` row orphans), and on a miss calls ExerciseDB (1.2 s pacing) and OpenAI. PUT `/coach/plan/day` and `/coach/plan/week` use zod schemas. Full detail in the Phase 3 plan.

### 2.8 `/api/sync*` — `sync/sync.controller.ts:5-11`, `sync/sync.service.ts` (raw driver)

- GET `/sync?resource&since&cursor&limit` (`page` L48-78): errors 400 `Invalid sync query`, `Invalid sync resource` (workouts|progress), `Sync limit must be 1–100` (default 50), `Invalid sync timestamp` (`/^\d{4}-\d{2}-\d{2}T/`, parses, not future), `Invalid or expired sync cursor; restart synchronization`, `Sync cursor does not match request`. Cursor `base64url(JSON).base64url(HMAC-SHA256(JWT_SECRET,'sync:v1:'+body))`, `timingSafeEqual` (L24-46); length ≤2000; `at` within 1 h past / 60 s future; `last`/`upper` 24-hex. First page `upper` = user's max `_id`. Inventory `find({userId,_id:{$gt:last,$lte:upper}},{projection:{_id:1,updatedAt:1}}).sort({_id:1}).limit(limit+1)`; upserts = rows with `updatedAt ≥ since`, re-read with projection `_id, userId, createdAt, updatedAt` + resource fields (L8-11). Response `{resource, inventoryIds, upserts, complete, watermark: at−1 ms ISO, nextCursor, reconciliation:'Stage inventory across all pages; only on complete remove cached IDs absent from inventory.'}`.
- GET `/sync/snapshots` (L80-90): one `findOne({userId}, projection)` each for `profiles` (L15 fields; omits photo, split, restSeconds, injuries, healthRisks, healthConsentAt; decrypted manually), `settings` (`values`), `activity` (`state`), `nutrition` (`meals`/`water` `$slice:-100`), `notifications` (`items $slice:-100`) → `{snapshots, replace:true, embeddedArrayWindow:100, at}`.
- GET `/sync/dashboard` (L92-101): profiles `{name, goal, activity}`; latest 10 workout_sessions `{status, startedAt, endedAt, durationSeconds}` sorted `startedAt -1, _id -1`; latest 10 progress_entries `measuredAt -1, _id -1`; notifications `items $slice:-10` → `{profile, workouts, progress, notifications: items ?? []}`.

### 2.9 `/api/leaderboard*` — `leaderboard/leaderboard.controller.ts:9-27`

GET `/leaderboard?period` (default week) → `LeaderboardService.get(userId, period, capture=true)` L62-116: 400 `Period must be week, month, or all`; `ensureRankerWeek` (L188-213) weekly global pass with a fenced transaction per subject; `computePoints` (L119-160) **full scans** of `workout_sessions` and `nutrition`; hidden users (L222-229); previous ranks from `leaderboard_snapshots` (L232-241); names (L215-219, default 'Athlete'); `standingOrder` (L32-37); **fire-and-forget `captureSnapshot`** (L243-252) one fenced upsert per ranked user. Response `{period, creditPolicyVersion:2, creditPolicy:'Workout credit is awarded once per training day. Historical totals use this rule too. Competition weeks start Monday at 00:00 UTC.', entries, self, context}`. GET `/leaderboard/strength` (`StrengthService.get` L34-65; 400 `Invalid ranking method` / `Invalid exercise`; e1RM `reps==1 ? load : load×(1+reps/30)`). GET `/leaderboard/photos?ids` (≤50 ids; visible = active non-hidden or caller; raw `profiles.find` photo `^data:image/jpeg;base64,`) → `{photos:{id:dataUrl}}`.

## 3. Side effects and Node-only usage

| Route | Side effect |
|---|---|
| all non-GET | `audit_logs` (ported) |
| POST `/workouts/:id/complete` | notification `addOnce` + push enqueue (`notifications/notifications.service.ts:63-67`, `push/push.service.ts:53-64`); errors swallowed; delivery stays on Nest's 15 s tick |
| GET `/activity/state`, GET `/leaderboard` | weekly ranker pass (writes for all users); per-user `leaderboard_snapshots` upserts (needs `waitUntil`); quest-chain write |
| GET `/coach/plan` | AI quota writes; ExerciseDB + OpenAI on a miss |

Node APIs in scope: `node:crypto` (hash, HMAC, timingSafeEqual, AES-GCM, random), Buffer base64/base64url, AsyncLocalStorage, zlib (edge compresses), in-process caches/limiters (per-isolate in a Worker), `Intl.DateTimeFormat` time zones (full ICU in Workers).

## (a) Dependency map

`account_lifecycle` fence: every write. `profiles` + encryption: profile, coach, activity, recommend, leaderboard strength/photos (raw), sync. `settings`: settings, leaderboard (hidden), strength/photos, coach, sync. `nutrition`: nutrition, activity, leaderboard computePoints, sync. `workout_sessions`: workouts, activity, leaderboard, sync. `activity`: activity, leaderboard, sync. `progress_entries`: progress, sync. Pure modules to port verbatim: `workout-contract.ts`, `personal-records.ts`, `quest-chain.ts`, `quests.ts`, `meal-mission.ts`, `saved-scan-meals.ts`, `ranker-quest.ts`, `body-index.ts`, `coach-planner.ts`, `movement-curation.ts`, `dietary-formula.ts`. GET `/activity/state` depends on the nutrition, workouts and leaderboard services — port those first.

## (b) Home first load (`frontend/app/(app)/home/page.tsx`, `app/(app)/layout.tsx:54-80`, `lib/api.ts:720-723`)

`preloadAppData`: GET `/profile`, `/settings`, `/nutrition` (15 s timeout), `/activity/state?timezone=`, `/coach/plan` (30 s; consumes AI quota), `/workouts?limit=100[&before=]` paged, `/workouts/summary?timezone=`, `/progress?metric=<m>&limit=365&skip=<n>` ×5 metrics, `/coach/programs` (out of scope), `/notifications` (out of scope). BadgeCelebrations: `/activity/state` again, `/profile`, `/leaderboard?period=all`, workouts, summary, nutrition. Layout catch-up: offline-journal POST `/workouts` and `/workouts/:id/{sets,routine,pause,complete,cancel}`; `/coach/personal-exercises`, `/exercises` (out of scope).

## (c) Riskiest pieces, ranked

1. Driver transactions inside Workers (fence `$inc`, majority, retries; explicit generation instead of ALS).
2. GET `/activity/state` and GET `/leaderboard`: full scans, weekly global writes, N snapshot transactions, large pure-logic surface; CPU/subrequest limits.
3. Byte-exact field encryption and knowing which reads decrypt.
4. Implicit Mongoose semantics (`__v`, timestamps, defaults, null-vs-undefined, minimize, hydrated-vs-lean, casting, runValidators → 500).
5. GET `/coach/plan` (quota per read, exact contextHash, ExerciseDB pacing).
6. POST `/nutrition/meals/from-scan` (HMAC proofs, USDA, receipts, CAS).
7. Validation parity (message strings/arrays, strict IsDateString, IsTimeZone, IsNumberString, nested forbidNonWhitelisted, ParseIntPipe text, null through IsOptional, missing nested → 500, 128 KB cap).
8. Workout state machine (revision CAS, sorted-key hashes, replays, 11000 mapping).
9. PUT `/activity/state` wiping `state`.
10. Envelope/status details (5xx masking, 201 on POST, literal null body, code override, Retry-After, security headers, 426 gate, query allowlist).
