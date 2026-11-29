# Job Application Browser

A local, visible Chrome window controlled by this project through Playwright.

## What it does

- Opens a real Chrome window with a persistent profile (`browser/profile`).
- Ignores invalid HTTPS certificates, needed for some Tunisian public portals.
- Exposes local control endpoints for navigation, screenshots, text/HTML reading, clicking, filling, selecting, and key presses.
- Keeps cookies/sessions between runs.

## Security

- The server binds to `127.0.0.1` only.
- All control routes require the token in `browser/.token`.
- The Chrome profile contains live portal sessions. It is gitignored.
- Do not expose the port or copy the profile to another machine.

## Start

```powershell
cd C:\Projects\job-hunt
npm run browser
```

The Chrome window opens separately. The server prints:

```text
job-browser listening on http://127.0.0.1:7788
```

## CLI examples

```powershell
node cli.mjs health
node cli.mjs goto "https://concours.cni.tn/index.html"
node cli.mjs snapshot cni-account
node cli.mjs fill "input[formcontrolname=cin]" "<CIN from the hub get_profile tool>"
node cli.mjs fill "input[formcontrolname=mobile]" "<mobile>"
node cli.mjs fill "input[formcontrolname=email]" "<email>"
node cli.mjs fill "#code" "10"
node cli.mjs click "button:has-text('تسجيل الحساب')"
```

`snapshot` returns a PNG path plus visible page text. The PNG can be opened by the assistant with the normal file reader.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Browser status; no token required |
| GET | `/state` | Active tab and all tabs |
| POST | `/goto` | Navigate active tab |
| POST | `/screenshot` | Save PNG |
| POST | `/snapshot` | Save PNG and return visible text |
| POST | `/text` | Return visible text |
| POST | `/html` | Return page HTML |
| POST | `/click` | Click selector |
| POST | `/fill` | Fill input/textarea |
| POST | `/type` | Type with key events |
| POST | `/select` | Select option |
| POST | `/press` | Press keyboard key |
| POST | `/wait` | Wait milliseconds |
| POST | `/waitFor` | Wait for selector |
| POST | `/eval` | Evaluate JavaScript |
| GET | `/tabs` | List tabs |
| POST | `/use` | Switch active tab |
| POST | `/closeTab` | Close tab |
| POST | `/cookies` | Load cookies into the browser |
| POST | `/exportCookies` | Save one site's cookies to the portal's jar in the sessions folder (values never returned); use `npm run session -- <portal>` |

All POST bodies are JSON. Send the header `x-browser-token: <browser/.token>`.

## Human-in-the-loop

The browser is visible. Use it for form filling and navigation, but keep the user in control of:

- reCAPTCHA / image captcha
- email verification codes
- passwords
- final submission or any irreversible confirmation
