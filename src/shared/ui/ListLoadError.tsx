import * as React from 'react';
import { Button } from '@mantine/core';
import { useLanguage } from '../../app/i18n';

export function ListLoadError({ message, errorStatus, onRetry }: {
    message: string;
    errorStatus?: number;
    onRetry: () => void;
}) {
    const { t, formatHttpError } = useLanguage();
    return (
        <div>
            <p role="alert">
                {message}{errorStatus !== undefined && ` (${formatHttpError(errorStatus)})`}
            </p>
            <Button type="button" variant="default" onClick={onRetry}>{t('common.retry')}</Button>
        </div>
    );
}
