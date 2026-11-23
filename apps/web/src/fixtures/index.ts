import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from 'vue'

// Design fixtures: the exact sample data of each approved design board (design handoff, pages/source),
// one file per screen id in ./screens. Dev and staging builds only: with __DESIGN_TOOLS__ false the
// glob is dead code and a production build drops every fixture file.
const screens = __DESIGN_TOOLS__ ? import.meta.glob<{ default: unknown }>('./screens/*.ts', { eager: true }) : {}

const query = new URLSearchParams(location.search)

// ponytail: until the API stages land, sample data is the only data source, so it is on by default in
// dev/staging. `?fixture=design` (the QA contract) is accepted as-is and `?fixture=off` shows the
// no-data state. When a screen gets real loading, gate that screen on `?fixture=design` here.
export const fixturesOn: boolean = __DESIGN_TOOLS__ && query.get('fixture') !== 'off'

/** Sample session of the design boards: `?as=limited-staff` signs in as a colleague without permissions (no-access screen). */
export const fixtureRole: string | null = fixturesOn ? query.get('as') : null

/** Data of one screen. Today: the design fixture (or null when fixtures are off). Later: the screen's real loader. */
export function useScreenData<T>(screenId: MaybeRefOrGetter<string>): ComputedRef<T | null> {
  return computed(() => (fixturesOn ? ((screens[`./screens/${toValue(screenId)}.ts`]?.default as T | undefined) ?? null) : null))
}
