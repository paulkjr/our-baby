# Notice: licence, artwork and attribution

## Two licences in one repository

**The code** (everything in `apps/web/src`, the scripts, the Docker and deploy files) is released under the GNU General Public License v3.0 or later, see [`LICENSE`](LICENSE). You may use, study, change and share it under those terms.

**The artwork is not.** It is © 2026 paulkjr (paulkmusic). All rights reserved. The GPL does not cover it, and no licence to reuse it is given:

| Artwork | Where |
|---|---|
| The 3D dragon (the model, its animations, textures and pictures of it) | `apps/web/public/login/dragon.glb`, `apps/web/public/login/dragon-pose.webp` |
| The app icon and the dino mark | `apps/web/public/icons/*`, `apps/web/src/app/icon.svg`, `apps/web/src/app/apple-icon.png`, `apps/web/src/app/favicon.ico` |
| The animal avatars | `apps/web/public/avatars/*` |
| The screenshots, the cover image and other pictures of the app | `docs/screenshots/*` |
| The name and look of "Our Baby" as a product | |

You may run this repository as it is, unchanged, for your own family, and GitHub may show and fork it as its terms allow. You may **not** copy the artwork into other projects, apps, games, websites, merchandise or AI training sets, sell it, or ship it in a modified or rebranded version of the app. If you publish your own fork or build, replace the files listed above with your own.

To ask about using the artwork, open an issue or write through [ko-fi.com/paulkmusic](https://ko-fi.com/paulkmusic).

## Third-party

| Component | Use | Licence |
|---|---|---|
| [Next.js](https://github.com/vercel/next.js), [React](https://github.com/facebook/react) | The web app | MIT |
| [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss) | Styles | MIT |
| [three.js](https://github.com/mrdoob/three.js) | Draws the 3D dragon on the sign-in page | MIT |
| [SimpleWebAuthn](https://github.com/MasterKale/SimpleWebAuthn) | Face ID / fingerprint sign-in (passkeys) | MIT |
| [Lucide](https://github.com/lucide-icons/lucide) | Interface icons | ISC |
| [Fraunces](https://github.com/undercasetype/Fraunces), [Nunito Sans](https://github.com/googlefonts/NunitoSans) | Fonts, bundled into the build by `next/font` | SIL Open Font License 1.1 |

The sample baby, family and entries in demo mode, and the Owlet demo readings, are made up.

## Services and trademarks

* **Owlet** and **Owlet Smart Sock** are trademarks of Owlet Baby Care, Inc. **Home Assistant** is a trademark of the Open Home Foundation. **Face ID**, **Touch ID** and **iPhone** are trademarks of Apple Inc. The names are used only to say what this project works with. Our Baby is not made, endorsed or supported by any of them, and it uses none of their logos or artwork.
* Our Baby never contacts Owlet's servers. Owlet readings come only from your own Home Assistant, through its community Owlet integration.

## Not a medical device

Owlet readings in Our Baby are informational monitoring data, shown as Home Assistant reports them. They are not a medical device, a diagnosis or an emergency alert. Alarms come from the Owlet app and base station.
