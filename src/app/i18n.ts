import i18n from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import en from './locales/en/translation.json';
import ru from './locales/ru/translation.json';

declare module 'i18next' {
    interface CustomTypeOptions {
        resources: { translation: typeof ru };
        strictKeyChecks: true;
    }
}

type Language = 'ru' | 'en';

type CountKind = 'chats' | 'branches' | 'messages';
type HttpErrorKey = keyof typeof ru.http;

const languageKey = 'vetka-language';
const httpErrorKeys: Partial<Record<number, HttpErrorKey>> = {
    400: 'badRequest',
    401: 'unauthorized',
    403: 'forbidden',
    404: 'notFound',
    500: 'serverError',
};

function savedLanguage(): Language {
    try {
        return localStorage.getItem(languageKey) === 'en' ? 'en' : 'ru';
    } catch {
        return 'ru';
    }
}

export function initializeLanguage() {
    i18n.on('languageChanged', (language) => {
        document.documentElement.lang = language;
        try {
            localStorage.setItem(languageKey, language);
        } catch {
        }
    });

    return i18n.use(initReactI18next).init({
        lng: savedLanguage(),
        supportedLngs: ['ru', 'en'],
        fallbackLng: 'ru',
        resources: {
            ru: { translation: ru },
            en: { translation: en },
        },
        interpolation: { escapeValue: false },
    });
}

export function useLanguage() {
    const { t, i18n } = useTranslation();
    const language: Language = i18n.language === 'en' ? 'en' : 'ru';

    function count(kind: CountKind, amount: number) {
        return t(`counts.${kind}`, { count: amount });
    }

    function formatHttpError(status: number) {
        const key = httpErrorKeys[status];
        return key ? `${status} ${t(`http.${key}`)}` : String(status);
    }

    return { language, i18n, t, count, formatHttpError };
}
