import { describe, expect, test } from "bun:test"
import data from "../testdata/requests.json"
import { createClient } from "./client"
import type { Modification } from "./generated/types"

// testdata/requests.json holds the requests that every SDK must send, made from the OpenAPI spec.

type Call = (...args: unknown[]) => Promise<{ error?: unknown }>

const BASE_URL = "https://api.test/v1"

describe("requests", () => {
  for (const { operationId, name, arguments: args, options, request, response } of data.cases) {
    test(`${operationId} (${name})`, async () => {
      const sent: { request: Request; body: string }[] = []
      const client = createClient(data.apiKey, {
        baseUrl: BASE_URL,
        fetch: (async (input: Request) => {
          sent.push({ request: input, body: await input.text() })
          const body = response.body === "file" ? "file" : JSON.stringify(response.body)
          return new Response(body, {
            status: response.status,
            headers: { "content-type": response.contentType },
          })
        }) as typeof fetch,
      })
      const method = (client as unknown as Record<string, Call | undefined>)[operationId]
      if (!method) throw new Error(`No method for the operation ${operationId}`)

      const values: unknown[] = Object.values(args)
      if (Object.keys(options).length > 0) values.push(options)
      expect((await method.apply(client, values)).error).toBeUndefined()

      expect(sent).toHaveLength(1)
      const [{ request: made, body: text }] = sent as [(typeof sent)[number]]
      const url = new URL(made.url)
      expect(made.method).toBe(request.method)
      expect(url.pathname).toBe(request.path)
      expect(Object.fromEntries(url.searchParams)).toEqual(request.query as Record<string, string>)

      if (request.body === null) return expect(text).toBe("")
      const expected: Record<string, unknown> = request.body
      const defaults: Record<string, unknown> = request.defaults
      const sentFields = Object.entries(JSON.parse(text) as Record<string, unknown>).filter(
        ([key, value]) => key in expected || !Bun.deepEquals(value, defaults[key]),
      )
      expect(Object.fromEntries(sentFields)).toEqual(expected)
    })
  }
})

test("Modification has every field of the API, and no other", () => {
  // `satisfies` fails the typecheck when this list and the type differ.
  const fields = {
    name: true,
    color: true,
    background: true,
    size: true,
    icon: true,
    src: true,
    text: true,
    href: true,
    barcode: true,
    qrcode: true,
    visible: true,
    star: true,
    rows: true,
    columns: true,
    title: true,
    date: true,
    values: true,
    captions: true,
    value: true,
    style: true,
    items: true,
    children: true,
  } satisfies Record<keyof Modification, true>

  expect(Object.keys(fields).sort()).toEqual([...data.modificationFields].sort())
})
