/** Dial codes + nationality list for profile / booking forms. */
import { COUNTRY_NAMES, EN_NAME_TO_CODE, NATIONALITY_TO_CODE } from "./countryNames"

export type CountryDial = {
  code: string
  name: string
  dial: string
}

export type NationalityOption = {
  id: string
  label: string
}

export const COUNTRY_DIALS: CountryDial[] = [
  { code: "EG", name: "Egypt", dial: "+20" },
  { code: "SA", name: "Saudi Arabia", dial: "+966" },
  { code: "NG", name: "Nigeria", dial: "+234" },
  { code: "NE", name: "Niger", dial: "+227" },
  { code: "PK", name: "Pakistan", dial: "+92" },
  { code: "BD", name: "Bangladesh", dial: "+880" },
  { code: "ID", name: "Indonesia", dial: "+62" },
  { code: "IN", name: "India", dial: "+91" },
  { code: "TR", name: "Turkey", dial: "+90" },
  { code: "MA", name: "Morocco", dial: "+212" },
  { code: "DZ", name: "Algeria", dial: "+213" },
  { code: "TN", name: "Tunisia", dial: "+216" },
  { code: "AE", name: "United Arab Emirates", dial: "+971" },
  { code: "QA", name: "Qatar", dial: "+974" },
  { code: "KW", name: "Kuwait", dial: "+965" },
  { code: "BH", name: "Bahrain", dial: "+973" },
  { code: "OM", name: "Oman", dial: "+968" },
  { code: "JO", name: "Jordan", dial: "+962" },
  { code: "LB", name: "Lebanon", dial: "+961" },
  { code: "SY", name: "Syria", dial: "+963" },
  { code: "IQ", name: "Iraq", dial: "+964" },
  { code: "YE", name: "Yemen", dial: "+967" },
  { code: "SD", name: "Sudan", dial: "+249" },
  { code: "SO", name: "Somalia", dial: "+252" },
  { code: "ET", name: "Ethiopia", dial: "+251" },
  { code: "KE", name: "Kenya", dial: "+254" },
  { code: "GH", name: "Ghana", dial: "+233" },
  { code: "SN", name: "Senegal", dial: "+221" },
  { code: "ML", name: "Mali", dial: "+223" },
  { code: "TD", name: "Chad", dial: "+235" },
  { code: "GN", name: "Guinea", dial: "+224" },
  { code: "BF", name: "Burkina Faso", dial: "+226" },
  { code: "MR", name: "Mauritania", dial: "+222" },
  { code: "SL", name: "Sierra Leone", dial: "+232" },
  { code: "GM", name: "Gambia", dial: "+220" },
  { code: "CM", name: "Cameroon", dial: "+237" },
  { code: "LY", name: "Libya", dial: "+218" },
  { code: "DJ", name: "Djibouti", dial: "+253" },
  { code: "KM", name: "Comoros", dial: "+269" },
  { code: "TZ", name: "Tanzania", dial: "+255" },
  { code: "UG", name: "Uganda", dial: "+256" },
  { code: "MZ", name: "Mozambique", dial: "+258" },
  { code: "CI", name: "Ivory Coast", dial: "+225" },
  { code: "BJ", name: "Benin", dial: "+229" },
  { code: "TG", name: "Togo", dial: "+228" },
  { code: "ZA", name: "South Africa", dial: "+27" },
  { code: "MY", name: "Malaysia", dial: "+60" },
  { code: "IR", name: "Iran", dial: "+98" },
  { code: "BN", name: "Brunei", dial: "+673" },
  { code: "MV", name: "Maldives", dial: "+960" },
  { code: "GB", name: "United Kingdom", dial: "+44" },
  { code: "FR", name: "France", dial: "+33" },
  { code: "DE", name: "Germany", dial: "+49" },
  { code: "US", name: "United States", dial: "+1" },
  { code: "CA", name: "Canada", dial: "+1" },
  { code: "AU", name: "Australia", dial: "+61" },
  { code: "NL", name: "Netherlands", dial: "+31" },
  { code: "BE", name: "Belgium", dial: "+32" },
  { code: "IT", name: "Italy", dial: "+39" },
  { code: "ES", name: "Spain", dial: "+34" },
  { code: "SE", name: "Sweden", dial: "+46" },
  { code: "NO", name: "Norway", dial: "+47" },
  { code: "DK", name: "Denmark", dial: "+45" },
  { code: "AF", name: "Afghanistan", dial: "+93" },
  { code: "UZ", name: "Uzbekistan", dial: "+998" },
  { code: "KZ", name: "Kazakhstan", dial: "+7" },
  { code: "TJ", name: "Tajikistan", dial: "+992" },
  { code: "TM", name: "Turkmenistan", dial: "+993" },
  { code: "KG", name: "Kyrgyzstan", dial: "+996" },
  { code: "AZ", name: "Azerbaijan", dial: "+994" },
  { code: "AL", name: "Albania", dial: "+355" },
  { code: "BA", name: "Bosnia and Herzegovina", dial: "+387" },
  { code: "XK", name: "Kosovo", dial: "+383" },
  { code: "PS", name: "Palestine", dial: "+970" },
]

export const NATIONALITIES: NationalityOption[] = [
  { id: "Egyptian", label: "Egyptian" },
  { id: "Saudi", label: "Saudi" },
  { id: "Nigerian", label: "Nigerian" },
  { id: "Nigerien", label: "Nigerien" },
  { id: "Pakistani", label: "Pakistani" },
  { id: "Bangladeshi", label: "Bangladeshi" },
  { id: "Indonesian", label: "Indonesian" },
  { id: "Indian", label: "Indian" },
  { id: "Turkish", label: "Turkish" },
  { id: "Moroccan", label: "Moroccan" },
  { id: "Algerian", label: "Algerian" },
  { id: "Tunisian", label: "Tunisian" },
  { id: "Emirati", label: "Emirati" },
  { id: "Qatari", label: "Qatari" },
  { id: "Kuwaiti", label: "Kuwaiti" },
  { id: "Bahraini", label: "Bahraini" },
  { id: "Omani", label: "Omani" },
  { id: "Jordanian", label: "Jordanian" },
  { id: "Lebanese", label: "Lebanese" },
  { id: "Syrian", label: "Syrian" },
  { id: "Iraqi", label: "Iraqi" },
  { id: "Yemeni", label: "Yemeni" },
  { id: "Sudanese", label: "Sudanese" },
  { id: "Somali", label: "Somali" },
  { id: "Ethiopian", label: "Ethiopian" },
  { id: "Kenyan", label: "Kenyan" },
  { id: "Ghanaian", label: "Ghanaian" },
  { id: "Senegalese", label: "Senegalese" },
  { id: "Malian", label: "Malian" },
  { id: "Chadian", label: "Chadian" },
  { id: "Guinean", label: "Guinean" },
  { id: "Burkinabe", label: "Burkinabe" },
  { id: "Mauritanian", label: "Mauritanian" },
  { id: "Sierra Leonean", label: "Sierra Leonean" },
  { id: "Gambian", label: "Gambian" },
  { id: "Cameroonian", label: "Cameroonian" },
  { id: "Libyan", label: "Libyan" },
  { id: "Djiboutian", label: "Djiboutian" },
  { id: "Comorian", label: "Comorian" },
  { id: "Tanzanian", label: "Tanzanian" },
  { id: "Ugandan", label: "Ugandan" },
  { id: "Mozambican", label: "Mozambican" },
  { id: "Ivorian", label: "Ivorian" },
  { id: "Beninese", label: "Beninese" },
  { id: "Togolese", label: "Togolese" },
  { id: "South African", label: "South African" },
  { id: "Malaysian", label: "Malaysian" },
  { id: "Iranian", label: "Iranian" },
  { id: "Bruneian", label: "Bruneian" },
  { id: "Maldivian", label: "Maldivian" },
  { id: "British", label: "British" },
  { id: "French", label: "French" },
  { id: "German", label: "German" },
  { id: "American", label: "American" },
  { id: "Canadian", label: "Canadian" },
  { id: "Australian", label: "Australian" },
  { id: "Dutch", label: "Dutch" },
  { id: "Belgian", label: "Belgian" },
  { id: "Italian", label: "Italian" },
  { id: "Spanish", label: "Spanish" },
  { id: "Swedish", label: "Swedish" },
  { id: "Norwegian", label: "Norwegian" },
  { id: "Danish", label: "Danish" },
  { id: "Afghan", label: "Afghan" },
  { id: "Uzbek", label: "Uzbek" },
  { id: "Kazakh", label: "Kazakh" },
  { id: "Tajik", label: "Tajik" },
  { id: "Turkmen", label: "Turkmen" },
  { id: "Kyrgyz", label: "Kyrgyz" },
  { id: "Azerbaijani", label: "Azerbaijani" },
  { id: "Albanian", label: "Albanian" },
  { id: "Bosnian", label: "Bosnian" },
  { id: "Kosovar", label: "Kosovar" },
  { id: "Palestinian", label: "Palestinian" },
]

const LOCALE_TO_COUNTRY: Record<string, string> = {
  EG: "EG",
  SA: "SA",
  NG: "NG",
  NE: "NE",
  PK: "PK",
  BD: "BD",
  ID: "ID",
  IN: "IN",
  TR: "TR",
  MA: "MA",
  DZ: "DZ",
  TN: "TN",
  AE: "AE",
  QA: "QA",
  KW: "KW",
  BH: "BH",
  OM: "OM",
  JO: "JO",
  LB: "LB",
  SY: "SY",
  IQ: "IQ",
  YE: "YE",
  SD: "SD",
  SO: "SO",
  ET: "ET",
  KE: "KE",
  GH: "GH",
  SN: "SN",
  ML: "ML",
  TD: "TD",
  GN: "GN",
  BF: "BF",
  MR: "MR",
  SL: "SL",
  GM: "GM",
  CM: "CM",
  LY: "LY",
  DJ: "DJ",
  KM: "KM",
  TZ: "TZ",
  UG: "UG",
  MZ: "MZ",
  CI: "CI",
  BJ: "BJ",
  TG: "TG",
  ZA: "ZA",
  MY: "MY",
  IR: "IR",
  BN: "BN",
  MV: "MV",
  GB: "GB",
  UK: "GB",
  FR: "FR",
  DE: "DE",
  US: "US",
  CA: "CA",
  AU: "AU",
  NL: "NL",
  BE: "BE",
  IT: "IT",
  ES: "ES",
  SE: "SE",
  NO: "NO",
  DK: "DK",
  AF: "AF",
  UZ: "UZ",
  KZ: "KZ",
  TJ: "TJ",
  TM: "TM",
  KG: "KG",
  AZ: "AZ",
  AL: "AL",
  BA: "BA",
  XK: "XK",
  PS: "PS",
}

export function getCountryByCode(code: string) {
  return COUNTRY_DIALS.find(c => c.code === code) ?? COUNTRY_DIALS[0]
}

export function getCountryByDial(dial: string) {
  const normalized = dial.startsWith("+") ? dial : `+${dial}`
  return COUNTRY_DIALS.find(c => c.dial === normalized) ?? null
}

/** Best-effort device region → dial country (defaults to Egypt). */
export function detectDefaultCountryCode(): string {
  try {
    const locale =
      Intl.DateTimeFormat().resolvedOptions().locale ||
      (typeof navigator !== "undefined" ? navigator.language : "en-EG")
    const region = locale.split(/[-_]/).pop()?.toUpperCase() || ""
    if (region && LOCALE_TO_COUNTRY[region]) return LOCALE_TO_COUNTRY[region]
  } catch {
    // ignore
  }
  return "EG"
}

export function digitsOnly(value: string) {
  return value.replace(/\D/g, "")
}

/** Split a stored phone like "+201234567890" into dial + local digits. */
export function parseStoredPhone(stored: string | null | undefined): {
  countryCode: string
  localNumber: string
} {
  const raw = String(stored || "").trim()
  if (!raw) {
    return { countryCode: detectDefaultCountryCode(), localNumber: "" }
  }

  const withPlus = raw.startsWith("+") ? raw : raw.startsWith("00") ? `+${raw.slice(2)}` : raw
  if (withPlus.startsWith("+")) {
    // Longest dial match first
    const sorted = [...COUNTRY_DIALS].sort((a, b) => b.dial.length - a.dial.length)
    for (const country of sorted) {
      if (withPlus.startsWith(country.dial)) {
        return {
          countryCode: country.code,
          localNumber: digitsOnly(withPlus.slice(country.dial.length)),
        }
      }
    }
  }

  return {
    countryCode: detectDefaultCountryCode(),
    localNumber: digitsOnly(raw),
  }
}

export function formatFullPhone(countryCode: string, localNumber: string) {
  const country = getCountryByCode(countryCode)
  const local = digitsOnly(localNumber).replace(/^0+/, "")
  if (!local) return ""
  return `${country.dial}${local}`
}

// ─── Names in the app language ───

function langOf(language: string | undefined) {
  return String(language || "en").split("-")[0].toLowerCase()
}

/** Country name for a code (e.g. "NG") in the app language; English if not translated. */
export function countryName(code: string, language?: string) {
  const lang = langOf(language)
  const en = COUNTRY_DIALS.find(c => c.code === code)?.name ?? code
  if (lang === "en") return en
  return COUNTRY_NAMES[lang]?.[code] ?? en
}

/** Country code for an English name ("Nigeria", "UAE"), or null. */
export function countryCodeFromName(name: string | null | undefined) {
  return EN_NAME_TO_CODE[String(name || "").trim().toLowerCase()] ?? null
}

/** Translate a free-text English country name if we know it; otherwise return it unchanged. */
export function localizeCountryName(name: string, language?: string) {
  const code = countryCodeFromName(name)
  return code ? countryName(code, language) : name
}

/**
 * Label for a saved nationality ("Egyptian").
 * English keeps the nationality word; other languages show the country name (e.g. "مصر").
 */
export function nationalityLabel(id: string, language?: string) {
  const lang = langOf(language)
  if (lang === "en") return id
  const code = NATIONALITY_TO_CODE[id]
  return code ? countryName(code, lang) : id
}

// ─── Lists for forms: A to Z in the user's language ─────────────────────────
// (COUNTRY_DIALS and NATIONALITIES keep their original order: other code relies on it.)

function collator(language?: string) {
  try {
    return new Intl.Collator(langOf(language), { sensitivity: "base" })
  } catch {
    return new Intl.Collator("en", { sensitivity: "base" })
  }
}

/** All countries sorted A–Z by their name in the app language (e.g. Arabic order in Arabic). */
export function countriesByName(language?: string): CountryDial[] {
  const c = collator(language)
  return [...COUNTRY_DIALS].sort((a, b) => c.compare(countryName(a.code, language), countryName(b.code, language)))
}

/** All nationalities sorted A–Z by the label shown in the app language. */
export function nationalitiesByName(language?: string): NationalityOption[] {
  const c = collator(language)
  return [...NATIONALITIES].sort((a, b) => c.compare(nationalityLabel(a.id, language), nationalityLabel(b.id, language)))
}
