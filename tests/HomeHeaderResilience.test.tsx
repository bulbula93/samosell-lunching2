import { readFileSync } from "node:fs"
import { join } from "node:path"
import { act, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { HomePersonalizationProvider, useHomePersonalization } from "@/components/home/HomePersonalizationProvider"

const session = vi.hoisted(() => ({ user: null as null | Record<string, unknown>, changed: null as null | ((event: string) => void) }))
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: {
  onAuthStateChange: (callback: (event: string) => void) => { session.changed = callback; return { data: { subscription: { unsubscribe: vi.fn() } } } },
  getSession: async () => ({ data: { session: session.user ? { user: session.user } : null } }),
} }) }))

function State() {
  const value = useHomePersonalization()
  return <output data-testid="state">{JSON.stringify({ loaded: value?.loaded, user: value?.userState })}</output>
}
const state = () => JSON.parse(screen.getByTestId("state").textContent!)

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); session.user = null; localStorage.clear() })
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve() }
const apiUser = (label: string) => new Response(JSON.stringify({
  userState: { userId: "u1", signedIn: true, profileLabel: label, profileImage: null, isAdmin: false, unreadNotifications: 0, unreadChats: 0 },
  favoriteIds: [], storyRail: null,
}))
const apiGuest = () => new Response(JSON.stringify({
  userState: { userId: null, signedIn: false, profileLabel: "პროფილი", profileImage: null, isAdmin: false, unreadNotifications: 0, unreadChats: 0 },
  favoriteIds: [], storyRail: null,
}))

describe("homepage header does not wait on the database", () => {
  it("shows a neutral signed-in header (not the Google name) while the API is pending", async () => {
    session.user = { id: "u1", user_metadata: { full_name: "Giorgi Bulbulashvili", avatar_url: "https://lh3.googleusercontent.com/a.png" } }
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})))
    render(<HomePersonalizationProvider><State /></HomePersonalizationProvider>)
    await act(flush)

    expect(state().loaded).toBe(true)
    expect(state().user).toMatchObject({ userId: "u1", signedIn: true, profileLabel: "პროფილი", profileImage: null })
    expect(JSON.stringify(state())).not.toContain("Giorgi")
  })

  it("uses the last SamoSell profile seen for the same account while loading", async () => {
    localStorage.setItem("samosell:header-user:v1", JSON.stringify({ userId: "u1", profileLabel: "კაზაკოვა", profileImage: null, isAdmin: false }))
    session.user = { id: "u1", user_metadata: { full_name: "Giorgi Bulbulashvili" } }
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})))
    render(<HomePersonalizationProvider><State /></HomePersonalizationProvider>)
    await act(flush)

    expect(state().user).toMatchObject({ userId: "u1", profileLabel: "კაზაკოვა" })
  })

  it("ignores a cached profile that belongs to another account", async () => {
    localStorage.setItem("samosell:header-user:v1", JSON.stringify({ userId: "someone-else", profileLabel: "Other", profileImage: null }))
    session.user = { id: "u1", user_metadata: {} }
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})))
    render(<HomePersonalizationProvider><State /></HomePersonalizationProvider>)
    await act(flush)

    expect(state().user).toMatchObject({ userId: "u1", profileLabel: "პროფილი" })
  })

  it("does not downgrade to guest when the server misses a valid local session, and retries once", async () => {
    vi.useFakeTimers()
    session.user = { id: "u1", user_metadata: {} }
    const fetcher = vi.fn().mockResolvedValueOnce(apiGuest()).mockResolvedValueOnce(apiUser("კაზაკოვა"))
    vi.stubGlobal("fetch", fetcher)
    render(<HomePersonalizationProvider><State /></HomePersonalizationProvider>)
    await act(flush)
    expect(state().user).toMatchObject({ userId: "u1", signedIn: true })

    await act(async () => { await vi.advanceTimersByTimeAsync(3000); await flush() })
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(state().user).toMatchObject({ userId: "u1", profileLabel: "კაზაკოვა" })
    expect(JSON.parse(localStorage.getItem("samosell:header-user:v1")!)).toMatchObject({ userId: "u1", profileLabel: "კაზაკოვა" })
  })

  it("refreshes quietly on token refresh without blanking the header", async () => {
    session.user = { id: "u1", user_metadata: {} }
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(apiUser("კაზაკოვა")).mockImplementation(() => new Promise(() => {})))
    render(<HomePersonalizationProvider><State /></HomePersonalizationProvider>)
    await act(flush)
    expect(state().user).toMatchObject({ profileLabel: "კაზაკოვა" })

    await act(async () => { session.changed!("TOKEN_REFRESHED"); await new Promise((r) => setTimeout(r, 0)); await flush() })
    expect(state()).toMatchObject({ loaded: true, user: { profileLabel: "კაზაკოვა" } })
  })

  it("forgets the cached profile on sign-out", async () => {
    localStorage.setItem("samosell:header-user:v1", JSON.stringify({ userId: "u1", profileLabel: "კაზაკოვა" }))
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})))
    render(<HomePersonalizationProvider><State /></HomePersonalizationProvider>)
    act(() => { session.changed!("SIGNED_OUT") })
    expect(localStorage.getItem("samosell:header-user:v1")).toBeNull()
  })

  it("lets the API response replace the provisional header", async () => {
    session.user = { id: "u1", user_metadata: {} }
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      userState: { userId: "u1", signedIn: true, profileLabel: "Profile Name", profileImage: null, isAdmin: true, unreadNotifications: 3, unreadChats: 1 },
      favoriteIds: ["l1"], storyRail: null,
    }))))
    render(<HomePersonalizationProvider><State /></HomePersonalizationProvider>)
    await act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve() })

    expect(state().user).toMatchObject({ profileLabel: "Profile Name", isAdmin: true, unreadNotifications: 3 })
  })

  it("stops showing the loading skeleton when the API hangs and there is no session", async () => {
    vi.useFakeTimers()
    vi.stubGlobal("fetch", vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))
    })))
    render(<HomePersonalizationProvider><State /></HomePersonalizationProvider>)
    expect(state().loaded).toBe(false)

    await act(async () => { await vi.advanceTimersByTimeAsync(8000) })

    expect(state().loaded).toBe(true)
    expect(state().user).toMatchObject({ signedIn: false })
  })

  it("keeps the personalization route light: JWT claims, no story rail query", () => {
    const route = readFileSync(join(process.cwd(), "app/api/home-personalization/route.ts"), "utf8")
    expect(route).toContain("auth.getClaims()")
    expect(route).not.toContain("auth.getUser()")
    expect(route).not.toContain("getStoryRailData")
  })
})
