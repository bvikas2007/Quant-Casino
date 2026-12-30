# Quant Casino

Real-time multiplayer quantitative trading & risk-management competition platform with a player interface and an organiser control console.

---

## 1. Running on Another Computer

### Prerequisites
- **Git**
- **Node.js** (with `npm`)

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/bvikas2007/Quant-Casino.git
   cd "Quant Casino"
   ```

2. **Install frontend dependencies (root folder):**
   ```bash
   npm install
   ```

3. **Install backend dependencies (`server/` folder):**
   ```bash
   cd server
   npm install
   cd ..
   ```

> **Note:** `node_modules/` and `dist/` are intentionally excluded from Git via `.gitignore` and are created locally by `npm install` and `npm run build`.

---

### Starting the App (Development Mode)

Open **3 separate terminals** in the project root:

- **Terminal 1 — Player Server (port `3001`):**
  ```bash
  cd server
  npm run dev:player
  ```

- **Terminal 2 — Admin / Organiser Server (port `3002`):**
  ```bash
  cd server
  npm run dev:admin
  ```

- **Terminal 3 — Frontend (Vite):**
  ```bash
  npm run dev
  ```
  - **Local only:** Open `http://localhost:5173` in your browser.
  - **Allow other laptops on the same Wi-Fi/LAN to join:** Run `npx vite --host` instead of `npm run dev` in Terminal 3, and share the **Network URL** printed by Vite (e.g., `http://<your-ip>:5173`).

---

### Production Build (Optional)

- **Frontend:**
  ```bash
  npm run build
  npm run preview
  ```
- **Backend (inside `server/`):**
  ```bash
  cd server
  npm run build
  npm run start:player   # Terminal 1
  npm run start:admin    # Terminal 2
  ```

---

## 2. Conducting a Competition

### Default Credentials & URLs
- **Player URL:** `http://localhost:5173/` (or `http://<host-ip>:5173/`)
- **Organiser Console URL:** `http://localhost:5173/qc-admin-hq` *(hidden route, unlinked from the player UI)*
- **Default Room Code:** `QUANT26`
- **Default Organiser PIN:** `ADMIN2026`

*(These can be overridden with environment variables: `DEFAULT_ROOM_CODE`, `ORGANISER_PIN`, and `VITE_ADMIN_PATH`.)*

---

### Step-by-Step Competition Workflow

1. **Open the Organiser Console**
   - Go to `/qc-admin-hq` and log in using the Organiser PIN (`ADMIN2026`).
   - Verify the active room code (default `QUANT26`) and ensure the room is in the **Lobby** stage.

2. **Teams Join the Room**
   - Direct participants to the main URL (`/`).
   - Each team enters the **Room Code** (`QUANT26`), their **Team Name**, and **Player Details** to enter the Waiting Lobby.
   - Monitor joined teams in real time from the Organiser Console.

3. **Advance Through Competition Stages**
   Use the Organiser Console to control the pace of the event, open/close stages, and settle rounds:
   - **Product Market:** Teams purchase optional financial/risk products (e.g., Income Booster, Crash Insurance, Bankruptcy Rescue, Fixed Deposit).
   - **Round 1 (Optimizer):** Teams allocate/optimize within the Round 1 rules.
   - **Round 2 (Casino):** Teams place bets/plays and submit. Settle Round 2 from the Organiser Console once submissions are in.
   - **Bonus 1 (Dice Game):** Optional bonus stage for teams.
   - **Round 3 (Leverage):** Teams submit leverage decisions; settle Round 3 from the Organiser Console.
   - **Round 4 (Portfolio):** Teams submit portfolio allocations; settle Round 4 from the Organiser Console.
   - **Final Bonus (Fast Fingers):** Timed final bonus challenge.
   - **Final Leaderboard:** Displays final rankings and net cash/settlements across all teams.

4. **Database & Resetting Between Events**
   - By default, all room and team data is stored locally in SQLite at `server/data/quant-casino.db` (no external database setup required).
   - To use PostgreSQL instead, set the `DATABASE_URL` environment variable before starting the servers.
   - To start completely fresh for a new event, stop the servers and delete `server/data/quant-casino.db` (or use the reset controls in the Organiser Console).
