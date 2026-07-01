# GyroNav.js

GyroNav.js is a lightweight, framework-agnostic, and unopinionated Serverless WebRTC library that allows developers to turn smartphones into highly precise spatial controllers for desktop web applications.

It handles the complex math behind Exponential Moving Average (EMA) low-pass filtering, Logitech-style Pointer Acceleration, and Peer-to-Peer DataChannel negotiation, leaving you entirely in control of how your UI looks and feels.

Try demo at: https://gyronav-signaling.onrender.com/

---

## ⚡ Core Features

- **Bring Your Own UI (BYOUI):** GyroNav is completely headless. Build your own HTML/CSS pairing modals, custom virtual cursors, and mobile controller layouts.
- **True Pointer Acceleration:** Emulates professional hardware remotes. Slow wrist movements yield 1:1 pixel-perfect precision; fast flicks accelerate exponentially across the screen.
- **Serverless WebRTC:** It requires a Node.js edge server *only* for the initial 6-digit handshake. Once the WebRTC `RTCDataChannel` opens, signaling is permanently detached and the connection becomes 100% Peer-to-Peer.
- **Peripheral Arbitration:** Automatic hardware override. Move your real physical mouse, and GyroNav instantly yields control.

---

## 📦 Installation

```bash
npm install gyronav
```

*Note: For the signaling server component, you can deploy the included `server.js` file to any Node.js environment (e.g., Render, Railway, Heroku, or a VPS).*

---

## 💻 Developer Guide: Desktop Receiver Implementation

You run `GyroNavDesktop` on the large screen (the PC browser, the WebGL Canvas, or the Presentation screen).

```javascript
import { GyroNavDesktop } from 'gyronav';

// 1. Initialize the Core Library
const desktopController = new GyroNavDesktop({
    signalingServer: 'wss://your-deployed-server.com',
    sensitivity: 25,     // Base movement multiplier
    deadzone: 0.05,      // Ignore micro-jitters
    smoothing: 0.5       // EMA Filter alpha (0 to 1)
});

// 2. Generate a Room Code to display on your UI
desktopController.generateRoomCode().then(code => {
    // Inject the code into your custom HTML
    document.getElementById('my-pairing-code').innerText = code;
    
    // Generate a QR code using a library of your choice
    generateMyCustomQRCode(`https://mysite.com/remote?code=${code}`);
});

// 3. React to Connection Events
desktopController.on('connected', () => {
    console.log("P2P Established!");
    document.getElementById('my-pairing-modal').style.display = 'none';
});

// 4. React to Spatial Navigation
desktopController.on('move', (deltaX, deltaY) => {
    // Update your custom virtual cursor, or rotate your Three.js camera!
    myCustomCursor.x += deltaX;
    myCustomCursor.y += deltaY;
});

// 5. React to Triggers
desktopController.on('click', (button, state) => {
    if (button === 'left' && state === 'down') {
        document.elementFromPoint(myCustomCursor.x, myCustomCursor.y).click();
    }
});
```

---

## 📱 Developer Guide: Mobile Controller Implementation

You run `GyroNavRemote` on the user's smartphone interface.

```javascript
import { GyroNavRemote } from 'gyronav';

const remoteController = new GyroNavRemote({
    signalingServer: 'wss://your-deployed-server.com'
});

// 1. Join the Room Code (Scanned via QR or typed manually)
remoteController.joinSession('123456').then(() => {
    console.log("Connected to Desktop!");
}).catch(err => {
    console.error("Connection Failed:", err);
});

// 2. The library automatically streams Gyro data, but you can hook your own UI buttons
document.getElementById('my-custom-trigger').addEventListener('touchstart', () => {
    remoteController.sendClick('left', 'down');
});

document.getElementById('my-custom-trigger').addEventListener('touchend', () => {
    remoteController.sendClick('left', 'up');
});

// 3. Hook up a custom Scroll Strip
document.getElementById('my-scroll-area').addEventListener('touchmove', (e) => {
    const deltaY = calculateDelta(e);
    remoteController.sendScroll(deltaY);
});
```

---

## 🔒 Security & Privacy

Because GyroNav utilizes `RTCDataChannel`, all spatial tracking data is encrypted via **DTLS** (Datagram Transport Layer Security) and **SRTP** (Secure Real-time Transport Protocol). Sensor data never routes through the cloud once the connection is established. 

*Note: Access to the `DeviceOrientationEvent` (Gyroscope) on modern mobile browsers requires a Secure Context (`https://`). Ensure your remote controller UI is served securely.*
