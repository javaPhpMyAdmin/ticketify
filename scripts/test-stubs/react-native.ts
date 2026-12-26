/**
 * Test double for `react-native` (auth harness). The real package cannot load
 * in plain node (flow syntax). The app code under test only touches
 * `AppState` (focus wiring in `query-client.ts`) and `Platform.OS`; the stub
 * exposes a no-op listener registration so the compiled module runs.
 */
export type AppStateStatus =
  | 'active'
  | 'background'
  | 'inactive'
  | 'unknown'
  | 'extension';

/** Loose stand-in for RN's TextStyle (compiled consumers only spread it). */
export type TextStyle = Record<string, unknown>;

/**
 * Loose stand-in for RN's ViewStyle, for the same reason as `TextStyle`:
 * theme token modules (`src/theme/*`) type their fragments as `ViewStyle` and
 * are compiled by dozens of harnesses through this stub. Kept structurally
 * loose on purpose — the stubs exist so real app code typechecks, not to
 * re-check react-native's own surface.
 */
export type ViewStyle = Record<string, unknown>;

/** The array-or-single style shape RN accepts. */
export type StyleProp<T> = T | ReadonlyArray<StyleProp<T>> | null | undefined | false;

export const Platform = {
  OS: 'ios',
  select: <T>(spec: Record<string, T> & { default?: T }): T | undefined =>
    spec[Platform.OS] ?? spec.default,
};

export const AppState = {
  addEventListener(
    _type: 'change',
    _listener: (state: AppStateStatus) => void,
  ): { remove: () => void } {
    return { remove: () => {} };
  },
};

// --- Drill-down screen surface -----------------------------------------
// The category drill-down imports Pressable/ScrollView/StyleSheet from
// 'react-native'. The stub renders Pressable/ScrollView as host elements
// (children pass through) so react-test-renderer can walk and assert the
// tree; StyleSheet.create is identity (styles are inert at runtime).

import React from 'react';

export const StyleSheet = {
  create: <T extends Record<string, unknown>>(styles: T): T => styles,
  absoluteFillObject: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
};

/**
 * Passthrough `View` host for component-render harnesses (e.g.
 * `CapsuleBarChart`). Emits style verbatim so react-test-renderer can walk
 * and assert the resolved style objects instead of guessing from source.
 */
export function View(props: {
  children?: React.ReactNode;
  style?: unknown;
  accessibilityElementsHidden?: boolean;
  pointerEvents?: unknown;
}): React.ReactElement {
  return React.createElement(
    'View',
    { style: props.style, pointerEvents: props.pointerEvents },
    props.children,
  );
}

export function Image(props: {
  source?: unknown;
  style?: unknown;
  onError?: () => void;
}): React.ReactElement {
  return React.createElement('Image', props);
}

export function ActivityIndicator(props: {
  size?: unknown;
  color?: unknown;
  style?: unknown;
}): React.ReactElement {
  return React.createElement('ActivityIndicator', props);
}

// --- Brand-wordmark harness surface (render) ---------------------------
// `BrandWordmark` renders a single `<Text>` with the Android clip slack.
// The stub emits it as a passthrough host element (children preserved) so
// react-test-renderer can walk the tree and assert the flattened strings.
export function Text(props: {
  children?: React.ReactNode;
  style?: unknown;
  accessibilityLabel?: string;
}): React.ReactElement {
  return React.createElement(
    'Text',
    { accessibilityLabel: props.accessibilityLabel, style: props.style },
    props.children,
  );
}

export function Pressable(props: {
  children?: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  hitSlop?: number | Record<string, number>;
  accessibilityRole?: string;
  accessibilityLabel?: string;
  style?:
    | StyleProp<ViewStyle>
    | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
}): React.ReactElement {
  return React.createElement(
    'Pressable',
    {
      onPress: props.onPress,
      accessibilityLabel: props.accessibilityLabel,
      style: props.style,
    },
    props.children,
  );
}

export function ScrollView(props: {
  children?: React.ReactNode;
  contentContainerStyle?: unknown;
  horizontal?: boolean;
  showsVerticalScrollIndicator?: boolean;
  showsHorizontalScrollIndicator?: boolean;
  keyboardShouldPersistTaps?: string;
  style?: unknown;
}): React.ReactElement {
  return React.createElement(
    'ScrollView',
    {
      style: props.style,
      horizontal: props.horizontal,
      contentContainerStyle: props.contentContainerStyle,
    },
    props.children,
  );
}

/**
 * Host `FlatList` for the Home-screen render harness: emits the header,
 * the rendered items, and the empty component as children so
 * react-test-renderer can walk the exact slot where the run-rate card lives.
 */
export function FlatList<T>(props: {
  data?: readonly T[] | null;
  renderItem?: (info: { item: T; index: number }) => React.ReactNode;
  ListHeaderComponent?: React.ReactNode;
  ListEmptyComponent?: React.ReactNode;
  keyExtractor?: (item: T, index: number) => string;
  ItemSeparatorComponent?: (() => React.ReactNode) | null;
  [key: string]: unknown;
}): React.ReactElement {
  const items = props.data ?? [];
  return React.createElement(
    'FlatList',
    {
      ListHeaderComponent: props.ListHeaderComponent,
      ListEmptyComponent: props.ListEmptyComponent,
    },
    props.ListHeaderComponent,
    items.length === 0
      ? props.ListEmptyComponent
      : items.map((item, index) =>
          React.createElement(
            React.Fragment,
            { key: props.keyExtractor?.(item, index) ?? String(index) },
            props.renderItem?.({ item, index }),
            props.ItemSeparatorComponent
              ? React.createElement(props.ItemSeparatorComponent)
              : null,
          ),
        ),
  );
}

// --- Settings screen surface (budget-month-local harness, compile-only) ---
// The settings screen imports KeyboardAvoidingView / TextInput from
// 'react-native'. The harness never executes the compiled screen (it only
// greps its output), so these exist purely to satisfy the typecheck.

export function KeyboardAvoidingView(props: {
  children?: React.ReactNode;
  behavior?: 'height' | 'position' | 'padding';
  style?: unknown;
}): React.ReactElement {
  return React.createElement('KeyboardAvoidingView', null, props.children);
}

export function TextInput(props: {
  value?: string;
  onChangeText?: (text: string) => void;
  placeholder?: string;
  keyboardType?: string;
  inputMode?: string;
  maxLength?: number;
  placeholderTextColor?: string;
  editable?: boolean;
  accessibilityLabel?: string;
  style?: unknown;
}): React.ReactElement {
  return React.createElement('TextInput');
}
