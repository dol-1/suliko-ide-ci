// E4/D-061: own-plugin UI strings, no private BB module or new dependency.
export const EN = {
  panelLabel: "Suliko Hello panel",
  heading: "Suliko Hello",
  description: "SDK panel and typed backend RPC feasibility probe.",
  checkingCompatibility: "Checking BB compatibility…",
  unsupportedPrefix: "Warning: Suliko Hello is off. Running BB:",
  versionUnavailable: "version unavailable",
  unsupportedSuffix: "(not tested).",
  required: "Tested versions:",
  updateOrRestore: "Suliko does not block BB itself.",
  nextStep: "Next step: see the Troubleshooting page in the Suliko docs.",
  pingServer: "Ping server",
  checking: "Checking…",
  connectedAt: "Connected at",
  secretConfigured: "Disposable secret configured:",
  yes: "yes",
  no: "no",
  rpcFailed: "RPC check failed.",
} as const;
export type TextKey = keyof typeof EN;
export type Locale = "en" | "ka";
export const KA: Record<TextKey, string> = {
  panelLabel: "სულიკო ჰელოს პანელი",
  heading: "სულიკო ჰელო",
  description: "SDK პანელისა და ტიპიზებული RPC კავშირის საცდელი შემოწმება.",
  checkingCompatibility: "მოწმდება BB-სთან თავსებადობა…",
  unsupportedPrefix: "გაფრთხილება: სულიკო ჰელო გამორთულია. გაშვებული BB:",
  versionUnavailable: "ვერსია უცნობია",
  unsupportedSuffix: "(შეუმოწმებელი).",
  required: "შემოწმებული ვერსიები:",
  updateOrRestore: "თავად BB-ს სულიკო არ ბლოკავს.",
  nextStep: "შემდეგი ნაბიჯი: ნახეთ გვერდი „პრობლემების მოგვარება“ Suliko-ს დოკუმენტაციაში.",
  pingServer: "სერვერის შემოწმება",
  checking: "მოწმდება…",
  connectedAt: "დაკავშირებულია:",
  secretConfigured: "სატესტო საიდუმლოს კონფიგურაცია:",
  yes: "დიახ",
  no: "არა",
  rpcFailed: "RPC შემოწმება ვერ შესრულდა.",
};
export const MESSAGES: Record<Locale, Record<TextKey, string>> = { en: EN, ka: KA };
export function localeFromLanguage(language: string): Locale {
  return /^ka(?:[-_]|$)/iu.test(language) ? "ka" : "en";
}
export function panelMessages(language: string): Record<TextKey, string> {
  return MESSAGES[localeFromLanguage(language)];
}
// The viewer's own choice wins. Without one, the first Georgian or English entry of the
// browser or OS languages decides, and English is the fallback.
export const LANGUAGE_STORAGE_KEY = "suliko.language";
export function preferredLocale(choice: string | null, languages: readonly string[]): Locale {
  if (choice === "ka" || choice === "en") return choice;
  const first = languages.find((language) => /^(?:ka|en)(?:[-_]|$)/iu.test(language));
  return first !== undefined && /^ka/iu.test(first) ? "ka" : "en";
}
// BB always ships <html lang="en">, so only a Georgian page says anything about the viewer.
export function viewerLanguages(): string[] {
  const page = typeof document !== "undefined" ? document.documentElement.lang : "";
  const browser = typeof navigator !== "undefined" ? navigator.languages ?? [navigator.language] : [];
  return [/^ka(?:[-_]|$)/iu.test(page) ? page : "", ...browser].filter(Boolean);
}
// Storage can be blocked or full; the panel then follows the browser and still switches.
export function readLanguageChoice(): string | null {
  try { return window.localStorage.getItem(LANGUAGE_STORAGE_KEY); } catch { return null; }
}
export function saveLanguageChoice(locale: Locale): void {
  try { window.localStorage.setItem(LANGUAGE_STORAGE_KEY, locale); } catch { /* not persisted */ }
}
