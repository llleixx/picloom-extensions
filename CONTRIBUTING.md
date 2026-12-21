# Contributing

**English** · [简体中文](CONTRIBUTING.zh-CN.md)

Build and test commands are in the [repository README](README.md#development).

## Plugin README structure

Each plugin maintains `README.md` in English and `README.zh-CN.md` in Chinese. Keep their structure, configuration and behavior descriptions aligned with the code.

Start with the plugin name, language links, a short description, and its ID, kind, and stages (for processors). Use these sections in order:

| Section                  | Content                                                                                                                                             |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Get started              | Link to the main site's installation guide; describe the configuration entry, how to connect it to an upload profile, and how to verify the result. |
| Configuration            | Use the columns **Field, Meaning, Required, Default, Constraints**. Include units and applicable ranges, secret, immutable or advanced settings.    |
| Behavior and limitations | Explain supported operations, results, failures and retry behavior, and limits that affect user choices.                                            |
| Development (optional)   | Include only plugin-specific build or verification steps; link to the root README for shared commands.                                              |

Include a usable JSON configuration example in Get started. Use placeholders for credentials; plugins without configuration fields may omit the example. Keep prose concise; omit SDK internals, release procedures and temporary release status. Theme documentation need not follow this structure.

## Documentation ownership

Plugin READMEs are the source for plugin-specific details. The main site maintains the plugin directory, installation workflow and pipeline recipes, linking directly to the Chinese README. Built-in plugin documentation stays in the main repository.

Link to the main site's [pipeline guide](https://llleixx.github.io/picloom/guide/pipelines.html) for shared timing and disposition rules instead of duplicating them. Keep plugin-specific exceptions in its README.

When adding a plugin, update the extension lists in both root READMEs and the main site's plugin list and sidebar. When changing behavior or configuration, update both plugin languages.

## Community extensions

Third-party plugins and themes are maintained in their own GitHub repositories and registered once in [`community.json`](community.json):

```json
{
  "id": "author.my-extension",
  "type": "plugin",
  "repo": "author/my-extension"
}
```

- `id` must be unique and cannot use the reserved `picloom.` or `builtin.` prefixes.
- `type` is `"plugin"` or `"theme"`, matching the archive's `plugin.json` or `theme.json`.
- `repo` is the GitHub `owner/name` repository publishing non-prerelease GitHub Releases with `<id>-<version>.zip` assets.

After the registration PR is merged, new releases in `repo` are picked up automatically by the registry workflow. Published version checksums are locked once indexed; bump the SemVer `version` for every update.
