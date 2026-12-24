import { useEffect, useRef, useState } from 'react';
import { Button, Group, Modal, NativeSelect, Progress, ScrollArea, SegmentedControl, Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { ChatIcon } from '../../shared/ui/ChatIcon';
import { useLanguage } from '../../app/i18n';
import { api, ApiError } from '../../shared/api/client';
import { ProviderPanel } from './ProviderPanel';
import type { Connections, Provider, ModelDownload } from '../../shared/api/contracts';
import styles from './ModelBrowser.module.css';

type Props = {
    opened: boolean;
    installed: string[];
    activeModel: string;
    onClose: () => void;
    onSelect: (model: string, id?: string) => void;
    connections?: Connections;
    provider?: Provider;
    onChange: (data: Connections) => void;
    connectionError: boolean;
    reload: () => void;
    onInstalled: (model: string) => void;
};

export function ModelBrowser({ opened, installed, activeModel, onClose, onSelect, onInstalled,
    connections, provider, onChange, connectionError, reload }: Props) {
    const { t } = useLanguage();
    const compact = useMediaQuery('(max-width: 480px)');
    const [tab, setTab] = useState<string>();
    const remote = (tab ?? (provider ? 'api' : 'local')) === 'api';
    const showLocal = opened && !remote;
    const [query, setQuery] = useState('');
    const [search, setSearch] = useState({ query: '' });
    const [results, setResults] = useState<string[]>();
    const [searchError, setSearchError] = useState(false);
    const [family, setFamily] = useState<{ name: string } | null>(null);
    const [variants, setVariants] = useState<string[]>();
    const [variantError, setVariantError] = useState(false);
    const [model, setModel] = useState('');
    const [pull, setPull] = useState<ModelDownload | null>(null);
    const [starting, setStarting] = useState(false);
    const [pullError, setPullError] = useState('');
    const notified = useRef<string | null>(null);
    const downloading = pull?.status === 'downloading';
    const downloadModel = pull?.model;
    const total = pull?.total ?? 0;
    const progress = total > 0 ? Math.min(100, Math.round(100 * (pull?.completed ?? 0) / total)) : 0;
    const term = query.trim();
    const matchingInstalled = installed.filter((name) => name.toLowerCase().includes(term.toLowerCase()));
    const explicitName = /^[a-z0-9][a-z0-9._-]*(?:[/:][a-z0-9][a-z0-9._-]*){0,2}$/i.test(term)
        && (term.includes(':') || term.includes('/') || searchError || results?.length === 0);

    useEffect(() => {
        if (!showLocal) return;
        const controller = new AbortController();
        void api.searchModels(search.query, controller.signal).then(({ models }) => {
            if (controller.signal.aborted) return;
            setSearchError(false);
            setResults(models);
        }).catch(() => {
            if (!controller.signal.aborted) setSearchError(true);
        });
        return () => controller.abort();
    }, [showLocal, search]);

    useEffect(() => {
        if (!family || !showLocal) return;
        const controller = new AbortController();
        void api.modelVariants(family.name, controller.signal).then(({ models }) => {
            if (controller.signal.aborted) return;
            setVariantError(false);
            setVariants(models);
            setModel(models[0] ?? '');
        }).catch(() => {
            if (!controller.signal.aborted) setVariantError(true);
        });
        return () => controller.abort();
    }, [showLocal, family]);

    useEffect(() => {
        if (!showLocal) return;
        const controller = new AbortController();
        void api.modelDownload(controller.signal).then(({ pull }) => {
            if (!controller.signal.aborted) setPull(pull);
        }).catch(() => {});
        return () => controller.abort();
    }, [showLocal]);

    useEffect(() => {
        if (!downloading || !downloadModel) return;
        const controller = new AbortController();
        let timer: number;
        async function poll() {
            try {
                const { pull } = await api.modelDownload(controller.signal);
                if (controller.signal.aborted) return;
                setPull(pull);
                if (pull?.status !== 'downloading') return;
            } catch {
                if (controller.signal.aborted) return;
            }
            timer = window.setTimeout(poll, 1000);
        }
        timer = window.setTimeout(poll, 600);
        return () => {
            controller.abort();
            window.clearTimeout(timer);
        };
    }, [downloading, downloadModel]);

    useEffect(() => {
        if (pull?.status === 'ready' && notified.current !== pull.model) {
            notified.current = pull.model;
            if (!installed.includes(pull.model)) {
                if (remote || provider) reload();
                else onInstalled(pull.model);
            }
        }
    }, [pull, installed, onInstalled, remote, provider, reload]);

    function chooseFamily(name: string) {
        setFamily(name ? { name } : null);
        setVariants(undefined);
        setVariantError(false);
        setModel('');
    }

    async function download(name: string) {
        if (starting || downloading) return;
        notified.current = null;
        setStarting(true);
        setPullError('');
        try {
            const { pull } = await api.downloadModel(name);
            setPull(pull);
        } catch (error) {
            setPullError(error instanceof ApiError ? error.message : t('models.downloadFailed'));
        } finally {
            setStarting(false);
        }
    }

    function close() {
        setTab(undefined);
        onClose();
    }

    function select(name: string, id?: string) {
        onSelect(name, id);
        close();
    }

    return (
        <Modal opened={opened} onClose={close} title={t('models.library')} centered fullScreen={compact}
            closeButtonProps={{ 'aria-label': t('common.close') }}>
            <SegmentedControl mb="md" fullWidth value={remote ? 'api' : 'local'} onChange={setTab}
                data={[{ value: 'local', label: 'Ollama' }, { value: 'api', label: 'OpenAI API' }]} />
            {remote ? (
                connections ? <ProviderPanel data={connections} active={provider} onChange={(data) => {
                    setTab('api');
                    onChange(data);
                }} onSelect={select} /> :
                    connectionError ? <Button onClick={reload}>{t('common.retry')}</Button> :
                        <Text role="status">{t('models.loading')}</Text>
            ) : <Stack gap="sm">
                <form onSubmit={(event) => {
                    event.preventDefault();
                    setResults(undefined);
                    setSearchError(false);
                    chooseFamily('');
                    setSearch({ query: query.trim() });
                }}>
                    <div className={styles.search}>
                        <TextInput aria-label={t('models.search')} placeholder={t('models.search')} value={query} maxLength={100}
                            leftSection={<ChatIcon name="search" />} data-autofocus={!compact || undefined}
                            onChange={(event) => setQuery(event.currentTarget.value)} />
                        <Button type="submit">{t('models.find')}</Button>
                    </div>
                </form>
                {matchingInstalled.length > 0 && (
                    <Stack gap={4}>
                        <Text size="sm">{t('models.installed')}</Text>
                        <Group gap="xs">
                            {matchingInstalled.map((name) => (
                                <Button key={name} type="button" size="compact-sm" variant={name === activeModel ? 'light' : 'default'}
                                    className={styles.installed} aria-pressed={name === activeModel} title={name} onClick={() => select(name)}>
                                    {name}
                                </Button>
                            ))}
                        </Group>
                    </Stack>
                )}
                {searchError && <Text role="alert">{t('models.searchFailed')}</Text>}
                {!searchError && !results && <Text role="status">{t('models.loading')}</Text>}
                {results?.length === 0 && <Text role="status">{t('models.noResults')}</Text>}
                {!!results?.length && (
                    <ScrollArea.Autosize mah={180}>
                        <ul className={styles.results}>
                            {results.map((name) => (
                                <li key={name}>
                                    <UnstyledButton type="button" className={styles.result} aria-pressed={name === family?.name}
                                        onClick={() => { if (name !== family?.name || variantError) chooseFamily(name); }}>
                                        <span>{name}</span><ChatIcon name="chevron" />
                                    </UnstyledButton>
                                </li>
                            ))}
                        </ul>
                    </ScrollArea.Autosize>
                )}
                {family && (
                    variantError ? (
                        <Group>
                            <Text role="alert">{t('models.variantsFailed')}</Text>
                            <Button type="button" variant="subtle" onClick={() => chooseFamily(family.name)}>{t('common.retry')}</Button>
                        </Group>
                    ) :
                        !variants ? <Text role="status">{t('models.loading')}</Text> :
                            variants.length === 0 ? <Text role="status">{t('models.noResults')}</Text> : (
                                <Group align="end">
                                    <NativeSelect label={t('models.version')} value={model} data={variants} className={styles.variants}
                                        onChange={(event) => setModel(event.currentTarget.value)} />
                                    {installed.includes(model) ? (
                                        <Button type="button" onClick={() => select(model)}>{t('models.select')}</Button>
                                    ) : (
                                        <Button type="button" disabled={!model || downloading} loading={starting} onClick={() => void download(model)}>
                                            {t('models.download')}
                                        </Button>
                                    )}
                                </Group>
                            )
                )}
                {explicitName && (
                    <Button type="button" variant="subtle" disabled={starting || downloading} className={styles.installed} onClick={() => void download(term)}>
                        {t('models.downloadExact', { model: term })}
                    </Button>
                )}
                {downloading && (
                    <Stack gap={4}>
                        <Text role="status">{t('models.downloading', { model: downloadModel })}{total > 0 ? ` · ${progress}%` : ''}</Text>
                        {total > 0 && <Progress value={progress} aria-label={t('models.progress')} />}
                    </Stack>
                )}
                {pull?.status === 'ready' && <Text role="status">{t('models.ready', { model: pull.model })}</Text>}
                {(pullError || pull?.error) && <Text role="alert">{pullError || pull?.error}</Text>}
            </Stack>}
        </Modal>
    );
}
