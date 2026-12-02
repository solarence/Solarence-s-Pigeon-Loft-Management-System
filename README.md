# Solarence's Pigeon Loft Management System

Help maintain racing pigeon loft records and generate family trees.

**Version 1.1.** See [UPDATE.md](UPDATE.md) for what's new since 1.0.0.

## Features

- Maintain bird genealogy, breeding, medical and competition results
- Photo and document uploads, with a built-in viewer (zoom, gallery, PDF preview and print)
- Interactive pedigree tree with pan, zoom and click-to-centre
- Printable pedigree reports with a configurable information box, field toggles and saveable templates
- Club code detection from ring numbers, with an editable list of clubs and organisations
- Award winner cups 🏆 on sires, dams and offspring
- Dark mode, theme colours (hex or Pantone-style swatches), font choices and a custom corner icon
- Backup and restore that merges without creating duplicates
- Password-protected, so it is safe to make web-facing
## Screenshots

- Fully Customisable Pedigree Reports (some examples):
<img width="305" height="430" alt="image" src="https://github.com/user-attachments/assets/7a34a3b4-2d64-4ecb-bacc-107fa88d58e8" />
<img width="305" height="430" alt="image" src="https://github.com/user-attachments/assets/7d323116-6c9e-40cf-90b9-1e266acc4142" />
<img width="430" height="305" alt="image" src="https://github.com/user-attachments/assets/851695f6-01f2-4117-8610-77c66d4b1a73" />

## What's new in 1.1

- Dark mode, corner loft icon, theme colour palette and font pickers
- Club code editor and automatic Club Association on bird profiles
- Offspring listing and entry, with automatic parent linking
- "History" event type, plus edit and delete for events
- Interactive family tree view
- Lightbox viewer with zoom, gallery navigation, PDF preview and print
- Owned / not owned search filter
- Merge-safe backup and restore
- Pedigree page: movable info box, field toggles, age display and template save/load

## Installation

Requires Docker with the Compose plugin.

```
git clone https://github.com/solarence/Solarence-s-Pigeon-Loft-Management-System.git
cd Solarence-s-Pigeon-Loft-Management-System
mkdir -p data
docker compose up -d --build
```

Open `http://<your-ip>:8020` and log in with the default password, which is `password` (all lowercase). You will be prompted to change it on first login.

## Backups

Everything (bird records, settings, uploads and the password hash) is stored in `./data`. Back up this folder to back up the whole system.

You can also use **Settings → Backup / Export Data** to download a JSON file of your birds and settings. Restoring from that file merges into your current records and skips duplicates.

## Forgot your password?

Run this from the project folder:

```
docker compose down
rm data/auth.json
docker compose up -d
```

The password resets to `password` and you will be forced to change it at next login.

## Updating

```
cd Solarence-s-Pigeon-Loft-Management-System
git pull
docker compose up -d --build
```

Your `data` folder is not affected by updates. Hard-refresh your browser (Ctrl+Shift+R) afterwards. Upgrading from 1.0.0 needs no data migration.

## Installing with Dockhand

This is how I installed it. Dockhand's stack editor only takes compose YAML, and the compose file in this repo uses `build: .`, which needs the project files on disk. So build the image on the Docker host first, then deploy a compose that references that image.

1. On the Docker host, in the project folder:

```
docker build -t pigeon-loft:latest .
mkdir -p data
```

2. In Dockhand, select the environment for that same host, go to **Stacks → Create stack**, name it `pigeon-loft`, and paste:

```
services:
  pigeon-loft:
    image: pigeon-loft:latest
    container_name: pigeon-loft
    restart: unless-stopped
    ports:
      - "8020:8080"
    environment:
      - PORT=8080
      - COOKIE_SECURE=false
    volumes:
      - /absolute/path/to/Solarence-s-Pigeon-Loft-Management-System/data:/app/data
```

Use an absolute path for the data volume, because there is no project folder for `./data` to resolve against.

3. Deploy, then open `http://<server-ip>:8020`. To update: run `git pull`, rebuild with `docker build -t pigeon-loft:latest .`, then redeploy or restart the stack in Dockhand.

## Settings

Environment variables:

| Variable        | Default | Description                                                               |
| --------------- | ------- | ------------------------------------------------------------------------- |
| `PORT`          | `8080`  | Port the app listens on inside the container                              |
| `COOKIE_SECURE` | `false` | Set to `true` only when served over HTTPS, otherwise login will not stick |

If you put the app behind HTTPS (for example a reverse proxy or a Cloudflare Tunnel), set `COOKIE_SECURE=true`.

In-app settings (Global Loft Rules & Settings) cover the loft name, dark mode, corner icon, theme colours, fonts, club codes and their position in the ring number, award cups, defaults for new birds, and the pedigree generation count. They are saved to `data/settings.json`.

## Troubleshooting

- **Page won't load:** check `docker logs pigeon-loft` and make sure the port mapping is `8020:8080`.
- **Dockhand says the image is not found:** the image was built on a different Docker host than the one Dockhand deploys to.
- **Login keeps returning to the login page:** `COOKIE_SECURE` is `true` but you are using plain HTTP.
- **New features don't show after updating:** hard-refresh the browser (Ctrl+Shift+R) to clear the cached page.

## License

*This is mainly a vibe-coded program for personal use, but it has been shared under the MIT licence. See [LICENSE](LICENSE).*
