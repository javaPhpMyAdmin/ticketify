import { router, Stack, useLocalSearchParams } from 'expo-router';
import { getLocales } from 'expo-localization';
import LottieView from 'lottie-react-native';
import {
  Component,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Animated,
  Image,
  ScrollView,
  StyleSheet,
  TextInput,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  Card,
  Chip,
  Fab,
  Icon,
  IconButton,
  Pressable,
  ProgressOverlay,
  Text,
  View,
} from '@/components';
import { useSessionUser } from '@/features/auth';
import { useCategoryCatalog } from '@/features/categories';
import { RenameItemModal, sanitizeItemName } from '@/features/items';
import {
  buildFeedRow,
  CategoryPickerModal,
  CARD_TYPE_LABEL_KEYS,
  CurrencyPickerModal,
  PAYMENT_METHOD_KEYS,
  PAYMENT_METHOD_LABEL_KEYS,
  QUOTA_ERROR_MESSAGE,
  QuotaExceededError,
  ReceiptItemsList,
  reviewItemsToFeedItems,
  SAVE_ERROR_MESSAGE,
  saveReceipt,
  categoryChipsReady,
  createCategoryDeleteHandler,
  updateReceipt,
  useReceiptDraftActions,
  useReceiptDraftDraft,
  useScanTicket,
} from '@/features/tickets';
import {
  formatCurrency,
  formatDate,
  SUPPORTED_CURRENCIES,
  todayLocalISO,
  type SupportedCurrency,
} from '@/lib/format';
import { codesForRegion } from '@/i18n/detector';
import { useLocaleStore } from '@/i18n/stores/useLocaleStore';
import {
  getSignedReceiptPhotoUrl,
  resolveReceiptPhotoPath,
} from '@/lib/supabase/receipt-photo';
import { useDialogStore } from '@/stores/use-dialog-store';
import { useReceiptsStore } from '@/stores/use-receipts-store';
import { useSettingsStore } from '@/stores/use-settings-store';
import { useToastStore } from '@/stores/use-toast-store';
import { colors, radii, spacing, typography } from '@/theme';
import type { ReviewItem } from '@/types';

/** Capitalizes the first letter of the brand for display. */
function capitalize(value: string): string {
  return value.length > 0
    ? value.charAt(0).toUpperCase() + value.slice(1)
    : value;
}

/**
 * O(1) membership in the ONE catalog. `SupportedCurrency` is a literal union,
 * so `SUPPORTED_CURRENCIES.includes(code: string)` is a `tsc` error; this Set
 * keeps the review screen's subset fold honest without a cast.
 */
const SUPPORTED_CURRENCY_CODES: ReadonlySet<string> = new Set(SUPPORTED_CURRENCIES);

/**
 * Catches a render throw from LottieView when the native module is
 * unavailable: the processing phase falls back to a static placeholder
 * instead of blanking the whole screen.
 */
class LottieErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

interface MarchingLabelProps {
  label: string;
  textStyle: StyleProp<TextStyle>;
  /** Space between words; also becomes the gap before the first dot. */
  wordGap: number;
  dotOpacity: Animated.Value[];
}

/**
 * A status label whose marching dots stay INLINE after the last word, even
 * when the label wraps. A single <Text> label makes the dot siblings sit
 * after a full-width text box, so a long translation (pt-BR "Processando
 * comprovante") pushes them to the screen edge. Rendering one Text per word
 * lets the dots flow with the text and wrap right after the final word.
 * The dots remain separate native nodes so their opacity animates reliably.
 */
function MarchingLabel({
  label,
  textStyle,
  wordGap,
  dotOpacity,
}: MarchingLabelProps) {
  return (
    <View
      style={styles.parsingRow}
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
    >
      {label.split(' ').map((word, index) => (
        <Text
          key={`${word}-${index}`}
          style={[textStyle, { marginRight: wordGap }]}
        >
          {word}
        </Text>
      ))}
      {dotOpacity.map((dot, index) => (
        <Animated.Text
          key={index}
          style={[textStyle, styles.parsingDot, { opacity: dot }]}
        >
          .
        </Animated.Text>
      ))}
    </View>
  );
}

export default function ReviewReceiptScreen() {
  const { t } = useTranslation(['tickets', 'a11y', 'common']);
  const params = useLocalSearchParams<{ id: string }>();
  const { userId } = useSessionUser();
  // Edit mode only when the route id matches the stored editing id: the
  // camera flow pushes a fresh temp id that never equals a purchase uuid,
  // so a stale edit session can't hijack a new scan.
  const editingId = useReceiptsStore((s) => s.editingId);
  const editingMode = editingId !== null && editingId === params.id;
  // Unit switcher write slice (money-integrity slice B): the review screen
  // patches ONLY draft.currency through the generic merge — the same seam
  // useScanTicket uses to seed the parsed draft.
  const updateDraft = useReceiptsStore((s) => s.updateDraft);
  // The receipt is denominated in the user's currency setting (default
  // UYU), the same store Home/History read — never a hardcoded code.
  const currency = useSettingsStore((s) => s.currency);
  // c2: the chip row is a SUBSET folded from three inputs — the current unit,
  // the recents ring (the store is the in-memory authority) and the device
  // region's suggestion. Every write (chip OR modal) pushes the chosen code
  // back into the ring so the next visit surfaces it first.
  const recentCurrencies = useSettingsStore((s) => s.recentCurrencies);
  const pushRecentCurrency = useSettingsStore((s) => s.pushRecentCurrency);
  const activeLocale = useLocaleStore((s) => s.activeLocale);
  const { draft } = useReceiptDraftDraft();
  const { setStore, setPayment, upsertItem, clear, setItems } = useReceiptDraftActions();
  // PR 5 (D6): the merged catalog lets review chips render custom slugs with
  // their own row (label/icon). While it is loading, the item list is replaced
  // by neutral loading copy — showing chips from an incomplete catalog can
  // mislabel a custom category as 'Otros'. After a read failure the rows keep
  // the slug as their label with neutral 'otros' visuals; a null choice keeps
  // the localized no-category copy from the active locale. Single fetch — the
  // picker and rows share one React Query cache.
  const { catalog, isLoading } = useCategoryCatalog();
  // The scan flow is the single entry point for parsing: `scan()` runs
  // the upload + parse pipeline and seeds the store with the draft. A
  // failure leaves the store untouched, so the screen shows a retry state
  // instead of a half-empty form.
  const { scan, error: scanError, reset } = useScanTicket();

  // c2 subset (design §5, exact algorithm): current → recents → region, then
  // membership-filtered through the ONE catalog and capped at 12. A stale
  // recent or an out-of-catalog code can therefore never reach a chip.
  const currentCurrency = draft?.currency ?? currency;
  const regionCode = getLocales()[0]?.regionCode ?? null;
  const subset = Array.from(
    new Set([currentCurrency, ...recentCurrencies, ...codesForRegion(regionCode)]),
  )
    .filter((code): code is SupportedCurrency => SUPPORTED_CURRENCY_CODES.has(code))
    .slice(0, 12);

  // Any selection — a chip OR the "More" modal — relabels the draft AND
  // records the code in the recents ring (S-015.1/2). Shared by both surfaces
  // so they cannot diverge; the modal wrapper adds the close on top.
  const handleSelectCurrency = useCallback(
    (code: SupportedCurrency) => {
      updateDraft({ currency: code });
      pushRecentCurrency(code);
    },
    [updateDraft, pushRecentCurrency],
  );

  // Edit skips the parse entirely: the draft was seeded before navigation,
  // so the form is ready on mount (no processing flash).
  const [parsing, setParsing] = useState(!editingMode);
  // Once the parse resolves the screen shows a short success beat before
  // revealing the review form: `processing` -> `success` -> form.
  const [phase, setPhase] = useState<'processing' | 'success'>('processing');
  // Marching dots shared by both parsing labels ("Procesando recibo" and
  // "Esperá un momento") so they always animate in sync.
  const dotOpacity = useRef([
    new Animated.Value(0),
    new Animated.Value(0),
    new Animated.Value(0),
  ]).current;
  const checkScale = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // The dots are separate text nodes (baseline row siblings), so they get
    // real native views and opacity animates on the native driver. They sit
    // in the JS tree long enough that the 3 values are negligible either way.
    const loop = Animated.loop(
      Animated.stagger(220, [
        Animated.timing(dotOpacity[0], {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(dotOpacity[1], {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(dotOpacity[2], {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(dotOpacity[0], {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(dotOpacity[1], {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(dotOpacity[2], {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [dotOpacity]);

  // A fast real parse would flash a sub-second "Procesando recibo" beat,
  // so the floor below keeps the processing phase readable. The scan runs
  // the real parse with no artificial delay of its own, so this floor is
  // the only pacing on the screen.
  const MIN_PROCESSING_MS = 800;
  // How long the green success check stays on screen before the form.
  const SUCCESS_MS = 750;

  const runParse = useCallback(async () => {
    setParsing(true);
    setPhase('processing');
    reset();
    try {
      const startedAt = Date.now();
      await scan(draft?.image_url ?? '');
      const elapsed = Date.now() - startedAt;
      if (elapsed < MIN_PROCESSING_MS) {
        await new Promise<void>((resolve) =>
          setTimeout(resolve, MIN_PROCESSING_MS - elapsed),
        );
      }
      setPhase('success');
      Animated.spring(checkScale, {
        toValue: 1,
        friction: 5,
        tension: 90,
        useNativeDriver: true,
      }).start();
      await new Promise<void>((resolve) => setTimeout(resolve, SUCCESS_MS));
    } catch (err) {
      // A rejected scan (e.g. the parse-ticket edge function timing out) used
      // to escape as an unhandled promise rejection — dev showed a raw red
      // error overlay instead of real user copy. Now the failure is surfaced
      // through the global dialog store; `scan()` already sets `scanError`, so
      // the inline retry block below remains the retry affordance. The host
      // dismisses the dialog itself, so there is no onPrimary callback.
      useDialogStore.getState().show({
        title: t('tickets:reviewFailedDialogTitle'),
        message:
          err instanceof Error
            ? err.message
            : t('tickets:reviewCantProcess'),
        primaryLabel: t('common:ok'),
      });
    } finally {
      // Guaranteed cleanup: a rejected scan must never leave the screen
      // stuck on the infinite "Procesando recibo…" state.
      setParsing(false);
    }
  }, [checkScale, draft?.image_url, reset, scan]);

  useEffect(() => {
    if (editingMode) {
      // Editing an existing receipt: the draft was already seeded by the
      // detail screen (seedEdit), so no parse runs here — there is no local
      // file to scan and re-parsing would clobber the seeded draft.
      if (!draft) {
        // The store was reset between seed and mount (rare): back out
        // instead of rendering an empty form.
        router.back();
        return;
      }
      return;
    }
    void runParse();
    // We intentionally key this on the route id only — the parse is
    // a one-shot effect for the lifetime of the review screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id]);

  const itemsTotal =
    draft?.items.reduce((acc, i) => acc + i.total_price, 0) ?? 0;
  // The declared total may legitimately be LOWER than the item sum when the
  // payment method earned a discount (e.g. "Desc. de ley 19210" debit-card
  // discount, printed on the receipt AFTER the items). A total that is
  // HIGHER than the item sum, on the other hand, can never be explained by a
  // discount and signals a parse error. So the check only flags the
  // impossible direction (paid more than the items add up to).
  // In edit mode the user is intentionally changing items, so the declared
  // total may lag behind — skip the mismatch check.
  const matches = editingMode
    ? true
    : draft
    ? draft.total <= itemsTotal + 0.01
    : false;

  // Read-only card detail shown inside the "Tarjeta" chip, e.g.
  // "Tarjeta · Maestro Débito". Gated on the selected payment method:
  // showing a card brand next to "Efectivo"/"Transferencia" would be
  // contradictory review data. The chip falls back to plain "Tarjeta"
  // when the parse detected no card, brand, or kind.
  const cardInfo =
    draft?.payment_method === 'card'
      ? [
          draft.card_brand ? capitalize(draft.card_brand) : null,
          draft.card_type ? t(CARD_TYPE_LABEL_KEYS[draft.card_type]) : null,
        ]
          .filter(Boolean)
          .join(' ')
      : '';

  const [saving, setSaving] = useState(false);
  // Edit-mode thumbnail: the seeded draft carries the persisted storage path
  // (private bucket) which is NOT renderable — resolve a signed URL for
  // DISPLAY only, never mutating the `image_url` value updateReceipt will
  // save. In scan mode the draft carries a LOCAL file uri that renders
  // directly.
  const [thumbSource, setThumbSource] = useState<string | null>(null);
  // Signed URLs expire (RECEIPT_PHOTO_EXPIRY_SECONDS) and remote photos can
  // fail offline: once the Image errors, fall back to the placeholder
  // instead of a broken box (same pattern the detail screen uses).
  const [thumbFailed, setThumbFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setThumbFailed(false);
    const raw = draft?.image_url;
    if (!raw) {
      setThumbSource(null);
      return;
    }
    if (editingMode) {
      const classified = resolveReceiptPhotoPath(raw);
      if (!classified) {
        setThumbSource(null);
        return;
      }
      if (classified.kind === 'url') {
        setThumbSource(classified.value);
        return;
      }
      getSignedReceiptPhotoUrl(classified.value).then((signed) => {
        if (!cancelled) setThumbSource(signed);
      });
    } else {
      setThumbSource(raw);
    }
    return () => {
      cancelled = true;
    };
  }, [draft?.image_url, editingMode]);
  // Which item the rename modal is editing (null = closed). The edit
  // mutates the LOCAL draft only — `saveReceipt` already takes
  // `item.name` (tickets/api.ts:482), so the new name flows through on
  // CONFIRM. We intentionally do NOT call `useRenameItem` here:
  // touching the DB on every edit would race with the eventual confirm
  // write and could double-persist the rename for users who edit and
  // then cancel.
  const [renameTarget, setRenameTarget] = useState<ReviewItem | null>(null);
  const [renameError, setRenameError] = useState<string | null>(null);
  const renameOpen = renameTarget !== null;

  const handleSelectRename = (newName: string) => {
    if (!renameTarget) return;
    // Same validation the post-scan hook runs — both flows share
    // `sanitizeItemName` so the rules (trim, non-empty, ≤120) live in
    // exactly one place.
    const sanitised = sanitizeItemName(newName);
    if (!sanitised.ok) {
      // Keep the modal open so the inline errorMessage stays visible.
      setRenameError(sanitised.message);
      return;
    }
    upsertItem({ ...renameTarget, name: sanitised.value });
    setRenameError(null);
    setRenameTarget(null);
  };

  // Which item's category the picker is editing (null = closed). The user's
  // tap writes the chosen key to `item.category_id`; the AI suggestion stays
  // in `ai_suggested_category_id` and the save path prefers the user's pick.
  // The modal stays mounted (visible=false) so its slide-out animation runs;
  // `lastCategoryTarget` keeps the title/number on screen while it animates.
  const [categoryTarget, setCategoryTarget] = useState<ReviewItem | null>(null);
  // c2: the persistent "More" chip opens the full-catalog picker. Its own
  // boolean so the sheet mounts/unmounts independently of the category picker.
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  const lastCategoryTarget = useRef<ReviewItem | null>(null);
  if (categoryTarget) lastCategoryTarget.current = categoryTarget;
  const sheetTarget = categoryTarget ?? lastCategoryTarget.current;

  const handleSelectCategory = (categoryKey: string | null) => {
    if (!sheetTarget) return;
    upsertItem({ ...sheetTarget, category_id: categoryKey });
    setCategoryTarget(null);
  };
  // W1: the whole-draft delete sweep is shared with the manual screen —
  // see `createCategoryDeleteHandler` in category-picker-form.ts.
  const handleCategoryDeleted = createCategoryDeleteHandler(
    draft?.items ?? [],
    setItems,
    () => setCategoryTarget(null),
  );
  // Synchronous double-tap guard: the `saving` state is async, so two taps
  // in the same frame would both read it as false and run the save twice.
  // The ref is set before any await, so a second tap in the same frame is
  // rejected immediately.
  const savingRef = useRef(false);

  const handleConfirm = async () => {
    // The save is async; guard against double-taps so the receipt is not
    // persisted twice (two `purchases` rows) and the screen is dismissed
    // exactly once.
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      if (draft && userId) {
        if (editingMode) {
          // editingMode guarantees editingId === params.id, so the route id
          // IS the purchase being edited.
          await updateReceipt(userId, params.id, draft);
          // The store list row is derived from the edited draft so the
          // detail screen shows the NEW values immediately — the home feed
          // refetch confirms later, but without this the detail screen would
          // keep the stale row forever while offline.
          const current = useReceiptsStore.getState();
          const existing = current.list.find((r) => r.id === params.id);
          // Aggregates through the same shared builder the home reads use
          // (category_totals / wants_snacks_total), so the edited row and
          // the feed can never drift apart.
          const row = buildFeedRow(
            {
              id: params.id,
              store_name: draft.store_name,
              purchase_date: draft.purchase_date,
              scanned_at: existing?.scanned_at ?? todayLocalISO(),
              total: draft.total,
              image_url: draft.image_url || null,
              status: 'confirmed',
              // Origin is immutable (migration 0029): the edit draft never
              // carries it (purchaseToDraft), so the optimistic row keeps
              // the store row's origin — a manual ticket stays manual.
              is_manual: existing?.is_manual ?? false,
              // The edit draft's unit starts as the row's (purchaseToDraft
              // seeds it) and the switcher may relabel it in edit mode;
              // threading the CURRENT draft value keeps the optimistic row
              // labeled until the refetch.
              currency: draft.currency ?? null,
            },
            reviewItemsToFeedItems(draft.items),
          );
          current.upsertReceiptRow(row);
        } else {
          await saveReceipt(userId, draft);
        }
      }
      clear();
      // Toast BEFORE navigation so the confirmation is already on-screen.
      // The `ToastHost` is mounted at the root in `_layout.tsx`, so it
      // survives the unmount and renders on the destination route instead
      // of dying with the review screen.
      useToastStore
        .getState()
        .show(
          editingMode ? t('tickets:reviewSavedToast') : t('tickets:reviewSavedNewToast'),
          'success',
        );
      router.canGoBack() ? router.dismiss() : router.replace('/');
    } catch (err) {
      // Writes can reject (network, RLS); the review screen stays up with
      // the draft intact so the user can retry. The toast surfaces the
      // error inline (root-mounted host) — no blocking Alert — and uses
      // the same user-safe posture as the profile/budget writes
      // (never raw PostgREST text). A HARD quota rejection surfaces its
      // own upgrade copy instead of the generic save message.
      savingRef.current = false;
      setSaving(false);
      useToastStore
        .getState()
        .show(
          err instanceof QuotaExceededError
            ? QUOTA_ERROR_MESSAGE
            : SAVE_ERROR_MESSAGE,
        );
    }
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        {/* Top bar */}
        <View style={styles.topBar}>
          <IconButton
            icon="xmark"
            iconSize={22}
            onPress={() => {
              clear();
              router.dismiss();
            }}
            accessibilityLabel={t('tickets:reviewClose')}
          />
          <Text
            accessibilityLabel={t('tickets:reviewTitle')}
            numberOfLines={2}
            style={{
              flex: 1,
              minWidth: 0,
              flexShrink: 1,
              fontSize: 20,
              fontWeight: '700',
              color: colors.primary,
            }}
          >
            {t('tickets:reviewTitle')}
          </Text>
          {thumbSource && !thumbFailed ? (
            <Image
              source={{ uri: thumbSource }}
              style={styles.thumb}
              onError={() => setThumbFailed(true)}
            />
          ) : (
            <View style={[styles.thumb, styles.thumbEmpty]}>
              <Icon name="doc.text" size={18} color={colors.textSecondary} />
            </View>
          )}
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            parsing && styles.scrollContentParsing,
          ]}
        >
          {parsing ? (
            phase === 'success' ? (
              <View style={styles.parsingWrap}>
                <View style={styles.checkBubble}>
                  <Animated.View
                    style={{
                      transform: [{ scale: checkScale }],
                    }}
                  >
                    <Icon name="checkmark" size={40} color={colors.surface} />
                  </Animated.View>
                </View>
                <Text style={styles.parsingTitle}>{t('tickets:reviewSuccessTitle')}</Text>
              </View>
            ) : (
              <View style={styles.parsingWrap}>
                <LottieErrorBoundary
                  fallback={
                    <View
                      style={[
                        styles.parsingAnimation,
                        styles.parsingAnimationFallback,
                      ]}
                    >
                      <Icon
                        name="doc.text"
                        size={44}
                        color={colors.textSecondary}
                      />
                    </View>
                  }
                >
                  <LottieView
                    source={require('../../../../assets/images/notebook-writing.json')}
                    autoPlay
                    loop
                    style={styles.parsingAnimation}
                  />
                </LottieErrorBoundary>
                {/* Dots stay separate native nodes (not nested Text) so their
                    opacity animates reliably, and MarchingLabel keeps them
                    inline after the last word even when the label wraps. */}
                <MarchingLabel
                  label={t('tickets:reviewProcessingTitle')}
                  textStyle={styles.parsingTitle}
                  wordGap={9}
                  dotOpacity={dotOpacity}
                />
                <MarchingLabel
                  label={t('tickets:reviewProcessingHint')}
                  textStyle={styles.parsingHint}
                  wordGap={5}
                  dotOpacity={dotOpacity}
                />
              </View>
            )
          ) : scanError ? (
            // `scan` starts a draft before parsing, so on failure the store
            // still holds an empty draft — the retry state must not depend on
            // the draft being absent.
            <View style={styles.parsingWrap}>
              <Text style={styles.parsingTitle}>
                {t('tickets:reviewFailedTitle')}
              </Text>
              <Text style={styles.parsingHint}>
                {t('tickets:reviewFailedHint')}
              </Text>
              <Pressable
                onPress={() => void runParse()}
                style={styles.retryButton}
                accessibilityRole="button"
              >
                <Text style={styles.retryLabel}>{t('tickets:reviewRetry')}</Text>
              </Pressable>
            </View>
          ) : (
            <>
              {/* Store + date + payment */}
              <Card>
                <Text style={styles.kicker}>{t('tickets:manualStoreKicker')}</Text>
                <TextInput
                  value={draft?.store_name ?? ''}
                  onChangeText={setStore}
                  style={styles.storeInput}
                  placeholder={t('tickets:manualStorePlaceholder')}
                  placeholderTextColor={colors.textSecondary}
                />
                <View style={styles.metaRow}>
                  <View style={styles.metaCol}>
                    <Text style={styles.kicker}>{t('tickets:reviewDateKicker')}</Text>
                    <Text style={styles.metaValue}>
                      {draft?.purchase_date
                        ? formatDate(activeLocale, draft.purchase_date)
                        : '—'}
                    </Text>
                  </View>
                  <View style={styles.metaCol}>
                    <Text style={styles.kicker}>{t('tickets:reviewPaymentKicker')}</Text>
                    <View style={styles.paymentRow}>
                      {PAYMENT_METHOD_KEYS.map((method) => {
                        const label =
                          method === 'card' &&
                          draft?.payment_method === 'card' &&
                          cardInfo
                            ? `${t('tickets:manualTarjetaPrefix')} ${cardInfo}`
                            : t(PAYMENT_METHOD_LABEL_KEYS[method]);
                        return (
                          <Pressable
                            key={method}
                            onPress={() => setPayment(method)}
                          >
                            <Chip
                              label={label}
                              selected={draft?.payment_method === method}
                            />
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                </View>
                {/* Unit (money-integrity slice B, REQ-8 #5 / edit path #6):
                    the receipt's own denomination, RELABEL-only — a chip
                    press patches draft.currency and nothing else, so
                    switching CLP → UYU never rewrites total/items
                    (convert-on-switch is FX, out of scope). No detected
                    unit → no chip selected → the save omits p_currency (or,
                    in edit mode, updateReceipt omits the key) and the row
                    keeps NULL (viewer fallback, REQ-8 #2).
                    Renders in BOTH scan and edit mode (orchestrator ruling):
                    scan persists through save_receipt's p_currency, an edit
                    persists through updateReceipt's conditional PATCH —
                    same catalog rule, re-checked client-side (no RPC). */}
                <View style={styles.currencyBlock}>
                  <Text style={styles.kicker}>
                    {t('tickets:reviewCurrencyKicker')}
                  </Text>
                  <View style={styles.currencyRow}>
                    {subset.map((code) => (
                      <Chip
                        key={code}
                        label={code}
                        selected={draft?.currency === code}
                        onPress={() => handleSelectCurrency(code)}
                      />
                    ))}
                    {/* Persistent "More" affordance: ALWAYS present, even when
                        the subset already fills the 12-cap, so the full catalog
                        is one tap away. Its label is an i18n string, never a
                        code, so it can't be mistaken for a selectable unit. */}
                    <Chip
                      label={t('common:more')}
                      selected={false}
                      onPress={() => setCurrencyPickerOpen(true)}
                    />
                  </View>
                </View>
              </Card>

              {/* Items */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>
                  {t('tickets:reviewItemsHeader', { count: draft?.items.length ?? 0 })}
                </Text>
                {categoryChipsReady(isLoading) ? (
                  draft?.items ? (
                    <ReceiptItemsList
                      items={draft.items}
                      currency={draft?.currency ?? currency}
                      catalog={catalog}
                      onPressCategory={(item) => setCategoryTarget(item)}
                      onToggleImpulse={(item, v) =>
                        upsertItem({ ...item, is_impulse: v })
                      }
                      onEditName={(item) => {
                        setRenameError(null);
                        setRenameTarget(item);
                      }}
                    />
                  ) : null
                ) : (
                  <Text style={styles.itemsLoading}>{t('common:loading')}</Text>
                )}
              </View>
            </>
          )}
        </ScrollView>

        {!parsing ? (
          <View style={styles.footerWrap}>
            <View style={styles.totalRow}>
              <Text style={styles.kicker}>{t('tickets:reviewTotalLabel')}</Text>
              <Text style={styles.totalValue}>
                {formatCurrency(draft?.total ?? itemsTotal, draft?.currency ?? currency)}
              </Text>
            </View>
            {/* EDIT mode (soft hint, inline next to the total): the user is
                in the middle of editing the total — the items will catch up
                when they touch them — so a red footer banner would be
                noisy. Show a one-line hint next to the total instead. */}
            {editingMode && !matches ? (
              <Text style={styles.matchesInlineHint}>
                {t('tickets:reviewMismatchHint')}
              </Text>
            ) : null}
            {/* SCAN mode (error banner in footer): the user is confirming a
                parse result, and a mismatch there is a real error path.
                Keep the existing footer banner with the green "Coincide"
                badge and the helpful "Incluye descuento de $X" detail.
                The badge is rendered ONLY when a working draft exists: during
                the save→clear→dismiss transition `draft` becomes null for a
                single frame, and `matches` would otherwise evaluate to a
                false "No coincide" — the guard shows nothing instead of a
                misleading verdict on that transient frame. */}
            {!editingMode && draft ? (
              <View style={styles.matchesRow}>
                <Text
                  style={[
                    styles.matchesText,
                    { color: matches ? colors.primary : colors.danger },
                  ]}
                >
                  {matches ? t('tickets:reviewMatches') : t('tickets:reviewMismatch')}
                </Text>
                {!matches ? (
                  <Text style={styles.matchesDetail}>
                    {t('tickets:reviewDeclared')} {formatCurrency(draft.total, draft?.currency ?? currency)}
                  </Text>
                ) : itemsTotal > (draft?.total ?? 0) + 0.01 ? (
                  <Text style={styles.matchesDetail}>
                    {t('tickets:reviewDiscount')}{' '}
                    {formatCurrency(itemsTotal - (draft?.total ?? 0), draft?.currency ?? currency)}
                  </Text>
                ) : null}
              </View>
            ) : null}
            <Fab
              label={t('tickets:reviewConfirm')}
              icon="bolt.fill"
              onPress={() => void handleConfirm()}
              disabled={saving}
              style={styles.confirmFab}
            />
          </View>
        ) : null}
        {saving ? <ProgressOverlay label={t(editingMode ? 'tickets:editingLabel' : 'tickets:savingLabel')} /> : null}
      </SafeAreaView>

      <CategoryPickerModal
        visible={!!categoryTarget}
        itemName={sheetTarget?.name ?? ''}
        selectedKey={
          sheetTarget
            ? sheetTarget.category_id ?? sheetTarget.ai_suggested_category_id
            : null
        }
        onSelect={handleSelectCategory}
        onCategoryDeleted={handleCategoryDeleted}
        onClose={() => setCategoryTarget(null)}
      />

      <CurrencyPickerModal
        visible={currencyPickerOpen}
        current={currentCurrency}
        onSelect={(code) => {
          handleSelectCurrency(code);
          setCurrencyPickerOpen(false);
        }}
        onClose={() => setCurrencyPickerOpen(false)}
      />

      <RenameItemModal
        visible={renameOpen}
        currentName={renameTarget?.name ?? ''}
        isLoading={false}
        errorMessage={renameError}
        onChange={() => {
          // No-op: the modal owns its own buffer. This slot exists so
          // future telemetry / inline-validation hooks have a place to
          // hook in without an API change.
        }}
        onCancel={() => {
          setRenameError(null);
          setRenameTarget(null);
        }}
        onSave={handleSelectRename}
      />
    </>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  thumb: {
    width: 40,
    height: 40,
    borderRadius: radii.sm,
    flexShrink: 0,
  },
  thumbEmpty: {
    backgroundColor: colors.chipBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: 200,
    gap: spacing.lg,
  },
  // While parsing there is no scrollable form, so the status block can
  // take the full height and sit centered instead of hugging the top bar.
  scrollContentParsing: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  parsingWrap: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  checkBubble: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    marginBottom: spacing.md,
  },
  parsingAnimation: {
    width: 140,
    height: 140,
    marginBottom: spacing.xs,
  },
  // Static stand-in for the Lottie animation when the native module is
  // unavailable (LottieErrorBoundary fallback).
  parsingAnimationFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.chipBg,
    borderRadius: radii.md,
  },
  parsingTitle: {
    ...typography.headlineLg,
    fontSize: 34,
    lineHeight: 42,
    fontWeight: '700',
    color: colors.textPrimary,
    textAlign: 'center',
  },
  parsingHint: {
    ...typography.bodyLg,
    fontSize: 20,
    lineHeight: 26,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  // Row layout keeps the marching dots on the same line as the label:
  // baseline alignment sits them on the text baseline, and as separate
  // nodes (not nested Text) they animate reliably. The row stretches to the
  // content width and wraps so a long, translated label (e.g. pt-BR
  // "Processando comprovante") wraps centered instead of pushing the dots
  // off to the right edge of the screen.
  parsingRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
  parsingDot: {
    // Inline dots inherit the label's font metrics via the style array;
    // this only pins the extra spacing before the first dot.
    marginLeft: 2,
  },
  retryButton: {
    marginTop: spacing.lg,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    backgroundColor: colors.primary,
    borderRadius: radii.md,
  },
  retryLabel: {
    ...typography.labelSm,
    color: colors.surface,
    textAlign: 'center',
  },
  kicker: {
    ...typography.labelCaps,
    color: colors.textSecondary,
  },
  storeInput: {
    ...typography.headlineMd,
    color: colors.textPrimary,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: spacing.sm,
    marginTop: spacing.xs,
  },
  metaRow: {
    flexDirection: 'row',
    gap: spacing.lg,
    marginTop: spacing.lg,
  },
  metaCol: {
    flex: 1,
    gap: spacing.xs,
  },
  metaValue: {
    ...typography.bodyLg,
    color: colors.textPrimary,
  },
  paymentRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  // Unit switcher (money-integrity slice B; c2 subset): wraps the SUBSET
  // (≤12 codes) + a persistent "More" chip like the payment chips — same pill
  // rhythm, no horizontal scroll. The full catalog lives behind More.
  currencyBlock: {
    marginTop: spacing.lg,
    gap: spacing.xs,
  },
  currencyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  section: {
    gap: spacing.md,
  },
  sectionTitle: {
    ...typography.headlineMd,
    color: colors.textPrimary,
  },
  // Catalog readiness placeholder: neutral copy only — no guessed or
  // translated category names while the merged catalog is still loading.
  itemsLoading: {
    ...typography.bodyMd,
    color: colors.textSecondary,
  },
  footerWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.sm,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  totalValue: {
    ...typography.headlineLg,
    color: colors.textPrimary,
  },
  matchesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  matchesText: {
    ...typography.labelSm,
    fontWeight: '700',
  },
  matchesDetail: {
    ...typography.labelSm,
    color: colors.textSecondary,
  },
  // Inline hint shown in EDIT mode when the user just bumped `total`
  // and the items haven't caught up yet. Lives next to the total value
  // (in the footer) so it's right where the user's eyes are, not as a
  // red banner at the bottom of the screen.
  matchesInlineHint: {
    ...typography.labelSm,
    color: colors.danger,
  },
  confirmFab: {
    marginTop: spacing.sm,
  },
});
