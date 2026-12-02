# BaseCamp brand assets

Place the official BaseCamp logo here as **`basecamp-logo.png`**. Nothing else needs to change:
`<BasecampLogo />` (`src/components/brand/BasecampLogo`) reads this folder through `brandAssets.ts`,
and every screen renders the logo only through that component.

| File | Required | Used for |
| --- | --- | --- |
| `basecamp-logo.png` | yes (activates the image logo) | every variant unless a dedicated file below exists |
| `basecamp-logo-dark.png` | optional | dark surfaces (header, kiosk screens, popup) |
| `basecamp-logo-light.png` | optional | light surfaces (`variant="print"`, A5 preview in a later version) |

Until `basecamp-logo.png` exists the header shows the text wordmark `BASECAMP` and the other logo
slots (member screen, popup, print) render nothing. Do not add temporary or generated artwork.

The component keeps the PNG aspect ratio (`object-fit: contain`, height-driven sizing, no crop,
no stretch, no colour filter). Sizes per variant live in `BasecampLogo.tsx`.
