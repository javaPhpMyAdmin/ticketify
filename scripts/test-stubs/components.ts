/**
 * Test double for `@/components` in the home-feed + drill-down harnesses.
 *
 * The home-feed modules only ever import `IconName` from it as a TYPE (the
 * compiled CommonJS output erases the import). The drill-down SCREEN
 * (`src/app/categories/[key].tsx`) imports it at RUNTIME — Divider,
 * EmptyState, Icon, Text, View — so this stub also renders minimal host
 * elements that pass `children` through. React-test-renderer then walks
 * the host tree, and `toJSON()` keeps the text reachable for assertions
 * ("Cargando datos del hogar…", "Sin gastos…", "Reintentar", formatted
 * totals…).
 */
import React from 'react';

export type IconName = string;

export interface TextProps {
  children?: React.ReactNode;
  numberOfLines?: number;
  adjustsFontSizeToFit?: boolean;
  minimumFontScale?: number;
  style?: unknown;
  // Real `Text` forwards RN accessibility props; render pins that verify
  // screen-reader exposure need the host node to carry them.
  accessible?: boolean;
  accessibilityRole?: string;
  accessibilityLabel?: string;
}

export function Text(props: TextProps): React.ReactElement {
  return React.createElement(
    'Text',
    {
      numberOfLines: props.numberOfLines,
      adjustsFontSizeToFit: props.adjustsFontSizeToFit,
      minimumFontScale: props.minimumFontScale,
      style: props.style,
      ...(props.accessible === undefined ? {} : { accessible: props.accessible }),
      ...(props.accessibilityRole === undefined
        ? {}
        : { accessibilityRole: props.accessibilityRole }),
      ...(props.accessibilityLabel === undefined
        ? {}
        : { accessibilityLabel: props.accessibilityLabel }),
    },
    props.children,
  );
}

export interface ViewProps {
  children?: React.ReactNode;
  style?: unknown;
  accessibilityElementsHidden?: boolean;
  pointerEvents?: unknown;
}

export function View(props: ViewProps): React.ReactElement {
  return React.createElement(
    'View',
    { style: props.style, pointerEvents: props.pointerEvents },
    props.children,
  );
}

export interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
}

export function Icon(props: IconProps): React.ReactElement {
  return React.createElement('Icon', {
    name: props.name,
    size: props.size,
    color: props.color,
  });
}

export function Divider(): React.ReactElement {
  return React.createElement('Divider');
}

export interface EmptyStateProps {
  icon?: IconName;
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
  framed?: boolean;
}

/**
 * Renders the EmptyState contract the screen relies on: a title, optional
 * body, and an optional action rendered as a pressable labeled by
 * `actionLabel`. The harness can find that pressable (its flattened text is
 * `actionLabel`) and invoke `onAction` to exercise retry-through-the-UI.
 */
export function EmptyState(props: EmptyStateProps): React.ReactElement {
  return React.createElement(
    'EmptyState',
    null,
    props.icon ? React.createElement(Icon, { name: props.icon, size: 40 }) : null,
    props.title ? React.createElement(Text, null, props.title) : null,
    props.body ? React.createElement(Text, null, props.body) : null,
    props.actionLabel && props.onAction
      ? React.createElement(
          'Pressable',
          { onPress: props.onAction, accessibilityRole: 'button' },
          React.createElement(Text, null, props.actionLabel),
        )
      : null,
  );
}

// --- Settings screen surface (budget-month-local harness, compile-only) ---
// The settings screen imports Card / Pressable / Spinner from '@/components'.
// The harness never executes the compiled screen (it only greps its output),
// so these stubs exist purely to satisfy the typecheck.

export interface PressableProps {
  children?: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  hitSlop?: number | Record<string, number>;
  style?:
    | Record<string, unknown>
    | ReadonlyArray<unknown>
    | false
    | null
    | ((state: { pressed: boolean }) =>
        | Record<string, unknown>
        | ReadonlyArray<unknown>
        | false
        | null);
  accessibilityRole?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityState?: unknown;
}

export function Pressable(props: PressableProps): React.ReactElement {
  return React.createElement(
    'Pressable',
    {
      style: props.style,
      onPress: props.onPress,
      accessibilityRole: props.accessibilityRole,
      accessibilityLabel: props.accessibilityLabel,
      accessibilityHint: props.accessibilityHint,
    },
    props.children,
  );
}

export interface CardProps {
  children?: React.ReactNode;
  padding?: unknown;
  style?: unknown;
}

export function Card(props: CardProps): React.ReactElement {
  return React.createElement('Card', null, props.children);
}

export interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  color?: string;
}

export function Spinner(props: SpinnerProps): React.ReactElement {
  return React.createElement('Spinner');
}

// --- Price-alert reference rows (executed render guard) -----------------
// The reference card passes the full ReceiptRow contract; the double emits a
// host element so the harness can assert the exact props without pulling the
// real signed-URL / image pipeline into Node.
export interface ReceiptRowProps {
  name: string;
  date: string;
  amount: number;
  currency?: string;
  iconName?: string;
  onPress?: () => void;
  imageUrl?: string | null;
  isManual?: boolean;
}

export function ReceiptRow(props: ReceiptRowProps): React.ReactElement {
  return React.createElement('ReceiptRow', {
    name: props.name,
    date: props.date,
    amount: props.amount,
    currency: props.currency,
    iconName: props.iconName,
    onPress: props.onPress,
    imageUrl: props.imageUrl,
    isManual: props.isManual,
  });
}

// --- Home screen render surface (run-rate gate harness) ----------------
// Inert host elements so the harness can assert that a hidden run-rate leaves
// no placeholder or focusable stub in the Home header.

export function Fab(props: {
  icon?: string;
  iconSize?: number;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: unknown;
  [key: string]: unknown;
}): React.ReactElement {
  return React.createElement('Fab', {
    onPress: props.onPress,
    accessibilityLabel: props.accessibilityLabel,
  });
}

export function MonthlyBudgetCardSkeleton(): React.ReactElement {
  return React.createElement('MonthlyBudgetCardSkeleton');
}

export function ReceiptRowSkeleton(): React.ReactElement {
  return React.createElement('ReceiptRowSkeleton');
}