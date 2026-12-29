# Vercel Token Pass

An OpenChamber extension that shows your Vercel AI Gateway Token Pass usage in Settings → Usage. It registers a usage provider through OpenChamber's extension `quota` role, with `service.provides: ["quota"]` and `contributes.quota.providers: ["vercel"]`.

## Install

[Install in OpenChamber](openchamber://extensions/install?url=https%3A%2F%2Fgithub.com%2FFactor-scd%2Fopenchamber-vercel-token-pass)

Or open Settings → Extensions, paste `https://github.com/Factor-scd/openchamber-vercel-token-pass` into the folder, zip, or URL field, and choose Add.

On install, approve the local service and the `vercel` provider credential.

The service reads the Vercel AI Gateway key that OpenCode stores for the `vercel` provider. Connect that provider in Settings → Providers → Vercel AI Gateway first. The key stays in OpenChamber and OpenCode, and the page never sees it. A key that exists only in the `AI_GATEWAY_API_KEY` environment variable is not handed to the extension.

## What it shows

After install, a usage card appears after the built-in cards in Settings → Usage. It shows the same percentages as the Token Pass page in Vercel:

- Monthly allowance used with its reset date
- 5-hour limit used with its reset time

The plan label is `Token Pass` when a Token Pass is active, and `AI Gateway` otherwise. When the Vercel response has no monthly `granted` field, the Monthly percentage is derived from the 5-hour limit, which is 20% of the allowance. When both are absent, the Monthly row shows remaining dollars without a percentage. Token Pass Plus has no 5-hour window, so that row is omitted. The AI Gateway credits balance stays in dollars because Vercel reports it only as a balance.

Tick Show in Work Status in Settings → Usage and the 5-hour reading joins the header rate limits, Work Status, the phone popover, and the desktop tray.

## Requirements

- OpenChamber 2.10.0 or newer
- Web or desktop. Extensions do not run in VS Code.
- A Vercel AI Gateway credential connected as the `vercel` provider on the OpenChamber server

## Development

Run from the repository root:

```sh
bun install
bun test
bunx openchamber-guest-bundle --node service/main.ts service/main.js
bunx openchamber-guest-check
```

`service/main.js` is the built entry and is committed. Edit `service/main.ts` and `service/usage.ts`, then rebuild it after changes.

Files:

- `package.json` is the extension manifest.
- `service/usage.ts` maps `GET https://ai-gateway.vercel.sh/v1/credits` into the usage provider shape.
- `service/main.ts` serves `/health` and `/quota`.
- `assets/vercel.svg` is the icon.

## License

MIT. `service/main.js` bundles `@openchamber/sdk`; its notice is in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
