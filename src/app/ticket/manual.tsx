import { useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
} from 'react-native';
import { router, Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  Card,
  Chip,
  DatePickerField,
  Fab,
  Icon,
  IconButton,
  ProgressOverlay,
  Text,
  View,
} from '@/components';
import { useSessionUser } from '@/features/auth';
import { useCategoryCatalog } from '@/features/categories';
import {
  buildEditorReviewItem,
  autoTotal,
  emptyManualDraft,
  formatManualErrors,
  CategoryPickerModal,
  CARD_TYPE_KEYS,
  CARD_TYPE_LABEL_KEYS,
  ItemEditorModal,
  PAYMENT_METHOD_KEYS,
  PAYMENT_METHOD_LABEL_KEYS,
  QUOTA_ERROR_MESSAGE,
  QuotaExceededError,
  SAVE_ERROR_MESSAGE,
  saveManualReceipt,
  createCategoryDeleteHandler,
  validateManualForm,
  useReceiptDraftActions,
  useReceiptDraftDraft,
  buildManualDraft,
  pickerRowForCategory,
  categoryRowLabel,
} from '@/features/tickets';
import {
  formatCurrency,
  formatDate,
  todayLocalISO,
  truncateCategoryName,
} from '@/lib/format';
import { useCategoryTranslator } from '@/i18n/hooks/useCategoryLabel';
import { useLocaleStore } from '@/i18n/stores/useLocaleStore';
import { useSettingsStore } from '@/stores/use-settings-store';
import { useToastStore } from '@/stores/use-toast-store';
import { colors, radii, spacing, typography } from '@/theme';
import type { CardType, ReviewItem } from '@/types';

/**
 * Home to the manual purchase entry (REQ-002..008). Builds a draft with a
 * store name, purchase date (new in-repo DatePicker), payment method (with a
 * display-only card-type selector), an items editor (add/edit/remove), an
 * auto-recalculated total, and saves via `saveManualReceipt`.
 *
 * Card type is DISPLAY ONLY (decision #1137): it lives in local screen state
 * and is passed to `buildManualDraft`, which keeps it in `draft.card_type`,
 * but `saveManualReceipt` / `buildSaveReceiptArgs` never send card fields to
 * the RPC.
 */
export default function ManualEntryScreen() {
  const { t } = useTranslation(['tickets', 'a11y', 'common']);
  const categoryTranslator = useCategoryTranslator();
  const { userId } = useSessionUser();
  const currency = useSettingsStore((s) => s.currency);
  // The active UI locale comes from the locale store (set before
  // `changeLanguage` fires), so the date re-renders on locale swaps.
  const locale = useLocaleStore((s) => s.activeLocale);
  const { draft } = useReceiptDraftDraft();
  const { startDraft, setStore, setDate, setPayment, upsertItem, removeItem, clear, setItems } =
    useReceiptDraftActions();
  // PR 5: the merged catalog lets the list chips render CUSTOM slugs too
  // (custom → own row; unknown → 'otros'; empty catalog → static fallback).
  const { catalog } = useCategoryCatalog();

  // Display-only card type (never persisted).
  const [cardType, setCardType] = useState<CardType | null>(null);

  // REQ-002: fresh draft on entry (no photo, empty items, total 0, today)
  // with the spec's payment default. The shared scan seed defaults the
  // draft to 'card' (correct for the camera flow); the manual screen must
  // NOT inherit it, so it overrides with the REQ-002 payment defaults
  // ('other', no card type — decision #1137 keeps card_type display-only).
  useEffect(() => {
    startDraft('');
    const init = emptyManualDraft();
    setPayment(init.payment_method);
    setCardType(init.card_type);
  }, [startDraft, setPayment]);

  // ── Date picker ───────────────────────────────────────────────────────
  const [datePickerOpen, setDatePickerOpen] = useState(false);

  // ── Item editor ───────────────────────────────────────────────────────
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorTarget, setEditorTarget] = useState<ReviewItem | null>(null);

  const openAddItem = () => {
    setEditorTarget(null);
    setEditorOpen(true);
  };
  const openEditItem = (item: ReviewItem) => {
    setEditorTarget(item);
    setEditorOpen(true);
  };
  const handleSaveItem = (values: {
    name: string;
    quantity: number;
    unit_price: number;
    category_id: string | null;
  }) => {
    const next: ReviewItem = editorTarget
      ? {
          ...editorTarget,
          name: values.name,
          quantity: values.quantity,
          unit_price: values.unit_price,
          total_price: values.quantity * values.unit_price,
          // PR 5: the editor's category choice is part of the edit round-trip.
          category_id: values.category_id,
        }
      : buildEditorReviewItem({
          name: values.name,
          quantity: values.quantity,
          unit_price: values.unit_price,
          // PR 5: fresh items carry the editor's pick (or the null default).
          category_id: values.category_id,
        });
    upsertItem(next);
    setEditorOpen(false);
    setEditorTarget(null);
  };

  // ── Category picker for an item ───────────────────────────────────────
  const [categoryTarget, setCategoryTarget] = useState<ReviewItem | null>(null);
  const handleSelectCategory = (key: string | null) => {
    if (!categoryTarget) return;
    upsertItem({ ...categoryTarget, category_id: key });
    setCategoryTarget(null);
  };
  // W1: the whole-draft delete sweep is shared with the review screen —
  // see `createCategoryDeleteHandler` in category-picker-form.ts.
  const handleCategoryDeleted = createCategoryDeleteHandler(
    draft?.items ?? [],
    setItems,
    () => setCategoryTarget(null),
  );

  // ── Submission ────────────────────────────────────────────────────────
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [submitErrors, setSubmitErrors] = useState<string[]>([]);

  const handleSubmit = async () => {
    if (savingRef.current || !draft || !userId) return;
    savingRef.current = true;
    setSaving(true);
    setSubmitErrors([]);
    try {
      // REQ-006: total auto-computed from Σ(qty × unit_price).
      const total = autoTotal(draft.items);
      const manualDraft = buildManualDraft(
        draft.store_name,
        draft.purchase_date,
        draft.items,
        total,
        draft.payment_method,
        cardType,
        // W3 ruling: a NEW manual draft carries the profile unit, so the
        // save is never born unit-less (the store draft is reseeded empty
        // on mount and never holds a unit itself).
        currency,
      );
      // Block submit with user-friendly es-AR errors (REQ-006).
      const codes = validateManualForm(manualDraft);
      if (codes.length > 0) {
        setSubmitErrors(formatManualErrors(codes));
        savingRef.current = false;
        setSaving(false);
        return;
      }
      await saveManualReceipt(userId, manualDraft);
      clear();
      useToastStore.getState().show(t('tickets:manualSavedToast'), 'success');
      router.canGoBack() ? router.dismiss() : router.replace('/');
    } catch (err) {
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

  // Recompute total whenever items change (REQ-006).
  const total = draft ? autoTotal(draft.items) : 0;

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <IconButton
            icon="xmark"
            iconSize={22}
            onPress={() => {
              clear();
              router.dismiss();
            }}
            accessibilityLabel={t('tickets:manualClose')}
          />
          <Text style={styles.topBarTitle}>{t('tickets:manualTitle')}</Text>
          <View style={styles.topBarSpacer} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Store + date */}
          <Card>
            <View style={styles.fieldStack}>
              <View style={styles.fieldWrap}>
                <Text style={styles.kicker}>{t('tickets:manualStoreKicker')}</Text>
                <TextInput
                  value={draft?.store_name ?? ''}
                  onChangeText={setStore}
                  style={styles.input}
                  placeholder={t('tickets:manualStorePlaceholder')}
                  placeholderTextColor={colors.textSecondary}
                />
              </View>
              <View style={styles.fieldWrap}>
                <Text style={styles.kicker}>{t('tickets:manualDateKicker')}</Text>
                <Pressable
                  onPress={() => setDatePickerOpen(true)}
                  style={({ pressed }) => [
                    styles.dateTrigger,
                    pressed && styles.dateTriggerPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={t('tickets:manualDatePick')}
                >
                  <Icon name="calendar" size={18} color={colors.textPrimary} />
                  <Text style={styles.dateValue}>
                    {draft?.purchase_date
                      ? formatDate(locale, draft.purchase_date, {
                          todayISO: todayLocalISO(),
                        })
                      : t('tickets:manualDatePick')}
                  </Text>
                  <Icon
                    name="chevron.right"
                    size={16}
                    color={colors.textSecondary}
                  />
                </Pressable>
              </View>
            </View>
          </Card>

          {/* Payment */}
          <Card>
            <Text style={styles.kicker}>{t('tickets:manualPaymentKicker')}</Text>
            <View style={styles.paymentRow}>
              {PAYMENT_METHOD_KEYS.map((method) => {
                const label =
                  method === 'card' &&
                  draft?.payment_method === 'card' &&
                  cardType
                    ? `${t('tickets:manualTarjetaPrefix')} ${t(
                        CARD_TYPE_LABEL_KEYS[cardType],
                      )}`
                    : t(PAYMENT_METHOD_LABEL_KEYS[method]);
                return (
                  <Pressable
                    key={method}
                    onPress={() => {
                      setPayment(method);
                      if (method !== 'card') setCardType(null);
                    }}
                  >
                    <Chip
                      label={label}
                      selected={draft?.payment_method === method}
                    />
                  </Pressable>
                );
              })}
            </View>
            {/* Card type selector — display-only (decision #1137): never
                persisted by saveManualReceipt / buildSaveReceiptArgs. */}
            {draft?.payment_method === 'card' ? (
              <View style={styles.cardTypeRow}>
                <Text style={styles.cardTypeLabel}>{t('tickets:manualCardType')}</Text>
                {CARD_TYPE_KEYS.map((kind) => (
                  <Pressable key={kind} onPress={() => setCardType(kind)}>
                    <Chip
                      label={t(CARD_TYPE_LABEL_KEYS[kind])}
                      selected={cardType === kind}
                    />
                  </Pressable>
                ))}
              </View>
            ) : null}
          </Card>

          {/* Items */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>
                {t('tickets:manualItemsHeader', { count: draft?.items.length ?? 0 })}
              </Text>
              <Pressable
                onPress={openAddItem}
                style={({ pressed }) => [
                  styles.addButton,
                  pressed && styles.addButtonPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={t('tickets:manualAddItem')}
              >
                <Icon name="plus" size={16} color={colors.surface} />
                <Text style={styles.addButtonLabel}>{t('tickets:manualAddItemShort')}</Text>
              </Pressable>
            </View>
            {draft?.items?.length ? (
              <Card padding={spacing.sm}>
                {draft.items.map((item, idx) => {
                  // Resolve the chip label through the merged catalog (PR 5):
                  // pickerRowForCategory owns the single localization. With an
                  // empty catalog a custom slug keeps its own identity; a null
                  // choice keeps the localized no-category copy.
                  // Display-only truncation: caps long names like the picker
                  // grid and the review rows; the stored name is untouched
                  // and the pressable a11y label keeps the item name.
                  const effectiveCategoryId =
                    item.category_id ?? item.ai_suggested_category_id;
                  const categoryRow = effectiveCategoryId
                    ? pickerRowForCategory(
                        catalog,
                        effectiveCategoryId,
                        categoryTranslator,
                      )
                    : null;
                  const categoryLabel = truncateCategoryName(
                    categoryRowLabel(categoryRow, t('tickets:noCategory')),
                  );
                  return (
                    <View key={item.temp_id} style={styles.itemBlock}>
                      {idx > 0 ? <View style={styles.rowDivider} /> : null}
                      <View style={styles.itemRow}>
                        <View style={styles.itemMain}>
                          <Text style={styles.itemName} numberOfLines={1}>
                            {item.name}
                          </Text>
                          <Text style={styles.itemSub}>
                            {item.quantity} × {formatCurrency(item.unit_price, draft?.currency ?? currency)}
                          </Text>
                        </View>
                        <Text style={styles.itemTotal}>
                          {formatCurrency(item.total_price, draft?.currency ?? currency)}
                        </Text>
                        <Pressable
                          onPress={() => openEditItem(item)}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel={t('tickets:itemEditA11y', {
                            name: item.name,
                          })}
                          style={styles.itemAction}
                        >
                          <Icon name="pencil" size={18} color={colors.textSecondary} />
                        </Pressable>
                        <Pressable
                          onPress={() => removeItem(item.temp_id)}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel={t('tickets:itemDeleteA11y', {
                            name: item.name,
                          })}
                          style={styles.itemAction}
                        >
                          <Icon name="trash" size={18} color={colors.danger} />
                        </Pressable>
                      </View>
                      <View style={styles.itemCategoryRow}>
                        <Pressable
                          onPress={() => setCategoryTarget(item)}
                          accessibilityRole="button"
                          accessibilityLabel={`${t('a11y:categoryOfItem')} ${item.name}`}
                        >
                          <Chip label={categoryLabel} />
                        </Pressable>
                        <View style={styles.impulseRow}>
                          <Text style={styles.impulseLabel}>
                            {t('tickets:impulseLabel')}
                          </Text>
                          <Switch
                            value={item.is_impulse}
                            onValueChange={(value) =>
                              upsertItem({ ...item, is_impulse: value })
                            }
                            trackColor={{
                              true: colors.primary,
                              false: colors.divider,
                            }}
                            accessibilityLabel={`${t('tickets:impulseLabel')} ${item.name}`}
                          />
                        </View>
                      </View>
                    </View>
                  );
                })}
              </Card>
            ) : (
              <Text style={styles.noItems}>{t('tickets:manualNoItems')}</Text>
            )}
          </View>

          {/* Inline submit errors */}
          {submitErrors.length > 0 ? (
            <View style={styles.errorBox}>
              {submitErrors.map((e) => (
                <Text key={e} style={styles.errorText}>
                  • {e}
                </Text>
              ))}
            </View>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          <View style={styles.totalRow}>
            <Text style={styles.kicker}>{t('tickets:manualTotal')}</Text>
            <Text style={styles.totalValue}>{formatCurrency(total, draft?.currency ?? currency)}</Text>
          </View>
          <Fab
            label={t('tickets:manualSave')}
            icon="checkmark"
            onPress={() => void handleSubmit()}
            disabled={saving}
          />
        </View>
        {saving ? <ProgressOverlay label={t('tickets:savingLabel')} /> : null}
      </SafeAreaView>

      <DatePickerField
        visible={datePickerOpen}
        value={draft?.purchase_date ?? null}
        onPick={(iso) => {
          setDatePickerOpen(false);
          setDate(iso);
        }}
        onClose={() => setDatePickerOpen(false)}
      />

      <ItemEditorModal
        visible={editorOpen}
        initialValues={
          editorTarget
            ? {
                name: editorTarget.name,
                quantity: editorTarget.quantity,
                unit_price: editorTarget.unit_price,
                // PR 5: editing opens on the item's current category (or the
                // null default — never the otros fallback).
                category_id: editorTarget.category_id ?? null,
              }
            : null
        }
        onSave={handleSaveItem}
        onCategoryDeleted={handleCategoryDeleted}
        onClose={() => {
          setEditorOpen(false);
          setEditorTarget(null);
        }}
      />

      <CategoryPickerModal
        visible={!!categoryTarget}
        itemName={categoryTarget?.name ?? ''}
        selectedKey={
          categoryTarget?.category_id ?? categoryTarget?.ai_suggested_category_id ?? null
        }
        onSelect={handleSelectCategory}
        onCategoryDeleted={handleCategoryDeleted}
        onClose={() => setCategoryTarget(null)}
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
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.md,
  },
  topBarTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.primary,
  },
  topBarSpacer: {
    width: 40,
  },
  scrollContent: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: 160,
    gap: spacing.lg,
  },
  fieldStack: {
    gap: spacing.lg,
    backgroundColor: 'transparent',
  },
  fieldWrap: {
    gap: spacing.xs,
    backgroundColor: 'transparent',
  },
  kicker: {
    ...typography.labelCaps,
    color: colors.textSecondary,
  },
  input: {
    ...typography.headlineMd,
    color: colors.textPrimary,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: spacing.sm,
  },
  dateTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: spacing.sm,
  },
  dateTriggerPressed: {
    opacity: 0.6,
  },
  dateValue: {
    ...typography.headlineMd,
    color: colors.textPrimary,
    flex: 1,
  },
  paymentRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.sm,
    backgroundColor: 'transparent',
  },
  cardTypeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.lg,
    backgroundColor: 'transparent',
  },
  cardTypeLabel: {
    ...typography.labelSm,
    color: colors.textSecondary,
    fontWeight: '600',
    marginRight: spacing.xs,
  },
  section: {
    gap: spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    ...typography.headlineMd,
    color: colors.textPrimary,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    boxShadow: '1px 2px 6px rgba(0, 0, 0, 0.3)',
  },
  addButtonPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
  addButtonLabel: {
    ...typography.labelSm,
    color: colors.surface,
    fontWeight: '700',
  },
  rowDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.sm,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: 'transparent',
  },
  itemMain: {
    flex: 1,
    gap: 2,
    backgroundColor: 'transparent',
  },
  itemName: {
    ...typography.bodyLg,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  itemSub: {
    ...typography.labelSm,
    color: colors.textSecondary,
  },
  itemTotal: {
    ...typography.headlineMd,
    color: colors.textPrimary,
  },
  itemAction: {
    padding: spacing.xs,
  },
  itemCategoryRow: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    backgroundColor: 'transparent',
  },
  impulseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: 'transparent',
  },
  impulseLabel: {
    ...typography.labelSm,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  itemBlock: {
    backgroundColor: 'transparent',
  },
  noItems: {
    ...typography.bodyMd,
    color: colors.textSecondary,
  },
  errorBox: {
    backgroundColor: colors.danger,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: 2,
  },
  errorText: {
    ...typography.labelSm,
    color: colors.surface,
  },
  footer: {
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
    backgroundColor: 'transparent',
  },
  totalValue: {
    ...typography.headlineLg,
    color: colors.textPrimary,
  },
});