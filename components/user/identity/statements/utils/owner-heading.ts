import { createPossessionStr } from "@/helpers/Helpers";
import type { MessageLocale } from "@/i18n/locales";
import { getMessageLocale, t } from "@/i18n/messages";
import "@/i18n/namespaces/profile-identity-statements";

/**
 * The English headings take the owner's name with its possessive ("alice's").
 * A translation words the possession around {name}, so it takes the handle.
 */
export function getOwnerHeading(
  locale: MessageLocale,
  key:
    | "user.profile.identity.statements.heading"
    | "user.profile.identity.statements.walletHeading",
  handle: string | null | undefined
): string {
  const isEnglish = getMessageLocale(locale, key).startsWith("en-");
  return t(locale, key, {
    name: isEnglish ? createPossessionStr(handle ?? null) : (handle ?? ""),
  });
}
