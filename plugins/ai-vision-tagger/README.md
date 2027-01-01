# AI Vision Tagger

**English** · [简体中文](README.zh-CN.md)

Use an OpenAI-compatible vision model to tag saved images and optionally match them to an existing collection.

`picloom.ai-vision-tagger` · `processor` · `post_save`

## Get started

Install the plugin ZIP using the [installation guide](https://llleixx.github.io/picloom/guide/plugins.html). In **Configuration → Pipelines**, add **AI Vision Tagger** to a post-save pipeline. Enter the full chat completions URL and a model ID that supports image input and JSON responses. Connect the pipeline to an upload profile.

```json
{
  "endpoint": "https://api.openai.com/v1/chat/completions",
  "apiKey": "YOUR_API_KEY",
  "model": "gpt-4o-mini",
  "language": "en-US",
  "maxTags": 5,
  "assignCollection": true,
  "prompt": "Suggest up to {maxTags} tags in {language}. Reuse relevant names from {existingTags}. Return a JSON object with a \"tags\" array and a \"collection\" chosen from {existingCollections}, or null if none fit.",
  "timeoutMs": 30000
}
```

For a passwordless local service such as Ollama, omit `apiKey` and use an endpoint reachable from Picloom. To test collection matching, sign in and create a collection such as “Landscapes”. Upload a related image through the profile without choosing a collection, then check its tags and collection in the image details.

To tag an existing image independently, create an **AI Vision Tagger** preset under **Configuration → Processing presets** with the settings above. Choose which of `language` (a language code such as `en-US` or `zh-CN`, up to 64 characters), `maxTags` (1–15) and `assignCollection` can change per run. The preset holds the endpoint, model, API key, prompt and timeout.

Open **Process image** in image details, select the preset, review the settings, then select **Start processing**. This sends the preview and any tag or collection names included in the prompt to the configured service. The provider may charge for each request.

## Configuration

| Field              | Meaning                                             | Required | Default                                      | Constraints                                         |
| ------------------ | --------------------------------------------------- | -------- | -------------------------------------------- | --------------------------------------------------- |
| `endpoint`         | Full chat completions URL                           | Yes      | `https://api.openai.com/v1/chat/completions` | HTTP or HTTPS, no embedded credentials or redirects |
| `apiKey`           | Bearer token for the endpoint                       | No       | —                                            | Secret, leave empty for a passwordless endpoint     |
| `model`            | Vision model ID at the endpoint                     | Yes      | —                                            | Non-empty string                                    |
| `language`         | Language for suggested tags                         | Yes      | `"en-US"`                                    | Non-empty string                                    |
| `maxTags`          | Maximum suggested tags per image                    | Yes      | `5`                                          | Integer, 1–15                                       |
| `assignCollection` | Match an unassigned image to an existing collection | Yes      | `false`                                      | Boolean                                             |
| `prompt`           | Full prompt sent to the vision model                | Yes      | Built-in tagging template                    | Advanced, 1–8000 characters                         |
| `timeoutMs`        | Preview and request time limit in milliseconds      | Yes      | `30000`                                      | Advanced, integer, 1000–120000                      |

The rendered template is the entire prompt. All four placeholders are optional. `{language}` inserts the tag language label and `{maxTags}` inserts the configured tag limit. `{existingTags}` and `{existingCollections}` insert JSON arrays of owner tag names and eligible collection names, respectively. Empty lists render as `[]`. Names inside those lists are inserted literally.

## Behavior and limitations

The endpoint receives an auto-oriented JPEG preview, at most 1024 pixels on its longest side. Transparent areas appear white. For animations, the model sees only the first frame. Guest uploads, blocked or deleted images, and files that cannot be decoded pass without contacting the endpoint. See the [post-save pipeline guide](https://llleixx.github.io/picloom/guide/pipelines.html).

Including `{existingTags}` triggers a lookup of up to 100 owner tag names. The default prompt asks the model to reuse relevant tags. The plugin removes control characters, surrounding whitespace and leading `#` signs. It keeps unique tags of 1–24 Unicode code points, ignoring case, and creates new tags as needed. It merges them with the image’s existing tags, keeping existing tags first and up to 100 tags in total.

With `assignCollection` enabled, an image that belongs to no collection can join one of the owner’s existing collections. For a custom prompt, include `{existingCollections}` to show the model up to 100 candidate names and ask it to return its choice in `"collection"`. The plugin matches the name case-insensitively and uses the stored collection ID. A missing or unknown name leaves the image unassigned. Images already in a collection skip matching.

Ask for a JSON object with a `"tags"` array of strings. The plugin sends `"response_format": {"type": "json_object"}` only when the rendered prompt contains `json` in any letter case. The plugin accepts plain JSON and automatically extracts JSON wrapped in a Markdown code fence or surrounding prose. It also accepts responses split across text blocks.

For automatic post-save pipelines, Picloom can retry rate limits, server errors, network failures and timeouts. Authentication failures, other rejected requests and malformed responses fail the step without retry.

## Development

Run `bun test plugins/ai-vision-tagger` from the repository root to verify preview generation and tagging with a simulated vision endpoint. Shared commands are in the [development guide](../../README.md#development).
