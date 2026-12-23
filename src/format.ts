import { imageFormats } from "./generated/types"

export type ImageFormat = (typeof imageFormats)[number]

const supported = new Intl.ListFormat("en", { type: "disjunction" }).format(imageFormats)

export type FormatValidationError = {
  message: string
}

export type FormatValidationResult =
  | { ok: true; format: ImageFormat }
  | { ok: false; error: FormatValidationError }

const isSupportedFormat = (value: string): value is ImageFormat =>
  (imageFormats as readonly string[]).includes(value)

export const validateImageFormat = (value?: string): FormatValidationResult => {
  if (!value) {
    return { ok: true, format: "png" }
  }

  if (isSupportedFormat(value)) {
    return { ok: true, format: value }
  }

  return {
    ok: false,
    error: {
      message: `Unsupported format "${value}". Valid formats are ${supported}.`,
    },
  }
}
