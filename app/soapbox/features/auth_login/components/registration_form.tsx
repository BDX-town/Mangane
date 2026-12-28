import axios from 'axios';
import { Map as ImmutableMap } from 'immutable';
import debounce from 'lodash/debounce';
import React, { useState, useRef, useCallback, useMemo } from 'react';
import { useIntl, FormattedMessage, defineMessages } from 'react-intl';
import { Link, useHistory } from 'react-router-dom';
import { v4 as uuidv4 } from 'uuid';

import { accountLookup } from 'soapbox/actions/accounts';
import { register, verifyCredentials } from 'soapbox/actions/auth';
import { openModal } from 'soapbox/actions/modals';
import BirthdayInput from 'soapbox/components/birthday_input';
import { Checkbox, Form, FormGroup, FormActions, Button, Input, Spinner, Textarea } from 'soapbox/components/ui';
import CaptchaField from 'soapbox/features/auth_login/components/captcha';
import { useAppSelector, useAppDispatch, useSettings, useFeatures } from 'soapbox/hooks';

const messages = defineMessages({
  username: { id: 'registration.fields.username_placeholder', defaultMessage: 'Username' },
  username_hint: { id: 'registration.fields.username_hint', defaultMessage: 'Only letters, numbers, and underscores are allowed.' },
  usernameUnavailable: { id: 'registration.username_unavailable', defaultMessage: 'Username is already taken.' },
  email: { id: 'registration.fields.email_placeholder', defaultMessage: 'E-Mail address' },
  password: { id: 'registration.fields.password_placeholder', defaultMessage: 'Password' },
  passwordMismatch: { id: 'registration.password_mismatch', defaultMessage: 'Passwords don\'t match.' },
  confirm: { id: 'registration.fields.confirm_placeholder', defaultMessage: 'Password (again)' },
  agreement: { id: 'registration.agreement', defaultMessage: 'I agree to the {tos}.' },
  tos: { id: 'registration.tos', defaultMessage: 'Terms of Service' },
  close: { id: 'registration.confirmation_modal.close', defaultMessage: 'Close' },
  newsletter: { id: 'registration.newsletter', defaultMessage: 'Subscribe to newsletter.' },
  needsConfirmationHeader: { id: 'confirmations.register.needs_confirmation.header', defaultMessage: 'Confirmation needed' },
  needsApprovalHeader: { id: 'confirmations.register.needs_approval.header', defaultMessage: 'Approval needed' },
});

interface IRegistrationForm {
  inviteToken?: string,
}

/** Allows the user to sign up for the website. */
const RegistrationForm: React.FC<IRegistrationForm> = ({ inviteToken }) => {
  const intl = useIntl();
  const history = useHistory();
  const dispatch = useAppDispatch();

  const settings = useSettings();
  const features = useFeatures();
  const instance = useAppSelector(state => state.instance);

  const locale = settings.get('locale');
  const needsConfirmation = !!instance.pleroma.getIn(['metadata', 'account_activation_required']);
  const needsApproval = instance.approval_required;
  const supportsEmailList = features.emailList;
  const supportsAccountLookup = features.accountLookup;
  const birthdayRequired = instance.pleroma.getIn(['metadata', 'birthday_required']);

  const [captcha, _setCaptcha] = useState<ImmutableMap<string, any> | null | undefined>(undefined);
  const [submissionLoading, setSubmissionLoading] = useState(false);
  const [awaitingApproval, setAwaitingApproval] = useState(false);
  const [params, setParams] = useState(ImmutableMap<string, any>());
  const [captchaIdempotencyKey, setCaptchaIdempotencyKey] = useState(uuidv4());
  const [usernameUnavailable, setUsernameUnavailable] = useState(false);
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [passwordMismatch, setPasswordMismatch] = useState(false);

  const source = useRef(axios.CancelToken.source());

  const refreshCancelToken = useCallback(() => {
    source.current.cancel();
    source.current = axios.CancelToken.source();
    return source.current;
  }, []);

  const paramsRef = useRef(params);

  const updateParams = useCallback((map: any) => {
    const res: ImmutableMap<string, any> = paramsRef.current.merge(ImmutableMap(map));
    setParams(res);
    paramsRef.current = res;
  }, []);

  const setCaptcha = useCallback((captcha: ImmutableMap<string, any> | null | undefined) => {
    if (captcha) {
      updateParams({
        captcha_token: captcha.get('token'),
        captcha_answer_data: captcha.get('answer_data'),
      });
    }
    _setCaptcha(captcha);
  }, [updateParams]);

  const onInputChange: React.ChangeEventHandler<HTMLInputElement | HTMLTextAreaElement> = useCallback(e => {
    updateParams({ [e.target.name]: e.target.value });
  }, [updateParams]);

  const _usernameAvailable = useMemo(() => {
    return debounce(username => {
      if (!supportsAccountLookup) return;

      const source = refreshCancelToken();

      dispatch(accountLookup(username, source.token))
        .then(account => {
          setUsernameUnavailable(!!account);
        })
        .catch((error) => {
          if (error.response?.status === 404) {
            setUsernameUnavailable(false);
          }
        });

    }, 1000, { trailing: true });
  }, [dispatch, refreshCancelToken, supportsAccountLookup]);

  const usernameAvailable = useCallback(_usernameAvailable, [_usernameAvailable]);

  const onUsernameChange: React.ChangeEventHandler<HTMLInputElement> = useCallback(e => {
    updateParams({ username: e.target.value });
    setUsernameUnavailable(false);
    source.current.cancel();

    usernameAvailable(e.target.value);
  }, [updateParams, setUsernameUnavailable, usernameAvailable]);

  const onCheckboxChange: React.ChangeEventHandler<HTMLInputElement> = useCallback(e => {
    updateParams({ [e.target.name]: e.target.checked });
  }, [updateParams]);

  const onPasswordChange: React.ChangeEventHandler<HTMLInputElement> = useCallback(e => {
    const password = e.target.value;
    onInputChange(e);

    if (password === passwordConfirmation) {
      setPasswordMismatch(false);
    }
  }, [onInputChange, passwordConfirmation]);

  const onPasswordConfirmChange: React.ChangeEventHandler<HTMLInputElement> = useCallback(e => {
    const password = params.get('password', '');
    const passwordConfirmation = e.target.value;
    setPasswordConfirmation(passwordConfirmation);

    if (password === passwordConfirmation) {
      setPasswordMismatch(false);
    }
  }, [params]);

  const passwordsMatch = useCallback(() => {
    return params.get('password', '') === passwordConfirmation;
  }, [params, passwordConfirmation]);


  const onPasswordConfirmBlur: React.ChangeEventHandler<HTMLInputElement> = useCallback(() => {
    setPasswordMismatch(!passwordsMatch());
  }, [passwordsMatch, setPasswordMismatch]);

  const onBirthdayChange = useCallback((birthday: string) => {
    updateParams({ birthday });
  }, [updateParams]);

  const launchModal = useCallback(() => {
    const message = (<>
      {needsConfirmation && <p>
        <FormattedMessage
          id='confirmations.register.needs_confirmation'
          defaultMessage='Please check your inbox at {email} for confirmation instructions. You will need to verify your email address to continue.'
          values={{ email: <strong>{params.get('email')}</strong> }}
        /></p>}
      {needsApproval && <p>
        <FormattedMessage
          id='confirmations.register.needs_approval'
          defaultMessage='Your account will be manually approved by an admin. Please be patient while we review your details.'
        /></p>}
    </>);

    let heading: string | undefined;
    if (needsConfirmation) {
      heading = intl.formatMessage(messages.needsConfirmationHeader);
    } else if (needsApproval) {
      heading = intl.formatMessage(messages.needsApprovalHeader);
    }

    dispatch(openModal('CONFIRM', {
      icon: require('@tabler/icons/check.svg'),
      heading,
      message,
      confirm: intl.formatMessage(messages.close),
    }));
  }, [needsConfirmation, needsApproval, params, dispatch, intl]);

  const postRegisterAction = useCallback(({ access_token }: any) => {
    if (needsConfirmation || needsApproval) {
      // The form stays disabled, but there is nothing left to wait for.
      setAwaitingApproval(true);
      return launchModal();
    } else {
      return dispatch(verifyCredentials(access_token)).then(() => {
        history.push('/');
      });
    }
  }, [needsConfirmation, needsApproval, launchModal, dispatch, history]);

  const refreshCaptcha = useCallback(() => {
    setCaptchaIdempotencyKey(uuidv4());
    updateParams({ captcha_solution: '' });
  }, [setCaptchaIdempotencyKey, updateParams]);



  const onSubmit: React.FormEventHandler = useCallback(() => {
    if (!passwordsMatch()) {
      setPasswordMismatch(true);
      return;
    }

    const normalParams = params.withMutations(params => {
      // Locale for confirmation email
      params.set('locale', locale);

      // Pleroma invites
      if (inviteToken) {
        params.set('token', inviteToken);
      }
    });

    setSubmissionLoading(true);

    dispatch(register(normalParams.toJS()))
      .then(postRegisterAction)
      .catch(() => {
        setSubmissionLoading(false);
      });

    // The captcha just sent is used up: fetch the next one now, in case of error.
    refreshCaptcha();
  }, [passwordsMatch, params, dispatch, postRegisterAction, locale, inviteToken, refreshCaptcha]);

  const isLoading = captcha === undefined || submissionLoading;

  return (
    <Form onSubmit={onSubmit} data-testid='registrations-open'>
      <fieldset disabled={isLoading} className='space-y-3'>
        <FormGroup
          hintText={intl.formatMessage(messages.username_hint)}
          errors={usernameUnavailable ? [intl.formatMessage(messages.usernameUnavailable)] : undefined}
        >
          <Input
            type='text'
            name='username'
            placeholder={intl.formatMessage(messages.username)}
            autoComplete='off'
            autoCorrect='off'
            autoCapitalize='off'
            pattern='^[a-zA-Z\d_-]+'
            onChange={onUsernameChange}
            value={params.get('username', '')}
            hasError={usernameUnavailable}
            required
          />
        </FormGroup>

        <Input
          type='email'
          name='email'
          placeholder={intl.formatMessage(messages.email)}
          autoComplete='off'
          autoCorrect='off'
          autoCapitalize='off'
          onChange={onInputChange}
          value={params.get('email', '')}
          required
        />

        <Input
          type='password'
          name='password'
          placeholder={intl.formatMessage(messages.password)}
          autoComplete='off'
          autoCorrect='off'
          autoCapitalize='off'
          onChange={onPasswordChange}
          value={params.get('password', '')}
          required
        />

        <FormGroup
          errors={passwordMismatch ? [intl.formatMessage(messages.passwordMismatch)] : undefined}
        >
          <Input
            type='password'
            name='password_confirmation'
            placeholder={intl.formatMessage(messages.confirm)}
            autoComplete='off'
            autoCorrect='off'
            autoCapitalize='off'
            onChange={onPasswordConfirmChange}
            onBlur={onPasswordConfirmBlur}
            value={passwordConfirmation}
            required
          />
        </FormGroup>

        {birthdayRequired && (
          <BirthdayInput
            value={params.get('birthday')}
            onChange={onBirthdayChange}
            required
          />
        )}

        {needsApproval && (
          <FormGroup
            labelText={<FormattedMessage id='registration.reason' defaultMessage='Why do you want to join?' />}
            hintText={<FormattedMessage id='registration.reason_hint' defaultMessage='This will help us review your application' />}
          >
            <Textarea
              name='reason'
              maxLength={500}
              onChange={onInputChange}
              value={params.get('reason', '')}
              required
            />
          </FormGroup>
        )}

        <CaptchaField
          captcha={captcha}
          setCaptcha={setCaptcha}
          onChange={onInputChange}
          idempotencyKey={captchaIdempotencyKey}
          name='captcha_solution'
          value={params.get('captcha_solution', '')}
        />

        <FormGroup
          labelText={intl.formatMessage(messages.agreement, { tos: <Link to='/about/tos' target='_blank' key={0}>{intl.formatMessage(messages.tos)}</Link> })}
        >
          <Checkbox
            name='agreement'
            onChange={onCheckboxChange}
            checked={params.get('agreement', false)}
            required
          />
        </FormGroup>

        {supportsEmailList && (
          <FormGroup labelText={intl.formatMessage(messages.newsletter)}>
            <Checkbox
              name='accepts_email_list'
              onChange={onCheckboxChange}
              checked={params.get('accepts_email_list', false)}
            />
          </FormGroup>
        )}

        <FormActions>
          <Button type='submit'>
            {submissionLoading && !awaitingApproval && (
              <span className='mr-2 spinner-current-color' data-testid='signup-spinner'>
                <Spinner size={16} withText={false} />
              </span>
            )}
            <FormattedMessage id='registration.sign_up' defaultMessage='Sign up' />
          </Button>
        </FormActions>
      </fieldset>
    </Form>
  );
};

export default RegistrationForm;
