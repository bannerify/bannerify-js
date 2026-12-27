import { HTTPError, TimeoutError } from "ky"
import type { ErrorResponse, ModificationWarning } from "./generated/types"
import { type Result, timeoutError } from "./types"

type Answer = {
  headers: Headers
  arrayBuffer: () => Promise<ArrayBuffer>
  json: <T>() => Promise<T>
}

/**
 * What the generated methods need of the HTTP client, a `ky` instance. It keeps the types of `ky`,
 * which the package bundles, out of the published declarations.
 */
export type Http = Record<
  "get" | "post" | "put" | "patch" | "delete",
  (url: string, options: { json?: unknown; searchParams?: Record<string, string> }) => Promise<Answer>
>

/** The error of a refused request. A proxy in front of the API can answer a body that is not its JSON. */
export async function readError(response: Response): Promise<ErrorResponse["error"]> {
  const body = await response.text()
  try {
    const { error } = JSON.parse(body) as Partial<ErrorResponse>
    if (error) return error
  } catch {
    // Not JSON: the error below holds the text.
  }
  return {
    // @ts-ignore – the API has no such code
    code: "HTTP_ERROR",
    message: `HTTP ${response.status}: ${body.slice(0, 200)}`,
    docs: "https://bannerify.co/docs",
    requestId: "N/A",
  }
}

/** What the render did not use of the modifications. The header is absent when it used all of them. */
const readWarnings = ({ headers }: Answer): { warnings?: ModificationWarning[] } => {
  const warnings = headers.get("Bannerify-Warnings")
  return warnings ? { warnings: JSON.parse(warnings) as ModificationWarning[] } : {}
}

/** Runs a request, and answers what the API refuses, or a timeout, as `error`. */
export async function request<T>(
  send: () => Promise<Answer>,
  read: (answer: Answer) => Promise<T>,
): Promise<Result<T>> {
  try {
    const answer = await send()
    return { result: await read(answer), ...readWarnings(answer) }
  } catch (e) {
    if (e instanceof HTTPError) return { error: await readError(e.response) }
    if (e instanceof TimeoutError) {
      return { error: timeoutError.error }
    }
    throw e
  }
}

/** The query of a request, without the parameters that are not set. */
export const query = (params: Record<string, string | number | boolean | undefined>) =>
  Object.fromEntries(
    Object.entries(params).flatMap(([key, value]) =>
      value === undefined ? [] : [[key, String(value)]],
    ),
  )
