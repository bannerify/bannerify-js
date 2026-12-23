# Bannerify JavaScript SDK

```sh
bun add bannerify-js
```

```ts
import { createClient } from "bannerify-js"

const bannerify = createClient("YOUR_API_KEY")

const { result, error } = await bannerify.createImage("tpl_xxx", {
  modifications: [{ name: "headline", text: "Summer sale" }],
})
```

Each method answers `{ result }`, or `{ error }` with the `code` and `message` of the API.

| Method                                    | Result                                            |
| ----------------------------------------- | ------------------------------------------------- |
| `createImage(templateId, options)`        | the image, as an `ArrayBuffer`                    |
| `createPdf(templateId, options)`          | the PDF, as an `ArrayBuffer`                      |
| `createStoredImage(templateId, options)`  | the URL of the stored image                       |
| `createStoredPdf(templateId, options)`    | the URL of the stored PDF                         |
| `listTemplates(options)`                  | the templates of the workspace                    |
| `getTemplate(id)`                         | one template with its layers                      |
| `getInfo()`                               | the workspace of the API key                      |
| `createVideo(templateId, options)`        | the id of a video, without waiting for the render |
| `renderAndWaitVideo(templateId, options)` | the URL of the MP4                                |
| `getVideo(id)`                            | the status of a video, and its URL once done      |

`renderVideo(templateId, options)` and `watchVideo(id)` stream the events of a render.
`generateImageSignedUrl(templateId, options)` and `generateVideoSignedUrl(templateId, options)`
answer a URL to put in a page, without a request.

Documentation: https://bannerify.co/docs/sdk/js/overview

## Development

`src/generated` is made from the OpenAPI spec of the API. In the Bannerify repository, run
`bun run sdks:generate`; do not edit these files.
