import { expect, test } from "bun:test"
import { createClient } from "./client"

const answering = (status: number, body: string) =>
  createClient("key", {
    fetch: (async () => new Response(body, { status })) as unknown as typeof fetch,
  })

test("a refused request answers the error of the API", async () => {
  const error = { code: "NOT_FOUND", message: "No template", docs: "", requestId: "req_1" }
  const result = await answering(404, JSON.stringify({ error })).createPdf("tpl_x")
  expect(result.error as unknown).toEqual(error)
})

test("an error that is not JSON is an HTTP_ERROR, not an exception", async () => {
  const client = answering(403, "<html>Forbidden</html>")
  const { error } = await client.createPdf("tpl_x")
  expect(String(error?.code)).toBe("HTTP_ERROR")
  expect(error?.message).toBe("HTTP 403: <html>Forbidden</html>")

  const events = await Array.fromAsync(await client.renderVideo("tpl_x"))
  expect(events).toHaveLength(1)
  expect(events[0]).toMatchObject({ type: "error", error: { code: "HTTP_ERROR" } })
})

test("a render answers what it did not use of the modifications", async () => {
  const warnings = [{ code: "LAYER_NOT_FOUND", name: "titel", message: "No layer" }]
  const bodies: unknown[] = []
  const client = createClient("key", {
    fetch: (async (request: Request) => {
      bodies.push(await request.json())
      const headers = { "Bannerify-Warnings": JSON.stringify(warnings) }
      return new Response('{"url":"https://e.co/a.png"}', { headers })
    }) as unknown as typeof fetch,
  })
  const modifications = { titel: "Sale" }
  expect(await client.createStoredImage("tpl_x", { modifications }) as unknown).toEqual({
    result: "https://e.co/a.png",
    warnings,
  })
  expect((await client.createImage("tpl_x")).warnings as unknown).toEqual(warnings)
  expect(bodies[0]).toMatchObject({ modifications })
})
