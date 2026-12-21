import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsNumberString,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { TRAINING_SPLITS } from '../../coach/coach-planner.js';

const TRAINING_SPLIT_IDS = Object.keys(TRAINING_SPLITS);

export class CreateProfileDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;

  @IsNumberString()
  age: string;

  @IsNumberString()
  height: string;

  @IsOptional()
  @Transform(({ value }) => value === '' ? undefined : value)
  @IsNumberString()
  heightInches?: string;

  @IsIn(['cm', 'ft & in.'])
  heightUnit: string;

  @IsNumberString()
  weight: string;

  @IsIn(['kg', 'lbs'])
  weightUnit: string;

  @IsIn(['Male', 'Female', 'Other'])
  gender: string;

  @IsOptional()
  @Transform(({ value }) => value === '' ? undefined : value)
  @IsNumberString()
  chest?: string;

  @IsOptional()
  @Transform(({ value }) => value === '' ? undefined : value)
  @IsNumberString()
  waist?: string;

  @IsOptional()
  @Transform(({ value }) => value === '' ? undefined : value)
  @IsNumberString()
  arms?: string;

  @IsOptional() @IsIn(['cm', 'inch']) chestUnit?: string;
  @IsOptional() @IsIn(['cm', 'inch']) waistUnit?: string;
  @IsOptional() @IsIn(['cm', 'inch']) armsUnit?: string;
  @IsOptional() @IsIn(['cm', 'inch']) measurementUnit?: string;

  @IsIn(['Sedentary', 'Light', 'Moderate', 'Active', 'Athlete'])
  activity: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  goal: string;

  @IsOptional()
  @Transform(({ value }) => value === '' ? undefined : value)
  @IsNumberString()
  targetWeight?: string;

  @IsOptional()
  @Transform(({ value }) => value === '' ? undefined : value)
  @IsDateString()
  targetDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  seriousness?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(40)
  @IsString({ each: true })
  equipment: string[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(7)
  @IsString({ each: true })
  days: string[];

  @IsString()
  @MinLength(1)
  @MaxLength(30)
  duration: string;

  /** Optional training split id; the planner uses it only when it fits the chosen days. */
  @IsOptional()
  @IsIn(TRAINING_SPLIT_IDS)
  split?: string;

  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  conditions: string[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  healthNotes?: string;

  // Optional: the inactivity alert that would use it is not active in manual sessions.
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  contactName?: string;

  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(30)
  contactPhone?: string;

  @IsOptional()
  @IsIn(['Parent', 'Partner', 'Sibling', 'Friend', 'Other'])
  contactRelationship?: string;

  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(80, { each: true }) injuries?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(80, { each: true }) healthRisks?: string[];
  @IsOptional() @IsDateString() healthConsentAt?: string;
}

export class UpdateProfileDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100) name?: string;
  @IsOptional() @IsNumberString() age?: string;
  @IsOptional() @IsNumberString() height?: string;
  @IsOptional() @Transform(({ value }) => value === '' ? undefined : value) @IsNumberString() heightInches?: string;
  @IsOptional() @IsIn(['cm', 'ft & in.']) heightUnit?: string;
  @IsOptional() @IsNumberString() weight?: string;
  @IsOptional() @IsIn(['kg', 'lbs']) weightUnit?: string;
  @IsOptional() @IsIn(['Male', 'Female', 'Other']) gender?: string;
  @IsOptional() @Transform(({ value }) => value === '' ? undefined : value) @IsNumberString() chest?: string;
  @IsOptional() @Transform(({ value }) => value === '' ? undefined : value) @IsNumberString() waist?: string;
  @IsOptional() @Transform(({ value }) => value === '' ? undefined : value) @IsNumberString() arms?: string;
  @IsOptional() @IsIn(['cm', 'inch']) chestUnit?: string;
  @IsOptional() @IsIn(['cm', 'inch']) waistUnit?: string;
  @IsOptional() @IsIn(['cm', 'inch']) armsUnit?: string;
  @IsOptional() @IsIn(['cm', 'inch']) measurementUnit?: string;
  @IsOptional() @IsIn(['Sedentary', 'Light', 'Moderate', 'Active', 'Athlete']) activity?: string;
  @IsOptional() @IsString() @MaxLength(80) goal?: string;
  @IsOptional() @Transform(({ value }) => value === '' ? undefined : value) @IsNumberString() targetWeight?: string;
  @IsOptional() @Transform(({ value }) => value === '' ? undefined : value) @IsDateString() targetDate?: string;
  @IsOptional() @IsString() @MaxLength(40) seriousness?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) equipment?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(7) @IsString({ each: true }) days?: string[];
  @IsOptional() @IsString() @MaxLength(30) duration?: string;
  @IsOptional() @IsIn([...TRAINING_SPLIT_IDS, '']) split?: string;
  /** Minimum rest between sets in seconds; 0 means the goal-based default. The next exercise gets one minute more. */
  @IsOptional() @IsIn([0, 90, 120, 180]) restSeconds?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) conditions?: string[];
  @IsOptional() @IsString() @MaxLength(500) healthNotes?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100) contactName?: string;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(30) contactPhone?: string;
  @IsOptional() @IsIn(['Parent', 'Partner', 'Sibling', 'Friend', 'Other']) contactRelationship?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(80, { each: true }) injuries?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(80, { each: true }) healthRisks?: string[];
  @IsOptional() @IsDateString() healthConsentAt?: string;
}
