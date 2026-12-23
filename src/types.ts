import type { ErrorResponse } from "./generated/types"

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
      error?: never
    }
  | {
      result?: never
      error: ErrorResponse["error"] | (typeof timeoutError)["error"]
    }
