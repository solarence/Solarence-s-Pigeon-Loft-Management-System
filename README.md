# Pigeon Loft Manager

    docker compose up -d --build

Open http://<host>:8020 — log in with `password`, you will be forced to change it.
Data (including the hashed password) is stored in ./data — back this folder up.
Forgot the password? Stop the container, delete ./data/auth.json, start again (resets to `password`).
