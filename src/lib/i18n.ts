import enMessages from '../../messages/en.json';

export type Messages = typeof enMessages;
export type SupportedLocale = 'en';

const LOCALES: Record<SupportedLocale, Messages> = {
  en: enMessages,
};

export function getMessages(locale: SupportedLocale = 'en'): Messages {
  return LOCALES[locale] ?? enMessages;
}

export function formatMessage(
  template: string,
  values?: Record<string, string | number>,
): string {
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (_match, key: string) => {
    const val = values[key];
    return val !== undefined ? String(val) : `{${key}}`;
  });
}
