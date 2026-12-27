import type { ErrorResponse, ModificationWarning } from "./generated/types"

export const timeoutError = {
  error: {
    // @ts-ignore
    code: "TIMEOUT_ERROR",
    message: "No response",
    docs: "",
    requestId: "N/A",
  },
}

export type Result<R> =
  | {
      result: R
      /** What the render did not use of the modifications, when there is something. */
      warnings?: ModificationWarning[]
      error?: never
    }
  | {
      result?: never
      warnings?: never
      error: ErrorResponse["error"] | (typeof timeoutError)["error"]
    }
