# Solarence's Pigeon Loft Management System
 
Help maintain racing pigeon loft records and generate family trees.
 
## Features
 
- Maintain bird genealogy, breeding, medical and competition results
- Photo and document uploads for easy record-keeping
- Password-protected, so it is safe to make web-facing
- Genealogy reports with lots of filters and graphical options

  ## Screenshots
<img width="819" height="1152" alt="Screenshot of the Pigeon Loft Management System" src="https://github.com/user-attachments/assets/def7b558-de2b-4396-9ce5-f6dd3e288a80" />
<img width="716" height="746" alt="image" src="https://github.com/user-attachments/assets/844c5305-9c4b-453d-a55c-de1dc9ba1090" />

## Installation
 
Requires Docker with the Compose plugin.
 
```bash
git clone https://github.com/solarence/Solarence-s-Pigeon-Loft-Management-System.git
cd Solarence-s-Pigeon-Loft-Management-System
mkdir -p data
docker compose up -d --build
```
 
Open `http://<your-ip>:8020` and log in with the default password, which is `password` (all lowercase). You will be prompted to change it on first login.
 
## Backups
 
Everything (bird records, settings, uploads and the password hash) is stored in `./data`. Back up this folder to back up the whole system.
 
## Forgot your password?
 
Run this from the project folder:
 
```bash
docker compose down
rm data/auth.json
docker compose up -d
```
 
The password resets to `password` and you will be forced to change it at next login.
 
## Updating
 
```bash
cd Solarence-s-Pigeon-Loft-Management-System
git pull
docker compose up -d --build
```
 
Your `data` folder is not affected by updates.
 
## Installing with Dockhand
 
This is how I installed it. Dockhand's stack editor only takes compose YAML, and the compose file in this repo uses `build: .`, which needs the project files on disk. So build the image on the Docker host first, then deploy a compose that references that image.
 
1. On the Docker host, in the project folder:
```bash
docker build -t pigeon-loft:latest .
mkdir -p data
```
 
2. In Dockhand, select the environment for that same host, go to **Stacks → Create stack**, name it `pigeon-loft`, and paste:
```yaml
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
 
3. Deploy, then open `http://<server-ip>:8020`.
To update: run `git pull`, rebuild with `docker build -t pigeon-loft:latest .`, then redeploy or restart the stack in Dockhand.
 
## Settings
 
| Variable        | Default | Description                                                               |
| --------------- | ------- | ------------------------------------------------------------------------- |
| `PORT`          | `8080`  | Port the app listens on inside the container                              |
| `COOKIE_SECURE` | `false` | Set to `true` only when served over HTTPS, otherwise login will not stick |
 
If you put the app behind HTTPS (for example a reverse proxy or a Cloudflare Tunnel), set `COOKIE_SECURE=true`.
 
## Troubleshooting
 
- **Page won't load:** check `docker logs pigeon-loft` and make sure the port mapping is `8020:8080`.
- **Dockhand says the image is not found:** the image was built on a different Docker host than the one Dockhand deploys to.
- **Login keeps returning to the login page:** `COOKIE_SECURE` is `true` but you are using plain HTTP.
## License
 
*This is mainly a vibe-coded program for personal use, but it has been shared under the MIT licence. See [LICENSE](LICENSE).*
 
