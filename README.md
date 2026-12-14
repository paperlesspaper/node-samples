# paperlesspaper node-samples

Replace the image on an existing paper with the [paperlesspaper API](https://docs.paperlesspaper.de/api-guide/updating-an-image). This example accompanies the [blog tutorial](https://paperlesspaper.de/en/blog/using-the-api).

## Setup

Use a supported Node.js LTS release (minimum Node.js 18.3) and npm.

```sh
npm ci
cp .env.example .env
```

Create an [API key in your account](https://web.paperlesspaper.de/account) and set `PAPERLESSPAPER_API_KEY` in `.env`. You can also export it in your shell. Keep the key private.

The default API base is `https://api.paperlesspaper.de/v1`. If you used an earlier version of this example, remove the old `PAPERLESSPAPER_API_BASE` override from your environment and `.env`. Only override it for a trusted server, since the script sends your key in the `x-api-key` header.

## Upload an image

Open an existing paper in the web app and copy its **paper ID** from the URL. Replace `YOUR_PAPER_ID` below. Running this command updates the paper and can change the image on your frame.

```sh
node upload-image.mjs YOUR_PAPER_ID ./cow.png
```

The script sends the file as `picture` in a multipart POST to `/papers/uploadSingleImage/{paperId}`. The server prepares it for the device. Check `imageUpdatedAt` in the returned paper to confirm the update.

## Optional [upload fields](https://docs.paperlesspaper.de/api-reference/papers/uploadsingleimage/paperid/post)

```sh
npm run upload:image -- YOUR_PAPER_ID ./original.jpg \
  --picture-device ./device-ready.png \
  --settings '{"orientation":"portrait"}'
```

| Option | Effect |
| --- | --- |
| `--picture-device <path>` | Send a preprocessed image directly to the frame and keep the original for the app. |
| `--picture-editable <path>` | Supply a JSON file with matching editor state. Omit it to preserve the saved canvas. |
| `--settings <json>` | Merge a JSON object into paper settings before processing. |
| `--force-upload` | Send the image even if it is unchanged. |
| `--snapshot-current-frame` | Use only if this paper was already visible on the frame before the upload. |

You can also import the function. Pass JSON fields as JavaScript objects.

```js
import { uploadPaperImage } from "./upload-image.mjs";

const paper = await uploadPaperImage("YOUR_PAPER_ID", "./cow.png", {
  settings: { orientation: "portrait" },
});
console.log(paper.imageUpdatedAt);
```

Run `node upload-image.mjs --help` for CLI usage or `npm test` to test locally without an API key or a frame.
