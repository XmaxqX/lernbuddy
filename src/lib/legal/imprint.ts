import { publicEnv } from "../public-env";
import { type LegalLocale, type LegalText, operator } from "./text";

/** § 5 ECG, § 63 GewO and § 25 MedienG in Austria, § 5 DDG in Germany. */
export function imprint(locale: LegalLocale): LegalText {
  const de = locale === "de";
  const { name, address, email } = operator(locale);
  const { contactPhone: phone, uidNumber, operatorDetails } = publicEnv;
  const more = operatorDetails
    .split("|")
    .map((line) => line.trim())
    .filter(Boolean);
  return {
    title: de ? "Impressum" : "Legal notice",
    intro: de
      ? "Angaben nach § 5 ECG, § 63 GewO und § 25 MedienG (Österreich) und § 5 DDG (Deutschland)."
      : "Information required by § 5 ECG, § 63 GewO and § 25 MedienG (Austria) and § 5 DDG (Germany).",
    sections: [
      { title: de ? "Betreiber und Medieninhaber" : "Operator and media owner", paragraphs: [name, address] },
      {
        title: de ? "Kontakt" : "Contact",
        paragraphs: [`E-Mail: ${email}`, ...(phone ? [`${de ? "Telefon" : "Phone"}: [${phone}](tel:${phone.replace(/[^+\d]/g, "")})`] : [])],
      },
      {
        title: de ? "Unternehmensgegenstand" : "Line of business",
        paragraphs: [de ? "Lernhilfe mit künstlicher Intelligenz über das Internet" : "Tutoring with artificial intelligence over the internet"],
      },
      ...(uidNumber ? [{ title: de ? "UID-Nummer" : "VAT number", paragraphs: [uidNumber] }] : []),
      ...(more.length > 0 ? [{ title: de ? "Weitere Angaben" : "Further details", paragraphs: more }] : []),
    ],
  };
}
