// GyroNav.js - Desktop Implementation

const UI = {
    overlay: document.getElementById('connection-overlay'),
    codeDisplay: document.getElementById('pairing-code'),
    qrContainer: document.getElementById('qrcode'),
    statusBar: document.getElementById('status-bar'),
    cursor: document.getElementById('cursor'),
    manualCode: document.getElementById('manual-code'),
    navChip: document.getElementById('nav-chip'),
    notif: document.getElementById('notif'),
    drawCanvas: document.getElementById('draw-canvas'),
    scrollBox: document.getElementById('demo-scroll'),
    sensitivitySlider: document.getElementById('sensitivity-slider')
};

let ws;
let peerConnection;
let dataChannel;
let sessionCode = null;
let html5QrCode = null;
let reconnectTimer = null;

// Cursor & Interaction State
let cursorX = window.innerWidth / 2;
let cursorY = window.innerHeight / 2;
let overrideState = false;
let overrideTimeout = null;
let activeElement = null;
let isClicking = false;

let emaX = 0, emaY = 0;
const EMA_ALPHA = 0.5; // Smoothing factor
const DEADZONE = 0.05; // Ignore micro-jitters
const ACCEL_K = 0.8;   // Velocity multiplier curve

// Drawing context
const ctx = UI.drawCanvas.getContext('2d');
let lastDrawX = 0, lastDrawY = 0;

function resizeCanvas() {
    UI.drawCanvas.width = UI.drawCanvas.clientWidth;
    UI.drawCanvas.height = UI.drawCanvas.clientHeight;
}
window.addEventListener('resize', resizeCanvas);
setTimeout(resizeCanvas, 100);

function clearCanvas() {
    ctx.clearRect(0, 0, UI.drawCanvas.width, UI.drawCanvas.height);
    document.getElementById('canvas-hint').style.display = 'flex';
}

function notify(msg) {
    UI.notif.innerText = msg;
    UI.notif.classList.add('show');
    setTimeout(() => UI.notif.classList.remove('show'), 2000);
}

// TABS
function switchTab(tab) {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    document.querySelector(`.tabs .tab:nth-child(${tab === 'show' ? 1 : 2})`).classList.add('active');
    document.getElementById(`tab-${tab}`).classList.add('active');
    
    if (tab === 'scan') startScanner();
    else stopScanner();
}

// 1. SIGNALING
function init() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    
    // Explicitly handle standard port vs Heroku/Render edge proxy routing
    let wsHost = window.location.host;
    ws = new WebSocket(`${protocol}//${wsHost}`);

    ws.onopen = () => {
        UI.statusBar.innerText = 'Connected to signaling. Registering...';
        ws.send(JSON.stringify({ type: 'register', role: 'desktop' }));
        if(reconnectTimer) clearTimeout(reconnectTimer);
    };

    ws.onerror = (err) => {
        console.error("WebSocket Error:", err);
        UI.statusBar.innerText = 'WebSocket Error. Retrying...';
    };

    ws.onclose = () => {
        if(!dataChannel || dataChannel.readyState !== 'open') {
            reconnectTimer = setTimeout(init, 3000);
        }
    };

    ws.onmessage = async (event) => {
        const data = JSON.parse(event.data);
        if (data.type === 'registered') {
            sessionCode = data.code;
            UI.codeDisplay.innerText = sessionCode;
            
            const remoteUrl = `${window.location.origin}/remote.html?code=${sessionCode}`;
            UI.qrContainer.innerHTML = "";
            new QRCode(UI.qrContainer, {
                text: remoteUrl,
                width: 150,
                height: 150,
                colorDark : "#000000",
                colorLight : "#ffffff",
                correctLevel : QRCode.CorrectLevel.H
            });
            UI.statusBar.innerText = 'Waiting for mobile connection...';
            
        } else if (data.type === 'joined' || data.type === 'peer_connected') {
            UI.statusBar.innerText = 'Mobile connected! Negotiating P2P...';
            document.getElementById('loader').style.display = 'block';
            stopScanner();
            setupWebRTC(data.type === 'joined'); 
        } else if (data.type === 'signal') {
            handleWebRTCSignal(data.signal);
        } else if (data.type === 'error') {
            UI.statusBar.innerText = data.message;
        }
    };
}

function joinSession() {
    const code = UI.manualCode.value.trim();
    if (code.length === 6 && ws && ws.readyState === WebSocket.OPEN) {
        sessionCode = code;
        ws.send(JSON.stringify({ type: 'join', code, role: 'desktop' }));
    }
}

// QR Scanner
function startScanner() {
    if (!html5QrCode) html5QrCode = new Html5Qrcode("reader");
    html5QrCode.start({ facingMode: "user" }, { fps: 30, qrbox: { width: 250, height: 250 } },
        (decodedText) => {
            let code = decodedText.substr(-6);
            if(code.match(/^\d+$/)) {
                UI.manualCode.value = code;
                joinSession();
            }
        },
        (error) => {} // ignore
    ).catch(console.error);
}

function stopScanner() {
    if (html5QrCode && html5QrCode.isScanning) html5QrCode.stop().catch(console.error);
}

// 2. WEBRTC P2P
const rtcConfig = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

function setupWebRTC(isInitiator) {
    peerConnection = new RTCPeerConnection(rtcConfig);

    peerConnection.onicecandidate = (e) => {
        if (e.candidate) {
            ws.send(JSON.stringify({ type: 'signal', code: sessionCode, from: 'desktop', signal: { candidate: e.candidate } }));
        }
    };

    if (isInitiator) {
        dataChannel = peerConnection.createDataChannel('gyronav');
        setupDataChannel();
        peerConnection.createOffer().then(offer => peerConnection.setLocalDescription(offer))
            .then(() => ws.send(JSON.stringify({ type: 'signal', code: sessionCode, from: 'desktop', signal: { desc: peerConnection.localDescription } })));
    } else {
        peerConnection.ondatachannel = (e) => {
            dataChannel = e.channel;
            setupDataChannel();
        };
    }
}

async function handleWebRTCSignal(signal) {
    if (signal.desc) {
        await peerConnection.setRemoteDescription(new RTCSessionDescription(signal.desc));
        if (signal.desc.type === 'offer') {
            const answer = await peerConnection.createAnswer();
            await peerConnection.setLocalDescription(answer);
            ws.send(JSON.stringify({ type: 'signal', code: sessionCode, from: 'desktop', signal: { desc: answer } }));
        }
    } else if (signal.candidate) {
        await peerConnection.addIceCandidate(new RTCIceCandidate(signal.candidate));
    }
}

function setupDataChannel() {
    dataChannel.onopen = () => {
        document.getElementById('loader').style.display = 'none';
        UI.overlay.style.opacity = '0';
        setTimeout(() => UI.overlay.style.display = 'none', 300);
        UI.cursor.style.display = 'block';
        UI.navChip.style.opacity = '1';
        if(ws.readyState === ws.OPEN) ws.close();
        resizeCanvas();
    };

    dataChannel.onmessage = (e) => {
        if (overrideState) return;
        handleRemotePayload(JSON.parse(e.data));
    };
}

// 3. PAYLOAD & UI INTERACTION
function handleRemotePayload(payload) {
    if (payload.t === 'm') {
        const [da, db, dg] = payload.p;
        const sens = parseFloat(UI.sensitivitySlider.value) / 10;
        
        // 1. Low pass filter (Exponential Moving Average)
        emaX = (EMA_ALPHA * da) + ((1 - EMA_ALPHA) * emaX);
        emaY = (EMA_ALPHA * db) + ((1 - EMA_ALPHA) * emaY);

        // 2. Deadzone
        let filteredX = Math.abs(emaX) < DEADZONE ? 0 : emaX;
        let filteredY = Math.abs(emaY) < DEADZONE ? 0 : emaY;

        // 3. Pointer Acceleration Curve (Logitech Spotlight style)
        // Fast movements travel exponentially further, slow movements are highly precise 1:1
        let velX = filteredX * (1 + ACCEL_K * Math.pow(filteredX, 2));
        let velY = filteredY * (1 + ACCEL_K * Math.pow(filteredY, 2));

        let moveX = -velX * sens;
        let moveY = -velY * sens;

        cursorX += moveX;
        cursorY += moveY;
        
        // Bounds check
        cursorX = Math.max(0, Math.min(window.innerWidth, cursorX));
        cursorY = Math.max(0, Math.min(window.innerHeight, cursorY));
        
        UI.cursor.style.left = `${cursorX}px`;
        UI.cursor.style.top = `${cursorY}px`;
        
        processHoverAndDrag();

    } 
    else if (payload.t === 'c') {
        isClicking = (payload.s === 'd');
        if (isClicking) {
            UI.cursor.classList.add('clicking');
            const el = document.elementFromPoint(cursorX, cursorY);
            if (el) {
                if (el.classList.contains('interactive-btn')) el.click();
                if (el.id === 'draw-canvas') {
                    document.getElementById('canvas-hint').style.display = 'none';
                    const rect = UI.drawCanvas.getBoundingClientRect();
                    lastDrawX = cursorX - rect.left;
                    lastDrawY = cursorY - rect.top;
                }
            }
        } else {
            UI.cursor.classList.remove('clicking');
        }
    }
    else if (payload.t === 's') {
        // Contextual scrolling: Find what is under the virtual cursor
        let el = document.elementFromPoint(cursorX, cursorY);
        let scrolled = false;
        
        while (el && el !== document.documentElement && el !== document.body) {
            const style = window.getComputedStyle(el);
            const overflowY = style.overflowY;
            
            // Check if element is naturally scrollable
            if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight) {
                el.scrollTop += payload.v * 6;
                scrolled = true;
                break;
            }
            el = el.parentElement;
        }
        
        // Fallback to window/document scroll if nothing specific is hovered
        if (!scrolled) {
            window.scrollBy(0, payload.v * 6);
        }
    }
    else if (payload.t === 'r') {
        // Recenter Payload
        cursorX = window.innerWidth / 2;
        cursorY = window.innerHeight / 2;
        emaX = 0; emaY = 0; // Clear the velocity filters
        
        UI.cursor.style.left = `${cursorX}px`;
        UI.cursor.style.top = `${cursorY}px`;
        notify('Cursor Recentered ⌖');
    }
}

function processHoverAndDrag() {
    const el = document.elementFromPoint(cursorX, cursorY);
    
    if (activeElement && activeElement !== el) {
        activeElement.classList.remove('hovered');
        if(!isClicking) activeElement.classList.remove('active');
    }

    if (el) {
        if (el.classList.contains('interactive-btn') || el.classList.contains('interactive-slider')) {
            el.classList.add('hovered');
            activeElement = el;
            
            if (isClicking && el.type === 'range') {
                el.classList.add('active');
                const rect = el.getBoundingClientRect();
                let percentage = (cursorX - rect.left) / rect.width;
                percentage = Math.max(0, Math.min(1, percentage));
                el.value = Math.round(percentage * el.max);
                
                if(el.id === 'volume-slider') document.getElementById('vol-val').innerText = el.value + '%';
                if(el.id === 'light-slider') document.getElementById('light-val').innerText = el.value + '%';
            }
        }

        if (isClicking && el.id === 'draw-canvas') {
            const rect = UI.drawCanvas.getBoundingClientRect();
            const currentX = cursorX - rect.left;
            const currentY = cursorY - rect.top;
            
            ctx.beginPath();
            ctx.moveTo(lastDrawX, lastDrawY);
            ctx.lineTo(currentX, currentY);
            ctx.strokeStyle = '#34C759'; // Draw in green
            ctx.lineWidth = 4;
            ctx.lineCap = 'round';
            ctx.stroke();
            ctx.closePath();
            
            lastDrawX = currentX;
            lastDrawY = currentY;
        }
    }
}

// 4. ARBITRATION (Hardware Override)
function triggerOverride(e) {
    if (e.type === 'mousemove' && Math.abs(e.movementX) < 1 && Math.abs(e.movementY) < 1) return;
    
    overrideState = true;
    UI.cursor.style.display = 'none';
    
    if (overrideTimeout) clearTimeout(overrideTimeout);
    overrideTimeout = setTimeout(() => {
        overrideState = false;
        cursorX = e.clientX || cursorX;
        cursorY = e.clientY || cursorY;
        if(dataChannel && dataChannel.readyState === 'open') {
            UI.cursor.style.display = 'block';
        }
    }, 1500);
}

document.addEventListener('mousemove', triggerOverride);
document.addEventListener('mousedown', triggerOverride);

init();

document.querySelectorAll('.interactive-slider').forEach(s => {
    s.addEventListener('input', (e) => {
        if(s.id === 'volume-slider') document.getElementById('vol-val').innerText = s.value + '%';
        if(s.id === 'light-slider') document.getElementById('light-val').innerText = s.value + '%';
    });
});
