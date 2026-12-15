# assetviewer

A feature-rich, unofficial and non-affiliated asset viewer for the cosmetic providers the Prometheus patches unlock:
[Lunar Client](https://github.com/prometheusreengineering/minecraft-lunar),
[Essential Mod](https://github.com/prometheusreengineering/minecraft-essential) and
[Dawn Client](https://github.com/prometheusreengineering/minecraft-dawn). Open it at
[assetviewer.prometheusreengineer.ing](https://assetviewer.prometheusreengineer.ing).

[![Discord](https://img.shields.io/discord/1197794960985043034?style=for-the-badge&label=Discord&color=rgb(88%2C%20101%2C%20242)%20)](https://discord.gg/BFDWmPfmXg)
[![Unit tests](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fprometheusreengineering%2Fassetviewer%2Fbadges%2Funit-tests.json&style=for-the-badge)](https://github.com/prometheusreengineering/assetviewer/actions/workflows/ci.yml)
[![Coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fprometheusreengineering%2Fassetviewer%2Fbadges%2Fcoverage.json&style=for-the-badge)](https://github.com/prometheusreengineering/assetviewer/actions/workflows/ci.yml)

## Features

- Browses ALL cosmetics, emotes and resources on Lunar Client's public asset CDN (6,500+ items), and every cosmetic on
  Dawn Client's asset CDN (860+ items, with animated textures).
- Shows Essential Mod cosmetics from your own installation: pick the cosmetic dumps folder (written by the Prometheus
  patch) and Essential Mod's `cosmetic-cache` folder, and they are read locally in your browser. Nothing of
  Essential Mod is hosted here and nothing is uploaded. Glow layers, animated textures, colour variants, sides, skin
  masks, particle effects, and emotes with their sounds are all shown.
- Previews every cosmetic in 3D: hats, cloaks, wings, pets, suits, auras and more, with their animations.
- Plays emotes on a player, including props and particle effects.
- Shows cosmetics on a player with any Minecraft skin (wide or slim arms), alone or as a full outfit in the outfit builder.
- Search, filter and sort on any field, with the view kept in the URL so it can be shared.
- Collections, side-by-side compare and ZIP export of the source files.
- Essential Mod outfits follow Essential Mod's own rules: items that can't be worn together, parts hidden by other
  cosmetics or by armor (drawn stand-in pieces, in any of Essential Mod's three armor modes), and any Essential Mod emote as
  the pose.
- Runs entirely in the browser; downloaded files are cached locally.


## Building from source

[CONTRIBUTING.md](CONTRIBUTING.md) has the details: building, tests, CI, the rules and releasing.

## Disclaimer

This project is intended for educational purposes only. We are not responsible for any damage caused by this project.

The asset viewer is not affiliated with or endorsed by Lunar Client (Moonsworth), Dawn Client (Feather), Essential Mod
(ModCore) or their developers. Their cosmetics and assets belong to their owners. Nothing of Essential Mod's is hosted
here: the viewer reads it from your own installation, in your browser.

## License

AGPL-3.0-or-later © Prometheus Reengineering
