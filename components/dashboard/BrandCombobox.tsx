"use client"

import { useMemo, useState } from "react"
import { OTHER_BRAND_LABEL } from "@/lib/listing-form"
import { CURATED_BRAND_NAMES, NON_STANDARD_BRAND_MESSAGE, looksLikeNonBrandText } from "@/lib/popular-brands"

export type BrandOption = {
  id: string
  name?: string
}

function normalize(value: string) {
  return value.trim().toLocaleLowerCase("en-US").replace(/\s+/g, " ").replace(/[.\s]+$/, "")
}

/**
 * Brand picker that only accepts values from the standard list (active `brands`
 * rows + curated names) or „სხვა“ (no brand). Free text no longer creates new
 * brands — sizes and colours typed into this field used to end up as brands.
 */
export default function BrandCombobox({
  id,
  brands,
  brandId,
  customBrand,
  onChange,
  error,
  extraSuggestions = [],
}: {
  id: string
  brands: BrandOption[]
  brandId: string
  customBrand: string
  onChange: (next: { brandId: string; customBrand: string }) => void
  error?: string
  extraSuggestions?: readonly string[]
}) {
  const [draft, setDraft] = useState<string | null>(null)

  const knownBrands = useMemo(
    () =>
      brands
        .map((brand) => ({ id: brand.id, name: String(brand.name ?? "").trim() }))
        // Legacy rows such as "BISENZIO SIZE: M / L" stay visible only on the listing that already has them.
        .filter((brand) => brand.name && (brand.id === brandId || !looksLikeNonBrandText(brand.name))),
    [brands, brandId],
  )

  const suggestions = useMemo(() => {
    const seen = new Set<string>([normalize(OTHER_BRAND_LABEL)])
    const next: string[] = [OTHER_BRAND_LABEL]

    for (const name of [...extraSuggestions, ...CURATED_BRAND_NAMES, ...knownBrands.map((brand) => brand.name)]) {
      const key = normalize(name)
      if (!key || seen.has(key)) continue
      seen.add(key)
      next.push(name)
    }

    return next
  }, [extraSuggestions, knownBrands])

  const selectedKnown = knownBrands.find((brand) => brand.id === brandId)
  const committedValue = selectedKnown?.name ?? customBrand
  const value = draft ?? committedValue
  const draftIsInvalid = draft !== null && draft.trim() !== "" && !suggestions.some((name) => normalize(name) === normalize(draft))

  function commit(nextValue: string) {
    const normalized = normalize(nextValue)
    if (!normalized) {
      onChange({ brandId: "", customBrand: "" })
      return true
    }
    if (normalized === normalize(OTHER_BRAND_LABEL)) {
      onChange({ brandId: "", customBrand: OTHER_BRAND_LABEL })
      return true
    }
    const exact = knownBrands.find((brand) => normalize(brand.name) === normalized)
    if (exact) {
      onChange({ brandId: exact.id, customBrand: "" })
      return true
    }
    const curated = suggestions.find((name) => normalize(name) === normalized)
    if (curated) {
      // Curated name without a `brands` row yet: the server creates it from this exact spelling.
      onChange({ brandId: "", customBrand: curated })
      return true
    }
    return false
  }

  function handleInput(nextValue: string) {
    setDraft(nextValue)
    if (commit(nextValue)) setDraft(null)
  }

  function handleBlur() {
    if (draft === null) return
    if (!commit(draft)) {
      // Not on the list: keep nothing rather than inventing a brand.
      onChange({ brandId: "", customBrand: "" })
    }
  }

  const shownError = error ?? (draftIsInvalid ? NON_STANDARD_BRAND_MESSAGE : undefined)

  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-xs font-bold text-text-soft">ბრენდი (არასავალდებულო)</span>
      <input
        id={id}
        list={`${id}-suggestions`}
        value={value}
        onChange={(event) => handleInput(event.target.value)}
        onBlur={handleBlur}
        placeholder="მოძებნე სიაში ან აირჩიე „სხვა“"
        autoComplete="off"
        className={`ui-input ${shownError ? "border-red-400 focus:border-red-500 focus:ring-red-100" : ""}`}
        aria-invalid={Boolean(shownError)}
        aria-describedby={shownError ? `${id}-error` : `${id}-hint`}
        maxLength={80}
      />
      <datalist id={`${id}-suggestions`}>
        {suggestions.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <span id={`${id}-hint`} className="mt-1.5 block text-[11px] leading-5 text-text-soft">
        აირჩიე ბრენდი სიიდან. თუ სიაში არ არის ან ბრენდი არ აქვს — აირჩიე „სხვა“. ზომა და ფერი ცალკე ველებშია.
      </span>
      <button
        type="button"
        onClick={() => {
          setDraft(null)
          commit(OTHER_BRAND_LABEL)
        }}
        className="ui-btn-secondary mt-2 min-h-11"
        aria-pressed={committedValue === OTHER_BRAND_LABEL}
      >
        სხვა / ბრენდის გარეშე
      </button>
      {shownError ? (
        <p id={`${id}-error`} className="mt-1 text-sm font-medium text-red-700">
          {shownError}
        </p>
      ) : null}
    </label>
  )
}
