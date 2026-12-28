import {
  registerDecorator,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
  ValidationArguments,
} from 'class-validator';

export const PASSWORD_MAX_CHARACTERS = 64;
/** bcrypt ignores everything after 72 bytes, so a longer password would match on its start alone. */
const BCRYPT_MAX_BYTES = 72;
const tooManyBytes = (password: unknown) => typeof password === 'string' && Buffer.byteLength(password, 'utf8') > BCRYPT_MAX_BYTES;

@ValidatorConstraint({ name: 'isStrongPassword', async: false })
export class IsStrongPasswordConstraint implements ValidatorConstraintInterface {
  validate(password: string) {
    if (!password || typeof password !== 'string') {
      return false;
    }

    if (password.length < 8 || password.length > PASSWORD_MAX_CHARACTERS || tooManyBytes(password)) {
      return false;
    }

    // Check for at least one lowercase letter
    if (!/[a-z]/.test(password)) {
      return false;
    }

    // Check for at least one uppercase letter
    if (!/[A-Z]/.test(password)) {
      return false;
    }

    // Check for at least one numeric character
    if (!/[0-9]/.test(password)) {
      return false;
    }

    return true;
  }

  defaultMessage(args?: ValidationArguments) {
    if (typeof args?.value === 'string' && args.value.length <= PASSWORD_MAX_CHARACTERS && tooManyBytes(args.value)) return 'Password is too long. Accented letters, symbols and emoji take more room.';
    return `Password must be 8 to ${PASSWORD_MAX_CHARACTERS} characters with a lowercase letter, an uppercase letter and a number`;
  }
}

export function IsStrongPassword(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsStrongPasswordConstraint,
    });
  };
}
