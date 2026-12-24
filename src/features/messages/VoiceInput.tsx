import { useEffect, useRef, useState } from 'react';
import styles from './MessageForm.module.css';
import { Button, Group, Modal, NativeSelect, Stack, Text, TextInput } from '@mantine/core';
import { useLanguage } from '../../app/i18n';
import { api, ApiError } from '../../shared/api/client';
import type { Provider } from '../../shared/api/contracts';
import { ChatIcon } from '../../shared/ui/ChatIcon';

type Recognition = {
    lang: string;
    start(): void;
    stop(): void;
    abort(): void;
    onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
    onerror: (event: { error: string }) => void;
    onend: () => void;
};

type SpeechWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
const speech = window as SpeechWindow;
const Recognizer = speech.SpeechRecognition ?? speech.webkitSpeechRecognition;
type VoiceProps = { providers: Provider[]; active?: Provider; onText: (text: string) => void };

export function VoiceInput(props: VoiceProps) {
    const { t } = useLanguage();
    const [opened, setOpened] = useState(false);
    return (
        <>
            <button className={styles.tool} type="button" aria-label={t('voice.title')}
                title={t('voice.title')} onClick={() => setOpened(true)}>
                <ChatIcon name="mic" />
            </button>
            <Modal opened={opened} onClose={() => setOpened(false)} title={t('voice.title')} centered
                closeButtonProps={{ 'aria-label': t('common.close') }}>
                {opened && <Dictation {...props} onText={(text) => {
                    props.onText(text);
                    setOpened(false);
                    document.getElementById('message')?.focus();
                }} />}
            </Modal>
        </>
    );
}

function Dictation({ providers, active, onText }: VoiceProps) {
    const { t, language } = useLanguage();
    const [providerId, setProviderId] = useState(active?.id ?? providers[0]?.id ?? '');
    const provider = providers.find(({ id }) => id === providerId);
    const [model, setModel] = useState('gpt-transcribe');
    const [status, setStatus] = useState<'idle' | 'starting' | 'recording' | 'working'>('idle');
    const [audio, setAudio] = useState<Blob>();
    const [error, setError] = useState('');
    const session = useRef<AbortController | null>(null);
    const stop = useRef<() => void>(() => {});
    const busy = status !== 'idle';
    const supported = provider ? typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia : !!Recognizer;

    useEffect(() => () => session.current?.abort(), []);

    function begin() {
        session.current?.abort();
        session.current = new AbortController();
        setError('');
        return session.current.signal;
    }

    async function start() {
        const signal = begin();
        setAudio(undefined);
        setStatus('starting');
        try {
            if (!provider && Recognizer) {
                const recognition = new Recognizer();
                recognition.lang = language === 'ru' ? 'ru-RU' : 'en-US';
                recognition.onresult = ({ results }) => {
                    if (signal.aborted) return;
                    const text = Array.from(results, (result) => result[0].transcript).join(' ').trim();
                    if (text) onText(text);
                    else setError(t('voice.failed'));
                };
                recognition.onerror = ({ error }) => {
                    if (!signal.aborted) setError(t(error === 'not-allowed' ? 'voice.permission' : 'voice.failed'));
                };
                recognition.onend = () => {
                    if (!signal.aborted) setStatus('idle');
                };
                signal.addEventListener('abort', () => recognition.abort());
                stop.current = () => recognition.stop();
                recognition.start();
            } else {
                const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                const release = () => stream.getTracks().forEach((track) => track.stop());
                if (signal.aborted) return release();
                signal.addEventListener('abort', release);
                const mimeType = ['audio/webm', 'audio/mp4', 'audio/ogg'].find((type) => MediaRecorder.isTypeSupported(type));
                if (!mimeType) throw new Error();
                const recorder = new MediaRecorder(stream, { mimeType });
                const chunks: Blob[] = [];
                recorder.ondataavailable = ({ data }) => chunks.push(data);
                stop.current = () => {
                    if (recorder.state !== 'inactive') recorder.stop();
                    release();
                };
                const timer = window.setTimeout(stop.current, 90000);
                signal.addEventListener('abort', () => window.clearTimeout(timer));
                recorder.onstop = () => {
                    window.clearTimeout(timer);
                    release();
                    if (signal.aborted) return;
                    const recording = new Blob(chunks, { type: mimeType });
                    if (recording.size && recording.size <= 10 * 1024 ** 2) setAudio(recording);
                    else setError(t('voice.failed'));
                    setStatus('idle');
                };
                recorder.onerror = () => {
                    if (signal.aborted) return;
                    session.current?.abort();
                    setStatus('idle');
                    setError(t('voice.failed'));
                };
                recorder.start();
            }
            setStatus('recording');
        } catch {
            if (signal.aborted) return;
            session.current?.abort();
            setStatus('idle');
            setError(t('voice.permission'));
        }
    }

    async function transcribe() {
        if (!audio || !provider) return;
        const signal = begin();
        setStatus('working');
        try {
            const result = await api.transcribe(provider.id, model.trim(), audio, signal);
            if (!signal.aborted) onText(result.text);
        } catch (error) {
            if (signal.aborted) return;
            setError(error instanceof ApiError && error.status === 403 ? t('provider.denied') : t('voice.failed'));
            setStatus('idle');
        }
    }

    return (
        <Stack gap="sm">
            {!!providers.length && <NativeSelect label={t('voice.service')} value={providerId} disabled={busy}
                data={[...providers.map(({ id, endpoint }) => ({ value: id, label: new URL(endpoint).host })),
                    { value: '', label: t('voice.browser') }]}
                onChange={(event) => {
                    setProviderId(event.currentTarget.value);
                    setAudio(undefined);
                    setError('');
                }} />}
            {provider && <TextInput label={t('voice.model')} value={model} maxLength={200} disabled={busy}
                onChange={(event) => setModel(event.currentTarget.value)} />}
            <Text size="sm" c="dimmed">
                {provider ? t('voice.privacy', { destination: new URL(provider.endpoint).host }) : t('voice.browserPrivacy')}
            </Text>
            {supported ? (
                <Group gap="sm">
                    {status === 'recording' ?
                        <Button color="red" onClick={() => stop.current()}>{t('voice.stop')}</Button> :
                        <Button loading={status === 'starting'} disabled={busy} variant={audio ? 'default' : 'filled'}
                            onClick={() => void start()}>{t(audio ? 'voice.again' : 'voice.start')}</Button>}
                    {audio && <Button loading={status === 'working'} disabled={!model.trim() || busy}
                        onClick={() => void transcribe()}>{t('voice.transcribe')}</Button>}
                </Group>
            ) : <Text role="alert" size="sm">{t('voice.unsupported')}</Text>}
            {error && <Text role="alert" size="sm" c="red">{error}</Text>}
        </Stack>
    );
}
