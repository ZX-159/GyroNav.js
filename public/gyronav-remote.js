// GyroNav.js - Remote Implementation

const UI = {
    setupScreen: document.getElementById('setup-screen'),
    controllerScreen: document.getElementById('controller-screen'),
    codeDisplay: document.getElementById('pairing-code'),
    qrContainer: document.getElementById('qrcode'),
    manualCode: document.getElementById('manual-code'),
    status: document.getElementById('status'),
    sensorToggle: document.getElementById('sensor-toggle'),
    recenterBtn: document.getElementById('recenter-btn'),
    dpadCenter: document.getElementById('d-pad-center'),
    scrollZone: document.getElementById('scroll-zone')
};

let ws;
let peerConnection;
let dataChannel;
let sessionCode = null;
let html5QrCode = null;
let reconnectTimer = null;

let isSensorsActive = true;
let lastAlpha = null, lastBeta = null, lastGamma = null;

// Tactile feedback helper
function vibrate(ms) {
    if (navigator.vibrate) navigator.vibrate(ms);
}

// TABS
function switchTab(tab) {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    document.querySelector(`.tabs .tab:nth-child(${tab === 'scan' ? 1 : 2})`).classList.add('active');
    document.getElementById(`tab-${tab}`).classList.add('active');
    
    if (tab === 'scan') {
        document.getElementById('reader').style.display = 'block';
        startScanner();
    } else {
        stopScanner();
    }
}

// 1. SIGNALING
function init() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    
    // Explicitly handle standard port vs Heroku/Render edge proxy routing
    let wsHost = window.location.host;
    ws = new WebSocket(`${protocol}//${wsHost}`);

    ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'register', role: 'mobile' }));
        if(reconnectTimer) clearTimeout(reconnectTimer);
    };

    ws.onerror = (err) => {
        console.error("WebSocket Error:", err);
        UI.status.innerText = 'WebSocket Error. Retrying...';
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
            
            UI.qrContainer.innerHTML = "";
            new QRCode(UI.qrContainer, {
                text: sessionCode,
                width: 200,
                height: 200,
                colorDark : "#000000",
                colorLight : "#ffffff",
                correctLevel : QRCode.CorrectLevel.H
            });

        } else if (data.type === 'joined' || data.type === 'peer_connected') {
            UI.status.innerText = 'Desktop connected! Negotiating P2P...';
            document.getElementById('loader').style.display = 'block';
            stopScanner();
            setupWebRTC(data.type === 'joined'); 
        } else if (data.type === 'signal') {
            handleWebRTCSignal(data.signal);
        } else if (data.type === 'error') {
            UI.status.innerText = data.message;
        }
    };
}

async function joinSession() {
    const code = UI.manualCode.value.trim();
    if (code.length === 6 && ws && ws.readyState === WebSocket.OPEN) {
        if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
            try {
                const permission = await DeviceOrientationEvent.requestPermission();
                if (permission !== 'granted') {
                    alert('Sensor permission denied. GyroNav requires sensors to function.');
                    return;
                }
            } catch(e) { 
                console.error("Needs explicit user tap:", e);
                // DO NOT THROW HERE. Allow the socket to connect so it doesn't break desktop negotiation, 
                // just show the button prompt.
                UI.status.innerHTML = '<span style="color:#ff3366">Tap "Connect" to allow sensors.</span>';
                const btn = document.querySelector('button.primary-btn');
                btn.style.boxShadow = '0 0 20px #34C759';
                btn.style.transform = 'scale(1.05)';
                return; // halt the connection attempt until they tap the button
            }
        }
        sessionCode = code;
        ws.send(JSON.stringify({ type: 'join', code, role: 'mobile' }));
    }
}

// QR SCANNER
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.has('code')) {
    UI.manualCode.value = urlParams.get('code');
}

function startScanner() {
    if (!html5QrCode) html5QrCode = new Html5Qrcode("reader");
    html5QrCode.start({ facingMode: "environment" }, { fps: 30, qrbox: { width: 200, height: 200 } },
        (decodedText) => {
            let code = decodedText.substr(-6);
            if(code.match(/^\d+$/)) {
                UI.manualCode.value = code;
                stopScanner();
                document.getElementById('reader').style.display = 'none';
                
                // Automatically attempt to join and request permission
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
        if (e.candidate) ws.send(JSON.stringify({ type: 'signal', code: sessionCode, from: 'mobile', signal: { candidate: e.candidate } }));
    };

    if (isInitiator) {
        dataChannel = peerConnection.createDataChannel('gyronav');
        setupDataChannel();
        peerConnection.createOffer().then(offer => peerConnection.setLocalDescription(offer))
            .then(() => ws.send(JSON.stringify({ type: 'signal', code: sessionCode, from: 'mobile', signal: { desc: peerConnection.localDescription } })));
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
            ws.send(JSON.stringify({ type: 'signal', code: sessionCode, from: 'mobile', signal: { desc: answer } }));
        }
    } else if (signal.candidate) {
        await peerConnection.addIceCandidate(new RTCIceCandidate(signal.candidate));
    }
}

function setupDataChannel() {
    dataChannel.onopen = () => {
        document.getElementById('loader').style.display = 'none';
        UI.setupScreen.style.display = 'none';
        UI.controllerScreen.style.display = 'flex';
        UI.sensorToggle.style.display = 'block';
        UI.recenterBtn.style.display = 'block';
        if(ws.readyState === ws.OPEN) ws.close();
        initSensors();
        vibrate([50, 50, 50]); // Triple buzz on connect
    };
}

// 3. PROTOCOL & SENSORS
function send(payload) {
    if (dataChannel && dataChannel.readyState === 'open') {
        dataChannel.send(JSON.stringify(payload));
    }
}

function initSensors() {
    window.addEventListener('deviceorientation', (e) => {
        if (!isSensorsActive || e.alpha === null || e.beta === null) return;
        
        if (lastAlpha !== null && lastBeta !== null && lastGamma !== null) {
            let da = e.alpha - lastAlpha;
            let db = e.beta - lastBeta;
            let dg = e.gamma - lastGamma;
            
            if (da > 180) da -= 360;
            if (da < -180) da += 360;
            if (dg > 90) dg -= 180;
            if (dg < -90) dg += 180;

            // Lowered threshold from 0.2 to 0.05 to capture micro-movements for the desktop smoothing filter
            if (Math.abs(da) > 0.05 || Math.abs(db) > 0.05 || Math.abs(dg) > 0.05) {
                send({ t: 'm', p: [parseFloat(da.toFixed(2)), parseFloat(db.toFixed(2)), parseFloat(dg.toFixed(2))] });
            }
        }
        lastAlpha = e.alpha;
        lastBeta = e.beta;
        lastGamma = e.gamma;
    });
}

UI.sensorToggle.addEventListener('touchstart', (e) => {
    e.preventDefault();
    isSensorsActive = !isSensorsActive;
    UI.sensorToggle.innerText = isSensorsActive ? 'Sensors ON' : 'Sensors OFF';
    UI.sensorToggle.classList.toggle('active', isSensorsActive);
    lastAlpha = null; lastBeta = null; lastGamma = null;
    vibrate(30);
});
UI.sensorToggle.classList.add('active'); // Default state

const triggerRecenter = (e) => {
    e.preventDefault();
    send({ t: 'r' });
    vibrate(30);
    // Reset filters and sensors to prevent jumping after recenter
    lastAlpha = null; lastBeta = null; lastGamma = null; 
    
    // Add visual click feedback to the inner D-Pad if tapped
    if(e.target === UI.dpadCenter) {
        UI.dpadCenter.style.transform = 'scale(0.8)';
        UI.dpadCenter.style.color = '#fff';
        setTimeout(() => {
            UI.dpadCenter.style.transform = 'scale(1)';
            UI.dpadCenter.style.color = 'var(--text-secondary)';
        }, 150);
    }
};

UI.recenterBtn.addEventListener('touchstart', triggerRecenter);
UI.dpadCenter.addEventListener('touchstart', triggerRecenter);

// UI Buttons & D-Pad Interactions
document.querySelectorAll('.action-btn').forEach(btn => {
    const bType = btn.dataset.btn;
    btn.addEventListener('touchstart', (e) => { e.preventDefault(); btn.classList.add('active'); send({ t: 'c', b: bType, s: 'd' }); vibrate(20); });
    btn.addEventListener('touchend', (e) => { e.preventDefault(); btn.classList.remove('active'); send({ t: 'c', b: bType, s: 'u' }); });
});

document.querySelectorAll('.d-btn').forEach(btn => {
    const kType = btn.dataset.key;
    btn.addEventListener('touchstart', (e) => { e.preventDefault(); btn.classList.add('active'); send({ t: 'k', k: kType, s: 'd' }); vibrate(15); });
    btn.addEventListener('touchend', (e) => { e.preventDefault(); btn.classList.remove('active'); send({ t: 'k', k: kType, s: 'u' }); });
});

// Trackpad/Scroll Strip
let scrollStartY = 0;
let scrollThumb = document.getElementById('scroll-thumb');

UI.scrollZone.addEventListener('touchstart', (e) => {
    e.preventDefault();
    scrollStartY = e.touches[0].clientY;
    UI.scrollZone.classList.add('active');
    vibrate(10);
});
UI.scrollZone.addEventListener('touchmove', (e) => {
    e.preventDefault();
    const currentY = e.touches[0].clientY;
    const deltaY = currentY - scrollStartY;
    
    // Visually move the thumb based on finger position relative to the zone
    const rect = UI.scrollZone.getBoundingClientRect();
    let yPos = currentY - rect.top;
    let percent = (yPos / rect.height) * 100;
    percent = Math.max(10, Math.min(90, percent)); // keep it inside bounds
    scrollThumb.style.top = `calc(${percent}% - 10%)`;
    
    if (Math.abs(deltaY) > 1) { // Increased sensitivity
        send({ t: 's', v: deltaY });
        scrollStartY = currentY;
    }
});
UI.scrollZone.addEventListener('touchend', (e) => {
    e.preventDefault();
    UI.scrollZone.classList.remove('active');
    scrollThumb.style.top = '40%'; // Reset to center visually
});

switchTab('scan');
if(!urlParams.has('code')) init();
else joinSession();
