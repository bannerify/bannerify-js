import ky, { HTTPError, TimeoutError } from "ky"
import { validateImageFormat } from "./format"
import { GeneratedApi } from "./generated/api"
import type {
  CreateImageOptions,
  CreatePdfOptions,
  CreateStoredImageOptions,
  ErrorResponse,
  Modification,
  ModificationWarning,
} from "./generated/types"
import { readError, request } from "./request"
import { getTelemetry } from "./telemetry"
import { type Result, timeoutError } from "./types"

const invalidFormatResult = <T>(message: string): Result<T> => ({
  error: {
    // @ts-ignore – local validation error
    code: "INVALID_FORMAT",
    docs: "https://bannerify.co/docs",
    message,
    requestId: "local",
  },
})

interface Options {
  fetch?: typeof fetch
  baseUrl?: string
  // default 10s
  timeout?: number
}

/** Only a signed URL has a use for `nocache`: the other requests do not send it. */
type Unused = { nocache?: boolean }

type SignedUrlOptions = Pick<CreateImageOptions, "format" | "modifications" | "quality"> &
  Unused & {
    /** For a video template: the frame of the video to draw, from 0. */
    frame?: number
  }

type VideoSignedUrlOptions = {
  modifications?: Modification[] | Record<string, unknown>
  nocache?: boolean
  /** `m3u8` (the default): the video link, an HLS playlist. `mp4`: the MP4 file. */
  format?: "m3u8" | "mp4"
}

type RenderVideoOptions = {
  modifications?: Modification[] | Record<string, unknown>
}

/**
 * An event of `renderVideo`. A video gets its id (`created`), waits in line (`queued`, with the
 * renders before it), renders its frames (`progress`, from 0 to 1), and ends with `done` and the
 * URL of the MP4, or `error`.
 */
export type RenderVideoEvent =
  | { type: "created"; id: string; warnings: ModificationWarning[] }
  | { type: "queued"; ahead: number }
  | { type: "progress"; frame: number; totalFrames: number; progress: number }
  | { type: "done"; url: string }
  | { type: "error"; error: ErrorResponse["error"] | (typeof timeoutError)["error"] }

/** The JSON of each `data` field of a server-sent event stream. */
async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<RenderVideoEvent> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    buffer += decoder.decode(read.value, { stream: true })
    let end = buffer.indexOf("\n\n")
    while (end !== -1) {
      const data = buffer
        .slice(0, end)
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n")
      buffer = buffer.slice(end + 2)
      if (data) yield JSON.parse(data) as RenderVideoEvent
      end = buffer.indexOf("\n\n")
    }
  }
}

/** What opening a stream of video events gives: its body, a last event, or nothing to try again. */
type OpenedEvents = { body: ReadableStream<Uint8Array> } | { event: RenderVideoEvent } | null

/** The waits before each new read of a video whose stream dropped. */
const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000]

const connectionLost = (id?: string): RenderVideoEvent => ({
  type: "error",
  error: {
    ...timeoutError.error,
    message: id
      ? `Lost the connection to the video ${id}. Read it again with getVideo.`
      : "Lost the connection before the video got an id.",
  },
})

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export function createClient(apiKey: string, opts?: Options) {
  return new Bannerify(apiKey, opts)
}

const createHttp = (apiKey: string, baseUrl: string, opts?: Options) => {
  const telemetry = getTelemetry()
  return ky.create({
    fetch: opts?.fetch || globalThis.fetch.bind(globalThis),
    prefixUrl: baseUrl,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "X-SDK-Version": `${telemetry?.sdkVersions}`,
      "X-Platform": telemetry?.platform,
      "X-Runtime": telemetry?.runtime,
    },
    timeout: opts?.timeout ?? 60e3,
  })
}

/** The methods that only send a request are in `generated/api.ts`, made from the OpenAPI spec. */
export class Bannerify extends GeneratedApi {
  readonly #apiKey: string

  readonly #baseUrl: string

  readonly #client: ReturnType<typeof createHttp>

  constructor(apiKey: string, opts?: Options) {
    const baseUrl = opts?.baseUrl || "https://api.bannerify.co/v1"
    const client = createHttp(apiKey, baseUrl, opts)
    super(client, apiKey)
    this.#apiKey = apiKey
    this.#baseUrl = baseUrl
    this.#client = client
  }

  override async createImage(templateId: string, options?: CreateImageOptions & Unused) {
    const format = validateImageFormat(options?.format)
    if (!format.ok) return invalidFormatResult<ArrayBuffer>(format.error.message)
    return super.createImage(templateId, { ...options, format: format.format })
  }

  /** The PDF endpoint has no use for the image options, which it accepts and does not send. */
  override createPdf(
    templateId: string,
    options?: CreatePdfOptions & Pick<CreateImageOptions, "format" | "quality"> & Unused,
  ) {
    return super.createPdf(templateId, options)
  }

  override async createStoredImage(
    templateId: string,
    options?: CreateStoredImageOptions & Unused,
  ) {
    const format = validateImageFormat(options?.format)
    if (!format.ok) return invalidFormatResult<string>(format.error.message)
    return super.createStoredImage(templateId, { ...options, format: format.format })
  }

  /**
   * Renders a video template, and streams its events:
   *
   *   for await (const event of await bannerify.renderVideo("tpl_xxx")) {
   *     if (event.type === "progress") console.log(Math.round(event.progress * 100))
   *     if (event.type === "done") console.log(event.url)
   *   }
   *
   * The last event is `done` or `error`. Each second of the video counts as one generation, and as two at 60 fps.
   */
  async renderVideo(
    templateId: string,
    options?: RenderVideoOptions,
  ): Promise<AsyncGenerator<RenderVideoEvent>> {
    return this.#followVideo(() =>
      this.#openEvents(() =>
        this.#client.post("templates/renderVideo", {
          searchParams: { stream: "true" },
          json: {
            modifications: options?.modifications ?? [],
            templateId,
            apiKey: this.#apiKey,
          },
          headers: { Accept: "text/event-stream" },
          retry: 0,
        }),
        false,
      ),
    )
  }

  /**
   * Starts a video and answers its id at once, without waiting for the render. Read the video later
   * with `getVideo` or `watchVideo`.
   */
  async createVideo(
    templateId: string,
    options?: RenderVideoOptions,
  ): Promise<Result<{ id: string; status: "queued" }>> {
    return request(
      () =>
        this.#client.post("templates/renderVideo", {
          searchParams: { wait: "false" },
          json: { modifications: options?.modifications ?? [], templateId, apiKey: this.#apiKey },
          retry: 0,
        }),
      (response) => response.json<{ id: string; status: "queued" }>(),
    )
  }

  /** Streams the events of the video `id` again, from its latest one, as `renderVideo` does. */
  async watchVideo(id: string): Promise<AsyncGenerator<RenderVideoEvent>> {
    return this.#followVideo(() => this.#openVideoEvents(id), id)
  }

  #openVideoEvents(id: string) {
    return this.#openEvents(() =>
      this.#client.get(`videos/${encodeURIComponent(id)}`, {
        searchParams: { apiKey: this.#apiKey, stream: "true" },
        headers: { Accept: "text/event-stream" },
      }),
      true,
    )
  }

  /**
   * A refused request is the last event. A timeout or a network error is tried again, and a server
   * error too when `retryServerErrors`: a new `renderVideo` request would render a second video.
   */
  async #openEvents(
    request: () => Promise<Response>,
    retryServerErrors: boolean,
  ): Promise<OpenedEvents> {
    try {
      const res = await request()
      return res.body ? { body: res.body } : null
    } catch (e) {
      if (e instanceof HTTPError && (e.response.status < 500 || !retryServerErrors)) {
        return { event: { type: "error", error: await readError(e.response) } }
      }
      if (e instanceof HTTPError || e instanceof TimeoutError || e instanceof TypeError) return null
      throw e
    }
  }

  /**
   * The events of a video until `done` or `error`. When the stream drops, it reads the video again
   * by its id (`created`), so the video is not rendered twice.
   */
  async *#followVideo(
    open: () => Promise<OpenedEvents>,
    id?: string,
  ): AsyncGenerator<RenderVideoEvent> {
    let videoId = id
    for (let attempt = 0; ; attempt++) {
      const opened = await open()
      if (opened && "event" in opened) {
        yield opened.event
        return
      }
      if (opened) {
        try {
          for await (const event of readEvents(opened.body)) {
            if (event.type === "created") videoId = event.id
            yield event
            if (event.type === "done" || event.type === "error") return
          }
        } catch {
          // The connection dropped: read the video again below.
        }
      }
      const delay = RECONNECT_DELAYS_MS[attempt]
      if (!videoId || delay === undefined) {
        yield connectionLost(videoId)
        return
      }
      await sleep(delay)
      const reopened = videoId
      open = () => this.#openVideoEvents(reopened)
    }
  }

  /** Renders a video template, and answers the URL of the MP4 once it is stored. */
  async renderAndWaitVideo(
    templateId: string,
    options?: RenderVideoOptions,
  ): Promise<Result<string>> {
    let warnings: ModificationWarning[] = []
    for await (const event of await this.renderVideo(templateId, options)) {
      if (event.type === "created") warnings = event.warnings ?? []
      if (event.type === "done") {
        return { result: event.url, ...(warnings.length > 0 && { warnings }) }
      }
      if (event.type === "error") return { error: event.error }
    }
    return { error: { ...timeoutError.error, message: "The render ended without a video" } }
  }

  #hashText = async (text: string) => {
    const myText = new TextEncoder().encode(text)
    const myDigest = await crypto.subtle.digest({ name: "SHA-256" }, myText)
    const hashArray = Array.from(new Uint8Array(myDigest))
    const hashHex = hashArray.map((b) => b.toString(16).padStart(2, "0")).join("")
    return hashHex
  }

  // The signature is an HMAC keyed with the API key itself, so a signed URL can
  // be shared without exposing anything that can sign a different one. The
  // apiKeyHashed in the URL only tells the server which key to verify with.
  #signText = async (text: string) => {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(this.#apiKey),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    )
    const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text))
    return Array.from(new Uint8Array(signature))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
  }

  async generateImageSignedUrl(templateId: string, options?: SignedUrlOptions) {
    const searchParams = new URLSearchParams()
    if (options?.format) {
      const normalizedFormat = validateImageFormat(options.format)
      if (!normalizedFormat.ok) {
        throw new Error(normalizedFormat.error.message)
      }
      searchParams.set("format", normalizedFormat.format)
    }
    if (options?.quality !== undefined) {
      searchParams.set("quality", String(options.quality))
    }
    if (options?.modifications) {
      searchParams.set("modifications", JSON.stringify(options?.modifications))
    }
    if (options?.frame !== undefined) {
      searchParams.set("frame", String(options.frame))
    }
    if (options?.nocache) {
      searchParams.set("nocache", "true")
    }
    return this.#signUrl(templateId, searchParams)
  }

  /**
   * The signed URL of a video template, to put in a page or a post: no request is made. With
   * `m3u8` (the default) it is the video link, an HLS playlist that starts to play while the video
   * renders, and plays at once when it rendered before. With `mp4` it redirects to the MP4 once it
   * rendered, for videos of up to 15 seconds.
   *
   * @example
   *   const url = await bannerify.generateVideoSignedUrl("tpl_xxx", {
   *     modifications: [{ name: "Title", text: "Hello" }],
   *   })
   *   // <video src={url}> plays it in Safari; elsewhere use an HLS player such as hls.js
   */
  async generateVideoSignedUrl(templateId: string, options?: VideoSignedUrlOptions) {
    const searchParams = new URLSearchParams()
    if (options?.format) {
      searchParams.set("format", options.format)
    }
    if (options?.modifications) {
      searchParams.set("modifications", JSON.stringify(options.modifications))
    }
    if (options?.nocache) {
      searchParams.set("nocache", "true")
    }
    return this.#signUrl(templateId, searchParams)
  }

  async #signUrl(templateId: string, searchParams: URLSearchParams) {
    searchParams.set("apiKeyHashed", await this.#hashText(this.#apiKey))
    searchParams.set("templateId", templateId)
    searchParams.sort()
    searchParams.set("sign", await this.#signText(searchParams.toString()))
    return `${this.#baseUrl}/templates/signedurl?${searchParams.toString()}`
  }
}
