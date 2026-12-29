import { Map as ImmutableMap } from 'immutable';
import React, { useEffect, useCallback } from 'react';
import { useIntl, defineMessages, FormattedMessage } from 'react-intl';

import { fetchCaptcha } from 'soapbox/actions/auth';
import { Stack, Text, Input } from 'soapbox/components/ui';
import { useAppDispatch } from 'soapbox/hooks';

import type { AxiosResponse } from 'axios';

const noOp = () => {};

const messages = defineMessages({
  placeholder: { id: 'registration.captcha.placeholder', defaultMessage: 'Saisissez le texte visible dans l\'image' },
});

interface ICaptchaField {
  name?: string,
  value: string,
  captcha?: ImmutableMap<string, any>,
  setCaptcha?: (captcha) => void,
  onChange?: React.ChangeEventHandler<HTMLInputElement>,
  refreshInterval?: number,
  idempotencyKey: string,
}

const CaptchaField: React.FC<ICaptchaField> = ({
  name,
  value,
  onChange = noOp,
  refreshInterval = 5 * 60 * 1000, // 5 minutes, Pleroma default
  idempotencyKey,
  captcha,
  setCaptcha,
}) => {
  const dispatch = useAppDispatch();

  const getCaptcha = useCallback(async() => {
    if (setCaptcha) setCaptcha(undefined);
    try {
      const response: AxiosResponse = await dispatch(fetchCaptcha());
      const captcha = ImmutableMap<string, any>(response.data);
      setCaptcha(captcha);
    } catch (e) {
      console.error(e);
      if (setCaptcha) setCaptcha(null);
    }
  }, [dispatch, setCaptcha]);

  const onClick: React.MouseEventHandler = useCallback(() => {
    getCaptcha();
  }, [getCaptcha]);

  useEffect(() => {
    getCaptcha();
    let refresh;
    if (refreshInterval) refresh = setInterval(getCaptcha, refreshInterval);
    return () => {
      if (refresh) clearInterval(refresh);
    };
  }, [getCaptcha, refreshInterval, idempotencyKey]);

  switch (captcha?.get('type')) {
    case 'native':
    case 'kocaptcha':
      return (
        <div>
          <Text>
            <FormattedMessage id='registration.captcha.hint' defaultMessage='Click the image to get a new captcha' />
          </Text>

          <NativeCaptchaField
            captcha={captcha}
            onChange={onChange}
            onClick={onClick}
            name={name}
            value={value}
          />
        </div>
      );
    case 'none':
    default:
      return null;
  }
};

interface INativeCaptchaField {
  captcha: ImmutableMap<string, any>,
  onChange: React.ChangeEventHandler<HTMLInputElement>,
  onClick: React.MouseEventHandler,
  name?: string,
  value: string,
}

const NativeCaptchaField: React.FC<INativeCaptchaField> = ({ captcha, onChange, onClick, name, value }) => {
  const intl = useIntl();

  return (
    <Stack space={2}>
      <div className='flex items-center justify-center bg-white w-full border border-solid border-gray-300 dark:border-gray-600 rounded-md'>
        <img alt='captcha' src={captcha.get('url')} onClick={onClick} />
      </div>

      <Input
        type='text'
        placeholder={intl.formatMessage(messages.placeholder)}
        name={name}
        value={value}
        autoComplete='off'
        autoCorrect='off'
        autoCapitalize='off'
        onChange={onChange}
        required
      />
    </Stack>
  );
};

export {
  CaptchaField as default,
  NativeCaptchaField,
};
