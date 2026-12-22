import { computed, getCurrentInstance, provide, shallowRef, toValue, watch, type ComputedRef, type InjectionKey, type MaybeRefOrGetter, type Ref } from 'vue'

// Design fixtures: the exact sample data of each approved design board (design handoff, pages/source),
// one file per screen id in ./screens. Dev and staging builds only: with __DESIGN_TOOLS__ false the
// glob is dead code and a production build drops every fixture file.
const screens = __DESIGN_TOOLS__ ? import.meta.glob<{ default: unknown }>('./screens/*.ts', { eager: true }) : {}

const query = new URLSearchParams(location.search)

/**
 * `?fixture=` mode (dev/staging only; production is always `off`):
 * - `design` (default; the QA contract): the boards' sample data;
 * - `off`: like production, real loaders only (screens without an API yet are `unavailable`);
 * - `empty` / `error` (ST-04): every screen in its empty or error state, for design review.
 */
export type FixtureMode = 'design' | 'off' | 'empty' | 'error'
const raw = query.get('fixture')
export const fixtureMode: FixtureMode = !__DESIGN_TOOLS__ ? 'off' : raw === 'off' || raw === 'empty' || raw === 'error' ? raw : 'design'

// ponytail: until the API stages land, sample data is the only data source, so it is on by default in dev/staging.
export const fixturesOn: boolean = fixtureMode !== 'off'

/** Sample session of the design boards: `?as=limited-staff` signs in as a colleague without permissions (no-access screen). */
export const fixtureRole: string | null = fixturesOn ? query.get('as') : null

const fixture = <T>(id: string) => (fixturesOn ? ((screens[`./screens/${id}.ts`]?.default as T | undefined) ?? null) : null)

/** Static sample data of one screen (or null when fixtures are off). Screens with a loading model use useScreen(). */
export function useScreenData<T>(screenId: MaybeRefOrGetter<string>): ComputedRef<T | null> {
  return computed(() => fixture<T>(toValue(screenId)))
}

/** ST-01: the state of one screen. The skeleton belongs to `loading` only. */
export type ScreenState = 'loading' | 'ready' | 'empty' | 'error' | 'unavailable'

/** A request that has not answered by then counts as failed. */
export const SCREEN_TIMEOUT_MS = 15_000

/** QA-07: why the page's last load failed; useScreen provides it, PageState words it. */
export const screenErrorKey: InjectionKey<Ref<unknown>> = Symbol('screenError')

/**
 * ST-01: data + state of one screen. `load` is the screen's real API loader; a screen without one is
 * `unavailable` (fixtures off) until its stage adds it (docs/stage-notes/README.md). `?fixture=error` fails
 * the first load, so «تلاش دوباره» can be tried: the retry then loads the sample data.
 */
export function useScreen<T>(
  screenId: MaybeRefOrGetter<string>,
  opts: { load?: () => Promise<T>; isEmpty?: (data: T) => boolean } = {},
): { data: Ref<T | null>; state: Ref<ScreenState>; error: Ref<unknown>; retry: () => Promise<void> } {
  const data = shallowRef<T | null>(null)
  const state = shallowRef<ScreenState>('loading')
  const error = shallowRef<unknown>(null)
  if (getCurrentInstance()) provide(screenErrorKey, error)
  let failedOnce = false
  let run = 0

  async function settle(load: () => Promise<T>) {
    const mine = ++run
    state.value = 'loading'
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const d = await Promise.race([
        load(),
        new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error('timeout')), SCREEN_TIMEOUT_MS))),
      ])
      if (mine !== run) return
      data.value = d
      state.value = opts.isEmpty?.(d) ? 'empty' : 'ready'
    } catch (e) {
      if (mine !== run) return
      error.value = e
      state.value = 'error'
    } finally {
      clearTimeout(timer)
    }
  }

  async function retry() {
    const id = toValue(screenId)
    const sample = fixture<T>(id)
    data.value = null
    if (fixtureMode === 'design' && sample) {
      run++
      data.value = sample
      state.value = 'ready'
    } else if (fixtureMode === 'empty') {
      run++
      state.value = 'empty'
    } else if (fixtureMode === 'error') {
      await settle(async () => {
        await new Promise((r) => setTimeout(r, 400))
        if (!failedOnce) {
          failedOnce = true
          throw new Error('fixture=error')
        }
        if (!sample) throw new Error('no sample')
        return sample
      })
    } else if (opts.load) await settle(opts.load)
    else {
      run++
      state.value = 'unavailable'
    }
  }

  watch(() => toValue(screenId), () => void retry(), { immediate: true })
  return { data, state, error, retry }
}
