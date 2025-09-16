# 💰 Crypto Wallet Dashboard

A secure and user-friendly **Cryptocurrency Wallet Interface** built with **React (via CDN)** and **Tailwind CSS**.  
This is a **demo project** (no backend, no real blockchain interaction) designed for practicing **UI/UX** and **React state management**.

---

## 🚀 Features

- 📊 **Multi-currency Support** — Bitcoin (BTC), Ethereum (ETH), Tether (USDT)
- 💹 **Balance Tracking** — Displays balances with approximate USD value
- 🔄 **Transaction History** — Track sent/received transactions with status
- 📤 **Send & Receive** — Simulated send/receive with address generation
- 🔐 **Security Features**
  - Wallet lock/unlock
  - 2FA (Two-Factor Authentication) simulation
  - Backup passphrase modal
- ⚡ **Alerts & Warnings**
  - Weak network warning
  - Manual security check
- 💾 **Persistence** — Uses browser `localStorage` to save balances and transactions
- 🎨 **Modern UI** — Built with TailwindCSS for a clean, responsive design

---

## 🛠️ Tech Stack

- [React 18 (CDN)](https://react.dev/)
- [TailwindCSS (CDN)](https://tailwindcss.com/)
- [Babel Standalone](https://babeljs.io/) for JSX compilation in-browser
- LocalStorage for data persistence

---

## 📂 Project Structure
📁 crypto-wallet-dashboard
┣ 📄 index.html # Entry point, loads React + Tailwind
┣ 📄 wallet.js # Main React component (CryptoWallet)
┗ 📄 README.md # Project documentation


---

## ▶️ Getting Started

1. **Clone this repository:**
   ```bash
   git clone https://github.com/your-username/crypto-wallet-dashboard.git
   cd crypto-wallet-dashboard


Open the project in VS Code (or any editor).

Run the app:
Simply open index.html in your browser (no Node.js setup required 🚀)
