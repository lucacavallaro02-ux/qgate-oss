import { getRequestConfig } from "next-intl/server";
import { DEFAULT_LOCALE, isLocale } from "./config";

export default getRequestConfig(async ({ locale: explicit, requestLocale }) => {
  // An explicit locale (getTranslations({ locale }), getMessages({ locale })) wins over the request's.
  const requested = explicit ?? (await requestLocale);
  const locale = isLocale(requested) ? requested : DEFAULT_LOCALE;
  // Only the active locale's dictionary is loaded and sent to the client.
  const messages = (await import(`./messages/${locale}.json`)).default;
  return { locale, messages };
});
