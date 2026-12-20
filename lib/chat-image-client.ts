"use client"

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react"
import { CHAT_IMAGE_MAX_BYTES, isChatImageMimeType } from "@/lib/chat-images"
import { prepareListingImageForUpload } from "@/lib/listing-image-compression"

/** Decoding a much bigger file can crash a phone browser. */
export const CHAT_IMAGE_MAX_ORIGINAL_BYTES = 40 * 1024 * 1024

export type PreparedChatImage = { ok: true; file: File } | { ok: false; message: string }

/**
 * Shrinks a chosen photo in the browser, so ordinary phone photos fit the 8 MB limit.
 * 2560px (not the 1600px of listings) keeps text in tall phone screenshots readable.
 */
export async function prepareChatImage(file: File): Promise<PreparedChatImage> {
  if (!isChatImageMimeType(file.type)) return { ok: false, message: "დაშვებულია JPG, PNG ან WEBP ფოტო." }
  if (file.size < 1) return { ok: false, message: "ფოტოს ფაილი ცარიელია." }
  if (file.size > CHAT_IMAGE_MAX_ORIGINAL_BYTES) return { ok: false, message: "ფოტო ძალიან დიდია. აირჩიე 40 MB-ზე პატარა." }
  const prepared = await prepareListingImageForUpload(file, { maxDimension: 2560, quality: 0.85, minBytesToCompress: 1024 * 1024 })
  if (prepared.size > CHAT_IMAGE_MAX_BYTES) return { ok: false, message: "ფოტოს შემცირება ვერ მოხერხდა. აირჩიე 8 MB-ზე პატარა." }
  return { ok: true, file: prepared }
}

/** File input state shared by the user chat and the admin support chat. */
export function useChatImagePicker(onError: (message: string) => void) {
  const [image, setImage] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState("")
  const [preparing, setPreparing] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const previewRef = useRef("")
  // Only the latest choice may finish: the person can pick again or cancel while a photo is being shrunk.
  const choiceRef = useRef(0)

  const reset = useCallback(() => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current)
    previewRef.current = ""
    setPreviewUrl("")
    setImage(null)
  }, [])

  const clear = useCallback(() => {
    choiceRef.current += 1
    setPreparing(false)
    reset()
    if (inputRef.current) inputRef.current.value = ""
  }, [reset])

  useEffect(() => () => {
    choiceRef.current += 1
    if (previewRef.current) URL.revokeObjectURL(previewRef.current)
  }, [])

  async function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // Emptied at once, so choosing the same photo again still triggers a change.
    event.target.value = ""
    if (!file) return
    const choice = ++choiceRef.current
    onError("")
    reset()
    setPreparing(true)
    const result = await prepareChatImage(file)
    if (choice !== choiceRef.current) return
    setPreparing(false)
    if (!result.ok) { onError(result.message); return }
    previewRef.current = URL.createObjectURL(result.file)
    setPreviewUrl(previewRef.current)
    setImage(result.file)
  }

  return { image, previewUrl, preparing, inputRef, clear, handleChange }
}
