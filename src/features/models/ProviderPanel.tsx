import { useEffect, useState } from 'react';
import { Button, Group, NativeSelect, ScrollArea, Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import { api, ApiError } from '../../shared/api/client';
import { apiUrl } from '../../shared/api/config';
import type { Connections, Provider } from '../../shared/api/contracts';
import { useLanguage } from '../../app/i18n';
import { ChatIcon } from '../../shared/ui/ChatIcon';
import styles from './ModelBrowser.module.css';

type Props = {
    data: Connections;
    active?: Provider;
    onChange: (data: Connections) => void;
    onSelect: (model: string, id: string) => void;
};

export function ProviderPanel({ data, active, onChange, onSelect }: Props) {
    const { t } = useLanguage();
    const [endpoint, setEndpoint] = useState(active?.endpoint ?? data.providers[0]?.endpoint ?? data.endpoints[0]);
    const [busy, setBusy] = useState(false);
    const [editing, setEditing] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const [error, setError] = useState('');
    const provider = data.providers.find((item) => item.endpoint === endpoint);
    const url = new URL(apiUrl('providers'));
    const safe = window.isSecureContext && (url.protocol === 'https:' || ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname));

    async function change(key?: string) {
        setBusy(true);
        setError('');
        try {
            const providers = data.providers.filter((item) => item.endpoint !== endpoint);
            if (key) providers.push(await api.connect(endpoint, key));
            else if (provider) await api.disconnect(provider.id);
            onChange({ ...data, providers });
            setEditing(false);
            setConfirming(false);
        } catch (error) {
            setError(error instanceof ApiError ? error.message : t('common.saveFailed'));
        } finally {
            setBusy(false);
        }
    }

    return (
        <Stack gap="sm">
            <NativeSelect label={t('provider.service')} value={endpoint} disabled={busy}
                data={data.endpoints.map((value) => ({ value, label: value.replace(/^https?:\/\//, '') + (data.providers.some((p) => p.endpoint === value) ? ' ✓' : '') }))}
                onChange={(event) => {
                    setEndpoint(event.currentTarget.value);
                    setEditing(false);
                    setConfirming(false);
                    setError('');
                }} />
            {!provider || editing ? (
                <form key={endpoint} autoComplete="off" onSubmit={(event) => {
                    event.preventDefault();
                    const input = event.currentTarget.elements.namedItem('token') as HTMLInputElement;
                    if (input.value.trim()) void change(input.value.trim());
                    input.value = '';
                }}>
                    <Stack gap="sm">
                        <TextInput label={t('provider.key')} name="token" type="password" autoComplete="off" required
                            maxLength={4096} disabled={busy || !safe} spellCheck={false} />
                        <Text size="sm" c="dimmed">{t(safe ? 'provider.privacy' : 'provider.insecure')}</Text>
                        <Group>
                            <Button type="submit" loading={busy} disabled={!safe}>{t('provider.save')}</Button>
                            {provider && <Button variant="subtle" disabled={busy} onClick={() => setEditing(false)}>{t('common.cancel')}</Button>}
                        </Group>
                    </Stack>
                </form>
            ) : confirming ? (
                <Group>
                    <Text size="sm">{t('provider.confirm')}</Text>
                    <Button color="red" loading={busy} onClick={() => void change()}>{t('common.delete')}</Button>
                    <Button variant="default" disabled={busy} onClick={() => setConfirming(false)}>{t('common.cancel')}</Button>
                </Group>
            ) : (
                <>
                    <Group gap="xs">
                        <Button size="compact-sm" variant="subtle" onClick={() => setEditing(true)}>{t('provider.replace')}</Button>
                        <Button size="compact-sm" variant="subtle" color="red" onClick={() => setConfirming(true)}>{t('provider.remove')}</Button>
                    </Group>
                    <RemoteModels key={provider.id} provider={provider} onSelect={onSelect} />
                </>
            )}
            {error && <Text c="red" role="alert" size="sm">{error}</Text>}
        </Stack>
    );
}

function RemoteModels({ provider, onSelect }: Pick<Props, 'onSelect'> & { provider: Provider }) {
    const { t } = useLanguage();
    const [models, setModels] = useState<string[]>();
    const [error, setError] = useState('');
    const [query, setQuery] = useState('');
    const id = query.trim();
    const results = models?.filter((model) => model.toLowerCase().includes(id.toLowerCase()));
    useEffect(() => {
        const controller = new AbortController();
        void api.remoteModels(provider.id, controller.signal).then(({ models }) => {
            if (!controller.signal.aborted) setModels(models);
        }).catch((error) => {
            if (!controller.signal.aborted) setError(t(error instanceof ApiError && error.status === 403 ? 'provider.denied' : 'provider.manual'));
        });
        return () => controller.abort();
    }, [provider.id, t]);
    return (
        <Stack gap="xs">
            <Text size="sm" c="dimmed">{t('provider.scope')}</Text>
            <form className={styles.search} onSubmit={(event) => {
                event.preventDefault();
                if (id) onSelect(id, provider.id);
            }}>
                <TextInput value={query} maxLength={200} aria-label={t('provider.search')} placeholder={t('provider.search')}
                    onChange={(event) => setQuery(event.currentTarget.value)} leftSection={<ChatIcon name="search" />} />
                <Button type="submit" disabled={!id}>{t('models.select')}</Button>
            </form>
            {error ? <Text role="alert" size="sm">{error}</Text> : !results ? <Text role="status">{t('models.loading')}</Text> :
                !results.length ? <Text size="sm">{t('provider.manual')}</Text> : (
                    <ScrollArea.Autosize mah={230}>
                        <ul className={styles.results}>
                            {results.map((model) => (
                                <li key={model}>
                                    <UnstyledButton className={styles.result} onClick={() => onSelect(model, provider.id)}>
                                        {model}<ChatIcon name="chevron" />
                                    </UnstyledButton>
                                </li>
                            ))}
                        </ul>
                    </ScrollArea.Autosize>
                )}
        </Stack>
    );
}
