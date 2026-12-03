/**
 * Minimal controllable double for `@/stores/use-household-store` in the
 * charts render harness. HouseholdCard only reads the active household and
 * its member list; the auth graph also calls reset() from SIGNED_OUT paths.
 */
type HouseholdState = {
  household: { id: string; name: string } | null;
  members: { user_id: string; full_name?: string; avatar_url?: string }[];
};

const defaultState: HouseholdState = {
  household: { id: 'household-1', name: 'Casa' },
  members: [],
};
let state: HouseholdState = { ...defaultState };

export function useHouseholdStore<T>(selector: (state: HouseholdState) => T): T {
  return selector(state);
}
useHouseholdStore.getState = () => ({
  ...state,
  reset: () => {
    state = { ...defaultState };
  },
});
useHouseholdStore.setState = (patch: Partial<HouseholdState>) => {
  state = { ...state, ...patch };
};
