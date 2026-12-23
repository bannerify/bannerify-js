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
