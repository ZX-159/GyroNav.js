const express = require('express');
const http = require('http');
const { Server } = require('ws');
const path = require('path');

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

const server = http.createServer(app);
const wss = new Server({ server });

const sessions = new Map();

function generateCode() {
    return Math.floor(100000 + Math.random() * 900000).toString();
}

wss.on('connection', (ws) => {
    ws.on('message', (message) => {
        try {
            const data = JSON.parse(message);
            
            if (data.type === 'register') {
                const code = generateCode();
                const timer = setTimeout(() => {
                    if (sessions.has(code)) {
                        sessions.delete(code);
                        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type: 'session_expired' }));
                    }
                }, 5 * 60 * 1000); // 5 mins
                
                const session = { desktopWs: null, mobileWs: null, timer };
                if (data.role === 'desktop') session.desktopWs = ws;
                if (data.role === 'mobile') session.mobileWs = ws;
                
                sessions.set(code, session);
                ws.send(JSON.stringify({ type: 'registered', code }));
            }
            
            else if (data.type === 'join') {
                const session = sessions.get(data.code);
                if (session) {
                    if (data.role === 'desktop') session.desktopWs = ws;
                    if (data.role === 'mobile') session.mobileWs = ws;
                    
                    ws.send(JSON.stringify({ type: 'joined' }));
                    
                    const peerWs = data.role === 'desktop' ? session.mobileWs : session.desktopWs;
                    if (peerWs && peerWs.readyState === ws.OPEN) {
                        peerWs.send(JSON.stringify({ type: 'peer_connected' }));
                    }
                } else {
                    ws.send(JSON.stringify({ type: 'error', message: 'Invalid or expired code.' }));
                }
            }
            
            else if (data.type === 'signal') {
                const session = sessions.get(data.code);
                if (session) {
                    const target = data.from === 'desktop' ? session.mobileWs : session.desktopWs;
                    if (target && target.readyState === ws.OPEN) {
                        target.send(JSON.stringify({ type: 'signal', signal: data.signal }));
                    }
                }
            }
        } catch (e) {
            console.error('Message handling error:', e);
        }
    });

    ws.on('close', () => {
        for (const [code, session] of sessions.entries()) {
            if (session.desktopWs === ws || session.mobileWs === ws) {
                clearTimeout(session.timer);
                sessions.delete(code);
            }
        }
    });
});

const PORT = process.env.PORT || 3000;

server.on('error', (e) => {
    if (e.code === 'EADDRINUSE') {
        console.error(`\n[FATAL] Port ${PORT} is already in use!`);
        console.error(`[FIX] Please run 'killall node' in your terminal and try again.\n`);
        process.exit(1);
    }
});

server.listen(PORT, () => console.log(`GyroNav Signaling server running on port ${PORT}`));
