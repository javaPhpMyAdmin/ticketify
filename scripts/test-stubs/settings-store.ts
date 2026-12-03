/**
 * Minimal controllable double for `@/stores/use-settings-store` in the charts
 * render harness. HouseholdCard reads the viewer currency plus the
 * household-sharing flag; auth reset paths call resetHydration().
 */
type SettingsState = {
  currency: string;
  household_sharing: boolean;
};

const defaultState: SettingsState = {
  currency: 'UYU',
  household_sharing: true,
};
let state: SettingsState = { ...defaultState };

export function useSettingsStore<T>(selector: (state: SettingsState) => T): T {
  return selector(state);
}
useSettingsStore.getState = () => ({
  ...state,
  resetHydration: () => {
    state = { ...defaultState };
  },
});
useSettingsStore.setState = (patch: Partial<SettingsState>) => {
  state = { ...state, ...patch };
};
