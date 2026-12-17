"use client"

import { createContext, useContext, useEffect, useMemo, useState } from "react"
import { createClient } from "@/lib/supabase/client"
import type { MarketplaceUserState } from "@/components/layout/MobileNavigation"
import type { StoryRailData } from "@/types/story"

export const guestMarketplaceUserState: MarketplaceUserState = {
  userId: null,
  signedIn: false,
  profileLabel: "პროფილი",
  profileImage: null,
  isAdmin: false,
  unreadNotifications: 0,
  unreadChats: 0,
}

type HomePersonalizationPayload = {
  userState: MarketplaceUserState
  favoriteIds: string[]
  storyRail: StoryRailData | null
  mySizes?: string[]
}

type HomePersonalizationContextValue = HomePersonalizationPayload & {
  loaded: boolean
}

// The header must never stay on its loading skeleton because the database is slow.
const PERSONALIZATION_TIMEOUT_MS = 8000
const GUEST_RETRY_DELAY_MS = 3000
const HEADER_CACHE_KEY = "samosell:header-user:v1"

function readCachedHeaderUser(userId: string): MarketplaceUserState | null {
  try {
    const raw = window.localStorage.getItem(HEADER_CACHE_KEY)
    if (!raw) return null
    const cached = JSON.parse(raw) as Partial<MarketplaceUserState>
    if (cached.userId !== userId || typeof cached.profileLabel !== "string") return null
    return {
      ...guestMarketplaceUserState,
      userId,
      signedIn: true,
      profileLabel: cached.profileLabel,
      profileImage: typeof cached.profileImage === "string" ? cached.profileImage : null,
      isAdmin: cached.isAdmin === true,
    }
  } catch {
    return null
  }
}

function writeCachedHeaderUser(userState: MarketplaceUserState) {
  try {
    window.localStorage.setItem(HEADER_CACHE_KEY, JSON.stringify({
      userId: userState.userId,
      profileLabel: userState.profileLabel,
      profileImage: userState.profileImage,
      isAdmin: userState.isAdmin,
    }))
  } catch {
    // Storage unavailable (private mode): the header still works, just not instantly.
  }
}

function clearCachedHeaderUser() {
  try {
    window.localStorage.removeItem(HEADER_CACHE_KEY)
  } catch {
    // ignore
  }
}

const HomePersonalizationContext = createContext<HomePersonalizationContextValue | null>(null)

export function HomePersonalizationProvider({ children }: { children: React.ReactNode }) {
  const supabase = useMemo(() => createClient(), [])
  const [payload, setPayload] = useState<HomePersonalizationPayload>({
    userState: guestMarketplaceUserState,
    favoriteIds: [],
    storyRail: null,
  })
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let active = true
    let refreshTimer: number | null = null
    let generation = 0
    let request: AbortController | null = null
    const reset = () => setPayload({ userState: guestMarketplaceUserState, favoriteIds: [], storyRail: null })

    // Read the signed-in user id from the locally stored session (no network).
    async function localSessionUserId(): Promise<string | null> {
      try {
        const result = await supabase.auth.getSession?.()
        const id = result?.data?.session?.user?.id
        return typeof id === "string" ? id : null
      } catch {
        return null
      }
    }

    // While the API is loading, show the signed-in header from the last
    // SamoSell profile this browser saw for the same account. We never show
    // the OAuth provider's name/photo here: it can differ from the SamoSell
    // profile and made the header flip between two different names.
    async function applyProvisionalHeader(current: number) {
      const userId = await localSessionUserId()
      if (!userId || !active || current !== generation) return
      const cached = readCachedHeaderUser(userId)
      setPayload((previous) => previous.userState.userId === userId ? previous : {
        userState: cached ?? { ...guestMarketplaceUserState, userId, signedIn: true },
        favoriteIds: [],
        storyRail: null,
      })
      setLoaded(true)
    }

    async function loadPersonalization(attempt = 0) {
      const current = ++generation
      request?.abort()
      const controller = new AbortController()
      request = controller
      const timeout = window.setTimeout(() => controller.abort(), PERSONALIZATION_TIMEOUT_MS)
      void applyProvisionalHeader(current)
      try {
        const response = await fetch("/api/home-personalization", {
          cache: "no-store",
          signal: controller.signal,
          credentials: "same-origin",
          headers: { accept: "application/json" },
        })

        if (!response.ok) return
        const data = (await response.json()) as HomePersonalizationPayload
        if (!active || current !== generation) return
        if (data.userState?.signedIn && data.userState.userId) {
          writeCachedHeaderUser(data.userState)
          setPayload(data)
          return
        }
        // The server answered "guest" although this browser holds a session
        // (e.g. its cookie was mid-refresh). Keep the signed-in header and ask
        // once more instead of downgrading it.
        const sessionUserId = await localSessionUserId()
        if (!active || current !== generation) return
        if (sessionUserId) {
          if (attempt < 1) {
            if (refreshTimer !== null) window.clearTimeout(refreshTimer)
            refreshTimer = window.setTimeout(() => {
              if (active) void loadPersonalization(attempt + 1)
            }, GUEST_RETRY_DELAY_MS)
          }
          return
        }
        clearCachedHeaderUser()
        setPayload(data)
      } catch {
        // Keep the public/guest shell usable when personalization is unavailable.
      } finally {
        window.clearTimeout(timeout)
        if (active && current === generation) setLoaded(true)
      }
    }

    function schedulePersonalizationRefresh() {
      if (refreshTimer !== null) window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => {
        if (active) void loadPersonalization()
      }, 0)
    }

    void loadPersonalization()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        clearCachedHeaderUser()
        generation++
        request?.abort()
        if (refreshTimer !== null) window.clearTimeout(refreshTimer)
        reset()
        setLoaded(true)
        return
      }

      if (event === "SIGNED_IN") {
        generation++
        request?.abort()
        reset()
        setLoaded(false)
        schedulePersonalizationRefresh()
        return
      }

      // Same account, new token or profile edit: refresh quietly without
      // blanking the header.
      if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
        schedulePersonalizationRefresh()
      }
    })

    return () => {
      active = false
      generation++
      request?.abort()
      if (refreshTimer !== null) window.clearTimeout(refreshTimer)
      subscription.unsubscribe()
    }
  }, [supabase])

  const value = useMemo<HomePersonalizationContextValue>(
    () => ({ ...payload, loaded }),
    [payload, loaded],
  )

  return (
    <HomePersonalizationContext.Provider value={value}>
      {children}
    </HomePersonalizationContext.Provider>
  )
}

export function useHomePersonalization() {
  return useContext(HomePersonalizationContext)
}
