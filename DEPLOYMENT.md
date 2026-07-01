# Deployment Guide (Render)

GyroNav.js is built as a complete all-in-one Node.js application. 

The `server.js` file handles the WebSocket P2P signaling, while simultaneously using Express to serve the gorgeous frontend UI directly out of the `/public` folder. This means you do **not** need a complicated split-stack architecture. You just deploy the entire repo to a single host!

We strictly recommend **Render.com** because it natively supports persistent WebSockets for free, whereas serverless platforms like Vercel will kill your connections.

---

## 🚀 1-Click Deployment to Render.com

This repository comes pre-packaged with a `render.yaml` Blueprint file, making deployment completely automatic.

1. Push your local `gyronav` project to a repository on your GitHub account.
2. Create a free account at [Render.com](https://render.com).
3. In the Render Dashboard, click **New +** and select **Blueprint**.
4. Connect your GitHub account and select your GyroNav repository.
5. Render will detect the `render.yaml` file. It automatically knows to:
   - Run `npm install`
   - Run `node server.js`
   - Expose the server securely over HTTPS.
6. Click **Apply**.

🎉 **You're Done!** 

In a couple of minutes, your app will be live at a secure URL (e.g., `https://gyronav.onrender.com`). 
* If you visit that URL, you will see the WebGL Landing Page and Sandbox. 
* The WebSockets will automatically connect to `wss://gyronav.onrender.com` in the background with zero extra configuration.

---

## ⚙️ Alternative: Railway or Heroku

If you prefer to use Railway or Heroku, deployment is just as simple. 
This repository includes a standard `Procfile` (`web: node server.js`) and `package.json`, which both platforms read natively.

1. Connect your GitHub repository to [Railway.app](https://railway.app) or [Heroku.com](https://heroku.com).
2. Deploy the repository.
3. The platform will automatically run the Node server, instantly serving both your UI and WebSockets from a single, secure URL.
