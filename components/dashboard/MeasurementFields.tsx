"use client"

import { measurementFieldsFor, type MeasurementInput } from "@/lib/listing-measurements"

export default function MeasurementFields({ idPrefix, categorySlug, gender, value, onChange, error }: {
  idPrefix: string
  categorySlug?: string | null
  gender?: string | null
  value: MeasurementInput
  onChange: (value: MeasurementInput) => void
  error?: string
}) {
  const fields = measurementFieldsFor(categorySlug, gender)
  if (fields.length === 0) return null
  const hasValue = fields.some(({ key }) => value[key])

  return (
    <details open={Boolean(error) || hasValue || undefined} className="mt-5 rounded-2xl border border-line bg-surface-alt/35 p-4">
      <summary className="cursor-pointer text-sm font-black text-brand">+ გაზომვები სანტიმეტრებში (არჩევითია)</summary>
      <p className="mt-2 text-xs leading-5 text-text-soft">გაშალე ნივთი ბრტყლად და გაზომე. მყიდველს ზომის კითხვა აღარ დასჭირდება.</p>
      <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
        {fields.map(({ key, label, helper }) => {
          const id = `${idPrefix}-measurement-${key}`
          return (
            <div key={key} className="min-w-0">
              <label htmlFor={id} className="text-sm font-bold text-text">{label}</label>
              <input
                id={id}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                maxLength={5}
                value={value[key] ?? ""}
                onChange={(event) => onChange({ ...value, [key]: event.target.value })}
                aria-describedby={`${id}-helper`}
                placeholder="სმ"
                className="ui-input mt-1 w-full"
              />
              <p id={`${id}-helper`} className="mt-1 text-xs text-text-soft">{helper}</p>
            </div>
          )
        })}
      </div>
      {error ? <p role="alert" className="mt-3 text-sm font-medium text-red-700">{error}</p> : null}
    </details>
  )
}
