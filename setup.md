# GyroNav.js Local Setup Guide

Welcome to the GyroNav.js developer sandbox! This guide will help you run the sandbox exactly as intended on your local machine.

## Prerequisites
Ensure you have `node` and `npm` installed on your machine.

## 1. Installation
Open a terminal, navigate into the project directory, and install the required signaling server dependencies:
```bash
cd gyronav
npm install
```

## 2. Start the Signaling Server
To broker the initial 6-digit P2P handshake, start the lightweight Node.js server:
```bash
node server.js
```
*Note: If you get an `EADDRINUSE` error stating the port is already in use, run `killall node` to clear out background processes and try again.*

## 3. Securely Tunnel for Mobile Permissions
**CRITICAL STEP:** Apple iOS Safari and Google Chrome Android will outright block access to the Camera (for QR scanning) and the Gyroscope (`DeviceOrientationEvent`) unless the website is hosted on a secure `https://` connection.

Because you are running on localhost, you must expose it securely. Leave your server running, open a **new terminal tab**, and use LocalTunnel:
```bash
npx localtunnel --port 3000
```
This will generate a secure public link (e.g., `https://rapid-foxes-jump.loca.lt`).

## 4. Run the Sandbox
1. **On your Computer:** Open the LocalTunnel URL in your desktop browser. You will see the beautiful WebGL landing page. Click **Open Sandbox**.
2. **On your Smartphone:** Open the EXACT same LocalTunnel URL in your mobile browser and tap **Mobile Controller**.
    * *(Note: LocalTunnel might show a "Friendly Reminder" anti-abuse screen. Just click "Click to Continue" or enter your IP as prompted).*
3. **Connect:** Point your phone camera at your computer screen and scan the QR code.
4. **Enjoy:** Once connected, the QR modal will vanish, your phone will triple-vibrate, and you can now use your smartphone as a high-precision laser pointer!

---

## 🛠️ How to Customize this for your own projects

The UI inside `/public/desktop.html` and `/public/remote.html` is purely a sandbox demonstration.

If you look inside `/public/gyronav-desktop.js` and `/public/gyronav-remote.js`, you'll see exactly how to initialize the WebSockets and WebRTC connections. You can rip this logic out and drop it directly into your React, Vue, or Vanilla JS projects. 

See `README.md` for full Developer API documentation and implementation guides!
