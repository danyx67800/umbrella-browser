import { isLanguageCode, SUPPORTED_LANGUAGES, type LanguageCode } from '../../runtime/languages.ts';
import { translate } from '../i18n.ts';

type Props = {
  id: string;
  language: LanguageCode;
  onChange: (language: LanguageCode) => void;
  className?: string;
};

export default function LanguageSelect({ id, language, onChange, className = '' }: Props) {
  return (
    <label className={`language-select-field ${className}`} htmlFor={id}>
      <strong>{translate(language, 'Lingua')}</strong>
      <select id={id} value={language} onChange={(event) => {
        const selected = event.target.value;
        if (isLanguageCode(selected)) onChange(selected);
      }}>
        {SUPPORTED_LANGUAGES.map(({ code, label }) => <option key={code} value={code}>{label}</option>)}
      </select>
    </label>
  );
}
