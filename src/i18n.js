import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import Backend from 'i18next-http-backend';
import LanguageDetector from 'i18next-browser-languagedetector';

i18n
  .use(Backend) // Loads translations from your server/public folder
  .use(LanguageDetector) // Detects user's OS language automatically
  .use(initReactI18next) // Passes the i18n instance to React
  .init({
    fallbackLng: 'en', // Default to English if detection fails
    debug: false,
    interpolation: {
      escapeValue: false, // React already safes from XSS
    },
    backend: {
      loadPath: './locales/{{lng}}/{{ns}}.json', // Path to translation files
    }
  });

export default i18n;