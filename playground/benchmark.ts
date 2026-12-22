import { createClient } from "../src"
import fs from "node:fs/promises"
const client = createClient(process.env.API_KEY!, {
  timeout: 60000,
})

let total = 0

setInterval(() => {
  console.log(total)
}, 3e3)

const runOne = async (i: number) => {
  const time = Date.now()
  const result = await client.createImage("tpl_iCvSUAtrcU", {
    // nocache: true,
    // format: "webp",
    // modifications: [{ name: "Table", rows: [] }],
    modifications: [{ name: "Text 3", text: "Hello + " + i }],
  })
  if (result.error) {
    console.log(result.error)
    process.exit(1)
  }
  console.log("res", Date.now() - time)
  try {
    await fs.writeFile(
      `./playground/output/benchmark-${i % 10}.png`,
      Buffer.from((result as any).result as ArrayBuffer) as any,
    )
  } catch (e) {
    console.log(e, result)
  }
  total++
}

// 10 workers take the next request until 1000 are done.
let next = 0
await Promise.all(
  Array.from({ length: 10 }, async () => {
    while (next < 1000) await runOne(next++)
  }),
)
