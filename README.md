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

<!-- methods:start -->
| Method | Description | Result |
| --- | --- | --- |
| `createImage(templateId, options?)` | Render a template as an image and return the image file in the response body. | `ArrayBuffer` |
| `createPdf(templateId, options?)` | Render a template as a PDF and return the PDF file in the response body. | `ArrayBuffer` |
| `createStoredImage(templateId, options?)` | Render a template as an image, save the file, and return its URL. | `string` |
| `createStoredPdf(templateId, options?)` | Render a template as a PDF, save the file, and return its URL. | `string` |
| `getInfo()` | Return the id, name, and creation date of the workspace that owns the API key. | `GetInfoResponse` |
| `getTemplate(id)` | Return one template with its layers. | `GetTemplateResponse` |
| `getVideo(id)` | Beta. Read a video of `POST /v1/templates/renderVideo` by its id: its status, and its URL once it is done. | `Video` |
| `listTemplates(options?)` | List the templates of the workspace that owns the API key. | `ListTemplatesResponse` |
<!-- methods:end -->

These methods are written by hand:

| Method                                    | Result                                            |
| ----------------------------------------- | ------------------------------------------------- |
| `createVideo(templateId, options)`        | the id of a video, without waiting for the render |
| `renderAndWaitVideo(templateId, options)` | the URL of the MP4                                |

`renderVideo(templateId, options)` and `watchVideo(id)` stream the events of a render.
`generateImageSignedUrl(templateId, options)` and `generateVideoSignedUrl(templateId, options)`
answer a URL to put in a page, without a request.

Documentation: https://bannerify.co/docs/sdk/js/overview

## Development

`src/generated` and the method table above are made from the OpenAPI spec of the API. In the Bannerify repository, run
`bun run sdks:generate`; do not edit these files.
