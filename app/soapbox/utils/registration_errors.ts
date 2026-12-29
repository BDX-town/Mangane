import { defineMessages, MessageDescriptor } from 'react-intl';

const messages = defineMessages({
  usernameTaken: { id: 'registration.error.username_taken', defaultMessage: 'This username is already taken.' },
  usernameInvalid: { id: 'registration.error.username_invalid', defaultMessage: 'This username is not allowed.' },
  usernameRequired: { id: 'registration.error.username_required', defaultMessage: 'Please enter a username.' },
  usernameLength: { id: 'registration.error.username_length', defaultMessage: 'This username is too short or too long.' },
  emailTaken: { id: 'registration.error.email_taken', defaultMessage: 'This e-mail address is already used.' },
  emailInvalid: { id: 'registration.error.email_invalid', defaultMessage: 'This e-mail address is not valid.' },
  emailRequired: { id: 'registration.error.email_required', defaultMessage: 'Please enter an e-mail address.' },
  passwordRequired: { id: 'registration.error.password_required', defaultMessage: 'Please enter a password.' },
  reasonTooLong: { id: 'registration.error.reason_too_long', defaultMessage: 'The reason you gave for joining is too long.' },
  birthdayRequired: { id: 'registration.error.birthday_required', defaultMessage: 'Please enter your birth date.' },
  birthdayTooYoung: { id: 'registration.error.birthday_too_young', defaultMessage: 'You are too young to sign up.' },
  captchaInvalid: { id: 'registration.error.captcha_invalid', defaultMessage: 'Wrong captcha answer, please try again.' },
  captchaExpired: { id: 'registration.error.captcha_expired', defaultMessage: 'The captcha has expired, please solve the new one.' },
  captchaUnavailable: { id: 'registration.error.captcha_unavailable', defaultMessage: 'The captcha service is unavailable, please try again later.' },
  inviteInvalid: { id: 'registration.error.invite_invalid', defaultMessage: 'This invitation is invalid or has expired.' },
  throttled: { id: 'registration.error.throttled', defaultMessage: 'Too many attempts, please try again later.' },
  unknown: { id: 'registration.error.unknown', defaultMessage: 'Registration failed. Please check your information and try again.' },
});

/** Messages Pleroma returns for each field of the registration form. */
const fieldErrors: Record<string, Record<string, MessageDescriptor>> = {
  nickname: {
    'has already been taken': messages.usernameTaken,
    'has invalid format': messages.usernameInvalid,
    'Invalid nickname': messages.usernameInvalid,
    'can\'t be blank': messages.usernameRequired,
  },
  name: {
    'can\'t be blank': messages.usernameRequired,
    'should be at least %{count} character(s)': messages.usernameLength,
    'should be at most %{count} character(s)': messages.usernameLength,
  },
  email: {
    'has already been taken': messages.emailTaken,
    'has invalid format': messages.emailInvalid,
    'Invalid email': messages.emailInvalid,
    'can\'t be blank': messages.emailRequired,
  },
  password: {
    'can\'t be blank': messages.passwordRequired,
  },
  registration_reason: {
    'should be at most %{count} character(s)': messages.reasonTooLong,
  },
  birthday: {
    'can\'t be blank': messages.birthdayRequired,
    'Invalid age': messages.birthdayTooYoung,
  },
  captcha: {
    'CAPTCHA Error': messages.captchaInvalid,
    'Invalid CAPTCHA': messages.captchaInvalid,
    'Invalid answer data': messages.captchaInvalid,
    'CAPTCHA expired': messages.captchaExpired,
    'CAPTCHA already used': messages.captchaExpired,
    'Kocaptcha service unavailable': messages.captchaUnavailable,
  },
  // The ActivityPub ID is derived from the username.
  ap_id: {
    'has already been taken': messages.usernameTaken,
  },
};

/** Errors which are not tied to a field. */
const globalErrors: Record<string, MessageDescriptor> = {
  'Invalid token': messages.inviteInvalid,
  'Expired token': messages.inviteInvalid,
  'Throttled': messages.throttled,
};

const parseJson = (value: string): unknown => {
  try {
    return JSON.parse(value);
  } catch (_) {
    return value;
  }
};

const getRegistrationErrors = (error: unknown): Array<MessageDescriptor | string> => {
  if (!error) return [];

  const parsed = typeof error === 'string' ? parseJson(error) : error;

  if (typeof parsed === 'string') {
    // Unknown sentences are kept: the server may have translated them already.
    return [globalErrors[parsed] || parsed];
  }

  if (!parsed || typeof parsed !== 'object') return [messages.unknown];

  const result = Object.entries(parsed as Record<string, unknown>).flatMap(([field, list]) =>
    ([] as unknown[]).concat(list).map(message =>
      fieldErrors[field]?.[String(message)] || messages.unknown,
    ),
  );

  return result.length ? Array.from(new Set(result)) : [messages.unknown];
};

export { getRegistrationErrors, messages };
