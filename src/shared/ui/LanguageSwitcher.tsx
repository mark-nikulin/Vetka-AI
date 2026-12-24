import * as React from 'react';
import { Menu } from '@mantine/core';
import { useLanguage } from '../../app/i18n';
import russia from '../../assets/flag-ru.svg';
import unitedStates from '../../assets/flag-us.svg';
import styles from './LanguageSwitcher.module.css';

const languages = {
    ru: { name: 'Русский', code: 'RU', flag: russia },
    en: { name: 'English', code: 'EN', flag: unitedStates },
} as const;

export function LanguageSwitcher() {
    const { language, i18n, t } = useLanguage();
    const selected = languages[language];

    return (
        <Menu position="bottom-end" radius="md" shadow="sm">
            <Menu.Target>
                <button
                    className={styles.trigger}
                    type="button"
                    aria-label={`${t('language.label')}: ${selected.name}`}
                >
                    <img className={styles.flag} src={selected.flag} alt="" />
                    <span>{selected.code}</span>
                    <span className={styles.chevron} aria-hidden="true" />
                </button>
            </Menu.Target>
            <Menu.Dropdown aria-label={t('language.label')}>
                <Menu.RadioGroup
                    value={language}
                    onChange={(value) => {
                        if (value === 'ru' || value === 'en') void i18n.changeLanguage(value);
                    }}
                >
                    {Object.entries(languages).map(([code, option]) => (
                        <Menu.RadioItem
                            key={code}
                            value={code}
                            lang={code}
                            rightSection={<img className={styles.flag} src={option.flag} alt="" />}
                        >
                            {option.name}
                        </Menu.RadioItem>
                    ))}
                </Menu.RadioGroup>
            </Menu.Dropdown>
        </Menu>
    );
}
