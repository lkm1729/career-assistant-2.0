import { useUi } from './ui-locale';

export type HistoryLanguage = 'zh' | 'en' | 'bilingual' | 'unknown';
export type LanguageFilter = 'all' | HistoryLanguage;
const names = {
  all: '全部语言',
  zh: '中文',
  en: 'English',
  bilingual: '中英双语',
  unknown: '未记录语言',
};

export function HistoryLanguage({
  value,
  available,
  onChange,
  disabled,
}: {
  value: LanguageFilter;
  available: readonly HistoryLanguage[];
  onChange: (value: LanguageFilter) => void;
  disabled?: boolean;
}) {
  const t = useUi();
  return (
    <label className="history-language">
      {t('历史版本语言')}{' '}
      <select
        className="themed-field"
        aria-label={t('历史版本语言')}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as LanguageFilter)}
      >
        <option value="all">{t(names.all)}</option>
        <option value="zh">{names.zh}</option>
        <option value="en">{names.en}</option>
        {(['bilingual', 'unknown'] as const)
          .filter((key) => available.includes(key) || value === key)
          .map((key) => (
            <option key={key} value={key}>
              {t(names[key])}
            </option>
          ))}
      </select>
    </label>
  );
}

export function HistoryLanguageName({ value }: { value: HistoryLanguage }) {
  const t = useUi();
  return <>{t(names[value])}</>;
}
