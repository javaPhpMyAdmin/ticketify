import type { RevenueCatErrorCode } from '@/lib/revenuecat';

/**
 * `pro` namespace keys for every stable RevenueCat error code. The wrapper
 * owns the codes; the UI owns the translation. Keeping this map pure makes
 * the locale resolution testable without rendering a screen.
 *
 * `as const` preserves each key as a literal type; `satisfies` still checks
 * that every stable code has exactly one key, so the exported type below
 * cannot drift from this single runtime map.
 */
const ERROR_KEYS = {
  NOT_AVAILABLE: 'errorNotAvailable',
  PLAN_NOT_AVAILABLE: 'errorPlanNotAvailable',
  CANCELLED: 'errorPurchaseCancelled',
  NETWORK: 'errorNetwork',
  PAYMENT_DECLINED: 'errorPaymentDeclined',
  PURCHASE_FAILED: 'errorPurchaseFailed',
  RESTORE_FAILED: 'errorRestoreFailed',
  IDENTITY_INVALID: 'errorIdentityInvalid',
  NOT_CONFIGURED: 'errorNotConfigured',
  LINK_FAILED: 'errorLinkFailed',
  UNLINK_FAILED: 'errorUnlinkFailed',
  MANAGE_SUBSCRIPTIONS_FAILED: 'errorManageSubscriptionFailed',
} as const satisfies Readonly<Record<RevenueCatErrorCode, string>>;

/** Every `pro` catalog key the wrapper can ask the UI to resolve. */
export type RevenueCatErrorTranslationKey =
  (typeof ERROR_KEYS)[RevenueCatErrorCode];

/** Stable code → bare catalog key. Always a real key; no optional fallback. */
export function revenueCatErrorKey(
  code: RevenueCatErrorCode,
): RevenueCatErrorTranslationKey {
  return ERROR_KEYS[code];
}

/**
 * Stable code → `pro`-namespaced catalog key for screens whose `t` loads
 * several namespaces. Screens scoped to `pro` alone keep `revenueCatErrorKey()`.
 */
export function revenueCatErrorNamespacedKey(
  code: RevenueCatErrorCode,
): `pro:${RevenueCatErrorTranslationKey}` {
  return `pro:${ERROR_KEYS[code]}`;
}
