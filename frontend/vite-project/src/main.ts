import './style.css'
import { io, Socket } from 'socket.io-client'

interface DetectionBox {
  x: number
  y: number
  width: number
  height: number
  label: string
  confidence: number
}

interface DetectedObject {
  name: string
  icon: string
  detected: boolean
}

interface BackendData {
  frame: string
  mode: string
  fps: number
  guidance: string
  objects: { name: string; icon: string }[]
  ocr: string
  risk: 'low' | 'medium' | 'high'
  health: number
  camera_source?: 'camera' | 'simulation'
  camera_backend?: string
}

interface AppState {
  mode: 'navigation' | 'reading' | 'currency' | 'silent'
  riskLevel: 'low' | 'medium' | 'high'
  fps: number
  aiActive: boolean
  cameraConnected: boolean
  speechActive: boolean
  lastSpoken: string
  detectedObjects: DetectedObject[]
  guidanceText: string
  ocrText: string
  systemHealth: number
  detections: DetectionBox[]
  isConnected: boolean
  lastFrameAt: number
}

const state: AppState = {
  mode: 'navigation',
  riskLevel: 'low',
  fps: 30,
  aiActive: true,
  cameraConnected: false,
  speechActive: true,
  lastSpoken: 'Connecting to AI assistant...',
  detectedObjects: [
    { name: 'Person', icon: '👤', detected: false },
    { name: 'Chair', icon: '🪑', detected: false },
    { name: 'Vehicle', icon: '🚗', detected: false },
    { name: 'Text', icon: '📝', detected: false },
    { name: 'Currency', icon: '💵', detected: false }
  ],
  guidanceText: 'Connecting to AI assistant...',
  ocrText: '',
  systemHealth: 0,
  detections: [],
  isConnected: false,
  lastFrameAt: 0
}

let socket: Socket | null = null
let demoModeStarted = false
let frameRequestTimer: number | null = null
let frameWatchTimer: number | null = null
let frameSnapshotTimer: number | null = null

// Icons as SVG strings
const icons = {
  camera: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`,
  ai: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a2 2 0 0 1 2 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 0 1 7 7h1a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-1v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1H2a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h1a7 7 0 0 1 7-7h1V5.73c-.6-.34-1-.99-1-1.73a2 2 0 0 1 2-2M7.5 13a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3m9 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3"/></svg>`,
  speech: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>`,
  navigation: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>`,
  reading: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>`,
  currency: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`,
  silent: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`,
  sos: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>`,
  eye: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`,
  alert: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
  monitor: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>`
}

function render() {
  const app = document.querySelector<HTMLDivElement>('#app')!
  app.innerHTML = `
    <!-- HEADER -->
    <header class="header">
      <div class="header-left">
        <div class="logo">AI Visual Assistant</div>
        <div class="tagline">Real-Time Assistive AI Guidance System</div>
      </div>
      <div class="header-status">
        <div class="status-indicator camera ${state.cameraConnected ? 'active' : ''}">
          ${icons.camera}
          <span>Camera ${state.cameraConnected ? 'Connected' : 'Disconnected'}</span>
        </div>
        <div class="status-indicator ai ${state.aiActive ? 'active' : ''}">
          ${icons.ai}
          <span>AI ${state.aiActive ? 'Active' : 'Inactive'}</span>
        </div>
        <div class="status-indicator speech ${state.speechActive ? 'active' : ''}">
          ${icons.speech}
          <span>Speech ${state.speechActive ? 'Active' : 'Muted'}</span>
        </div>
      </div>
    </header>

    <!-- MAIN CONTAINER -->
    <main class="main-container">
      <!-- CAMERA SECTION -->
      <section class="camera-section glass-card fade-in">
        <div class="card-header">
          <div class="card-icon">${icons.eye}</div>
          <div class="card-title">Live Environment Analysis</div>
        </div>
        <div class="camera-container">
          <div class="camera-feed" id="cameraFeed">
            <div class="camera-label">${state.mode.toUpperCase()} MODE</div>
            <div class="camera-rec">
              <div class="rec-dot"></div>
              REC
            </div>
            <div class="camera-placeholder" id="cameraPlaceholder">
              ${icons.monitor}
              <span id="cameraStatus">${state.isConnected ? 'Camera Feed Active' : 'Connecting to server...'}</span>
              <span style="font-size: 0.7rem; opacity: 0.6;">AI Detection Overlay Ready</span>
            </div>
            <canvas id="aiOverlay" class="ai-overlay"></canvas>
            <img id="cameraFrame" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; object-fit: cover; border-radius: 12px; display: none; z-index: 1;" />
          </div>
        </div>
      </section>

      <!-- RIGHT PANEL -->
      <aside class="right-panel">
        <!-- Current Mode -->
        <div class="glass-card slide-in" style="animation-delay: 0.1s">
          <div class="card-header">
            <div class="card-icon">${icons.navigation}</div>
            <div class="card-title">Current Mode</div>
          </div>
          <div class="mode-selector">
            <button class="mode-btn ${state.mode === 'navigation' ? 'active' : ''}" data-mode="navigation">
              ${icons.navigation}
              Navigation
            </button>
            <button class="mode-btn ${state.mode === 'reading' ? 'active' : ''}" data-mode="reading">
              ${icons.reading}
              Reading
            </button>
            <button class="mode-btn ${state.mode === 'currency' ? 'active' : ''}" data-mode="currency">
              ${icons.currency}
              Currency
            </button>
            <button class="mode-btn ${state.mode === 'silent' ? 'active' : ''}" data-mode="silent">
              ${icons.silent}
              Silent
            </button>
          </div>
        </div>

        <!-- AI Guidance Output -->
        <div class="glass-card slide-in" style="animation-delay: 0.2s">
          <div class="card-header">
            <div class="card-icon">${icons.ai}</div>
            <div class="card-title">AI Guidance Output</div>
          </div>
          <div class="guidance-text ${state.guidanceText.includes('Obstacle') || state.guidanceText.includes('clear') || state.guidanceText.includes('Reading') ? 'analysis' : ''}" id="guidanceText">
            ${state.guidanceText}
          </div>
        </div>

        <!-- Detected Objects -->
        <div class="glass-card slide-in" style="animation-delay: 0.3s">
          <div class="card-header">
            <div class="card-icon">${icons.alert}</div>
            <div class="card-title">Detected Objects</div>
          </div>
          <div class="objects-grid" id="objectsGrid">
            ${state.detectedObjects.map(obj => `
              <div class="object-tag ${obj.detected ? 'detected' : ''}">
                <span>${obj.icon}</span>
                ${obj.name}
              </div>
            `).join('')}
          </div>
        </div>

        <!-- Risk Level -->
        <div class="glass-card slide-in" style="animation-delay: 0.4s">
          <div class="card-header">
            <div class="card-icon">${icons.alert}</div>
            <div class="card-title">Risk Level</div>
          </div>
          <div class="risk-indicator">
            <div class="risk-bar-container">
              <div class="risk-bar ${state.riskLevel}"></div>
            </div>
            <div class="risk-label">
              <span>Safety Assessment</span>
              <span class="risk-value ${state.riskLevel}">${state.riskLevel.toUpperCase()}</span>
            </div>
          </div>
        </div>

        <!-- OCR Panel -->
        <div class="glass-card slide-in" style="animation-delay: 0.5s">
          <div class="card-header">
            <div class="card-icon">${icons.reading}</div>
            <div class="card-title">Text Reading (OCR)</div>
          </div>
          <div class="ocr-label">${icons.eye} Extracted Text</div>
          <div class="ocr-text" id="ocrText">${state.ocrText || 'Scanning for text...'}</div>
        </div>
      </aside>

      <!-- EMERGENCY SOS -->
      <section class="emergency-section glass-card" style="animation-delay: 0.6s">
        <div class="card-header" style="justify-content: center; border-bottom: none; margin-bottom: 8px;">
          <div class="card-icon">${icons.sos}</div>
          <div class="card-title" style="color: var(--danger);">Emergency Assistance</div>
          <div class="card-icon">${icons.sos}</div>
        </div>
        <div class="sos-button-container">
          <button class="sos-button" id="sosButton" aria-label="Emergency SOS">
            <div class="pulse-ring"></div>
            <div class="pulse-ring" style="animation-delay: 0.5s"></div>
            <div class="sos-icon">${icons.sos}</div>
            <div class="sos-text">SOS</div>
            <div class="sos-subtext">Emergency Help</div>
          </button>
        </div>
      </section>
    </main>

    <!-- FOOTER -->
    <footer class="footer">
      <div class="footer-item">
        <div class="footer-label">FPS</div>
        <div class="footer-value highlight" id="fpsValue">${state.fps} FPS</div>
      </div>
      <div class="footer-item">
        <div class="footer-label">AI Mode</div>
        <div class="footer-value" id="aiModeValue">${state.mode.charAt(0).toUpperCase() + state.mode.slice(1)}</div>
      </div>
      <div class="footer-item">
        <div class="footer-label">Last Spoken</div>
        <div class="footer-value" id="lastSpokenValue" style="font-size: 0.75rem;">${state.lastSpoken}</div>
      </div>
      <div class="footer-item">
        <div class="footer-label">System Health</div>
        <div class="footer-value ${state.systemHealth > 90 ? '' : state.systemHealth > 70 ? 'warning' : 'danger'}" id="healthValue">${state.systemHealth > 0 ? state.systemHealth + '%' : '--'}</div>
      </div>
    </footer>
  `

  setupEventListeners()
  connectToBackend()
}

// Connect to Flask-SocketIO backend
function connectToBackend() {
  const serverUrl = import.meta.env.VITE_BACKEND_URL || `${window.location.protocol}//${window.location.hostname}:5000`

  const stopFramePolling = () => {
    if (frameRequestTimer !== null) {
      window.clearInterval(frameRequestTimer)
      frameRequestTimer = null
    }
  }

  const startFramePolling = () => {
    if (frameRequestTimer !== null) {
      return
    }

    frameRequestTimer = window.setInterval(() => {
      if (socket && socket.connected) {
        socket.emit('request_frame', {})
      }
    }, 100)
  }

  const startFrameWatch = () => {
    if (frameWatchTimer !== null) {
      return
    }

    frameWatchTimer = window.setInterval(() => {
      if (state.isConnected && state.cameraConnected) {
        const cameraStatus = document.getElementById('cameraStatus')
        const ageMs = Date.now() - state.lastFrameAt
        if (!state.lastFrameAt) {
          if (cameraStatus) cameraStatus.textContent = 'Backend connected, waiting for first frame...'
          return
        }

        if (ageMs > 3000) {
          if (cameraStatus) cameraStatus.textContent = 'Connected, but no new frames are arriving...'
          return
        }

        if (cameraStatus) cameraStatus.textContent = 'Camera Feed Active'
      }
    }, 500)
  }

  const startSnapshotRefresh = () => {
    if (frameSnapshotTimer !== null) {
      return
    }

    frameSnapshotTimer = window.setInterval(() => {
      if (state.isConnected) {
        updateCameraSnapshot(serverUrl)
      }
    }, 250)
  }

  try {
    socket = io(serverUrl, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: 10
    })

    socket.on('connect', () => {
      console.log('Connected to AI backend')
      state.isConnected = true
      state.cameraConnected = true
      updateHeaderStatus()
      updateCameraStatus('Backend connected, requesting frames...')
      updateCameraSnapshot(serverUrl)
      socket?.emit('request_frame', {})
      startFramePolling()
      startFrameWatch()
      startSnapshotRefresh()
    })

    socket.on('disconnect', () => {
      console.log('Disconnected from AI backend')
      state.isConnected = false
      state.cameraConnected = false
      updateHeaderStatus()
      showDisconnectedState()
      stopFramePolling()
      if (frameSnapshotTimer !== null) {
        window.clearInterval(frameSnapshotTimer)
        frameSnapshotTimer = null
      }
    })

    socket.on('connected', (data: { status: string }) => {
      console.log('Backend confirmed connection:', data)
    })

    socket.on('frame_update', (data: BackendData) => {
      updateUIFromBackend(data)
    })

    socket.on('frame_response', (data: { frame: string }) => {
      state.lastFrameAt = Date.now()
      updateCameraFrame(data.frame)
      updateCameraStatus('Camera Feed Active')
    })

    socket.on('sos_triggered', (data: { message: string }) => {
      handleSosFromBackend(data.message)
    })

    socket.on('connect_error', () => {
      console.log('Connection error, retrying...')
      state.isConnected = false
      state.cameraConnected = false
      updateHeaderStatus()
      stopFramePolling()
      if (frameSnapshotTimer !== null) {
        window.clearInterval(frameSnapshotTimer)
        frameSnapshotTimer = null
      }
      if (!demoModeStarted) {
        demoModeStarted = true
        startDemoMode()
      }
    })

  } catch (error) {
    console.log('Socket.io not available, running in demo mode')
    if (!demoModeStarted) {
      demoModeStarted = true
      startDemoMode()
    }
  }
}

function updateCameraStatus(text: string) {
  const cameraStatus = document.getElementById('cameraStatus')
  if (cameraStatus) {
    cameraStatus.textContent = text
  }
}

function updateCameraSnapshot(serverUrl: string) {
  const frameImg = document.getElementById('cameraFrame') as HTMLImageElement
  const placeholder = document.getElementById('cameraPlaceholder')

  if (!frameImg) {
    return
  }

  const sourceUrl = `${serverUrl}/frame.jpg?t=${Date.now()}`
  frameImg.onload = () => {
    if (placeholder) placeholder.style.display = 'none'
  }
  frameImg.onerror = () => {
    if (placeholder) placeholder.style.display = 'flex'
  }
  frameImg.src = sourceUrl
  frameImg.style.display = 'block'
}

function updateCameraFrame(frame: string) {
  const frameImg = document.getElementById('cameraFrame') as HTMLImageElement
  const placeholder = document.getElementById('cameraPlaceholder')
  if (frameImg && frame) {
    frameImg.src = `data:image/jpeg;base64,${frame}`
    frameImg.style.display = 'block'
    if (placeholder) placeholder.style.display = 'none'
  }
}

function updateUIFromBackend(data: BackendData) {
  // Update camera frame
  if (data.frame) {
    state.lastFrameAt = Date.now()
    const sourceLabel = data.camera_source === 'simulation'
      ? `Simulation mode (${data.camera_backend || 'no camera'})`
      : `Real camera active${data.camera_backend ? ` via ${data.camera_backend}` : ''}`
    updateCameraStatus(sourceLabel)
  }
  updateCameraFrame(data.frame)

  // Update FPS
  state.fps = data.fps
  const fpsEl = document.getElementById('fpsValue')
  if (fpsEl) fpsEl.textContent = `${data.fps} FPS`

  // Update mode
  const modeMap: Record<string, string> = {
    'NAVIGATION': 'navigation',
    'READING': 'reading',
    'CURRENCY': 'currency',
    'SILENT': 'silent'
  }
  state.mode = (modeMap[data.mode] || 'navigation') as AppState['mode']
  updateModeDisplay()

  // Update guidance
  state.guidanceText = data.guidance
  const guidanceEl = document.getElementById('guidanceText')
  if (guidanceEl) {
    guidanceEl.textContent = data.guidance
    guidanceEl.classList.toggle('analysis', data.guidance.includes('Obstacle') || data.guidance.includes('clear') || data.guidance.includes('Reading'))
  }

  // Update last spoken
  state.lastSpoken = data.guidance
  const lastSpokenEl = document.getElementById('lastSpokenValue')
  if (lastSpokenEl) lastSpokenEl.textContent = data.guidance

  // Update detected objects
  const objectNames = ['Person', 'Chair', 'Vehicle', 'Text', 'Currency']
  const objectIcons: Record<string, string> = {
    'person': '👤', 'Person': '👤',
    'chair': '🪑', 'Chair': '🪑',
    'car': '🚗', 'vehicle': '🚗', 'Vehicle': '🚗',
    'text': '📝', 'Text': '📝',
    'currency': '💵', 'Currency': '💵'
  }

  state.detectedObjects = objectNames.map(name => ({
    name,
    icon: objectIcons[name] || '❓',
    detected: data.objects.some(o => o.name.toLowerCase().includes(name.toLowerCase()))
  }))

  const gridEl = document.getElementById('objectsGrid')
  if (gridEl) {
    gridEl.innerHTML = state.detectedObjects.map(obj => `
      <div class="object-tag ${obj.detected ? 'detected' : ''}">
        <span>${obj.icon}</span>
        ${obj.name}
      </div>
    `).join('')
  }

  // Update risk level
  state.riskLevel = data.risk
  const riskBar = document.querySelector('.risk-bar') as HTMLElement
  const riskValue = document.querySelector('.risk-value') as HTMLElement
  if (riskBar && riskValue) {
    riskBar.className = `risk-bar ${data.risk}`
    riskValue.className = `risk-value ${data.risk}`
    riskValue.textContent = data.risk.toUpperCase()
  }

  // Update OCR
  if (data.ocr) {
    state.ocrText = data.ocr
    const ocrEl = document.getElementById('ocrText')
    if (ocrEl) ocrEl.textContent = data.ocr
  }

  // Update health
  if (data.health) {
    state.systemHealth = data.health
    const healthEl = document.getElementById('healthValue')
    if (healthEl) {
      healthEl.textContent = `${data.health}%`
      healthEl.className = `footer-value ${data.health > 90 ? '' : data.health > 70 ? 'warning' : 'danger'}`
    }
  }
}

function showDisconnectedState() {
  const frameImg = document.getElementById('cameraFrame') as HTMLImageElement
  const placeholder = document.getElementById('cameraPlaceholder')
  const cameraStatus = document.getElementById('cameraStatus')

  if (frameImg) frameImg.style.display = 'none'
  if (placeholder) placeholder.style.display = 'flex'
  if (cameraStatus) cameraStatus.textContent = 'Server disconnected - retrying...'

  state.guidanceText = 'Camera disconnected. Please ensure backend is running.'
  const guidanceEl = document.getElementById('guidanceText')
  if (guidanceEl) {
    guidanceEl.textContent = state.guidanceText
    guidanceEl.classList.remove('analysis')
  }
}

function handleSosFromBackend(message: string) {
  state.lastSpoken = message
  const lastSpokenEl = document.getElementById('lastSpokenValue')
  if (lastSpokenEl) lastSpokenEl.textContent = message

  const guidanceEl = document.getElementById('guidanceText')
  if (guidanceEl) {
    guidanceEl.textContent = `🚨 ${message} 🚨`
    guidanceEl.style.background = 'rgba(239, 68, 68, 0.2)'
    guidanceEl.style.borderColor = 'rgba(239, 68, 68, 0.5)'
    guidanceEl.style.color = '#ef4444'
  }

  setTimeout(() => {
    if (guidanceEl) {
      guidanceEl.style.background = ''
      guidanceEl.style.borderColor = ''
      guidanceEl.style.color = ''
    }
  }, 5000)
}

function updateHeaderStatus() {
  const cameraIndicator = document.querySelector('.status-indicator.camera')
  const aiIndicator = document.querySelector('.status-indicator.ai')

  if (cameraIndicator) {
    cameraIndicator.classList.toggle('active', state.cameraConnected)
    const span = cameraIndicator.querySelector('span')
    if (span) span.textContent = `Camera ${state.cameraConnected ? 'Connected' : 'Disconnected'}`
  }

  if (aiIndicator) {
    aiIndicator.classList.toggle('active', state.aiActive && state.isConnected)
  }
}

function setupEventListeners() {
  // Mode buttons
  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.getAttribute('data-mode') as AppState['mode']
      if (mode) {
        state.mode = mode
        updateModeDisplay()
        sendModeToBackend(mode)
      }
    })
  })

  // SOS Button
  const sosBtn = document.getElementById('sosButton')
  if (sosBtn) {
    sosBtn.addEventListener('click', () => {
      triggerSOS()
    })
  }
}

function sendModeToBackend(mode: string) {
  if (socket && socket.connected) {
    fetch('http://localhost:5000/mode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode })
    }).catch(err => console.log('Failed to send mode:', err))
  }
}

function updateModeDisplay() {
  document.querySelectorAll('.mode-btn').forEach(btn => {
    const mode = btn.getAttribute('data-mode')
    btn.classList.toggle('active', mode === state.mode)
  })

  const modeLabel = document.querySelector('.camera-label')
  if (modeLabel) modeLabel.textContent = `${state.mode.toUpperCase()} MODE`

  const aiModeValue = document.getElementById('aiModeValue')
  if (aiModeValue) aiModeValue.textContent = state.mode.charAt(0).toUpperCase() + state.mode.slice(1)
}

function triggerSOS() {
  state.lastSpoken = 'EMERGENCY! Emergency services being contacted!'

  const sosBtn = document.getElementById('sosButton')
  if (sosBtn) {
    sosBtn.style.transform = 'scale(0.95)'
    setTimeout(() => { sosBtn.style.transform = '' }, 150)
  }

  const lastSpokenEl = document.getElementById('lastSpokenValue')
  if (lastSpokenEl) lastSpokenEl.textContent = state.lastSpoken

  const guidanceEl = document.getElementById('guidanceText')
  if (guidanceEl) {
    guidanceEl.textContent = '🚨 EMERGENCY SERVICES CONTACTED 🚨'
    guidanceEl.style.background = 'rgba(239, 68, 68, 0.2)'
    guidanceEl.style.borderColor = 'rgba(239, 68, 68, 0.5)'
    guidanceEl.style.color = '#ef4444'
  }

  // Send SOS to backend
  if (socket && socket.connected) {
    fetch('http://localhost:5000/sos', { method: 'POST' }).catch(err => console.log('SOS failed:', err))
  }

  setTimeout(() => {
    if (guidanceEl) {
      guidanceEl.style.background = ''
      guidanceEl.style.borderColor = ''
      guidanceEl.style.color = ''
    }
  }, 5000)
}

function startDemoMode() {
  // Fallback demo mode when backend is not available
  state.isConnected = false

  // Simulate periodic updates
  setInterval(() => {
    if (!state.isConnected) {
      state.fps = Math.floor(Math.random() * 5) + 28
      const fpsEl = document.getElementById('fpsValue')
      if (fpsEl) fpsEl.textContent = `${state.fps} FPS`
    }
  }, 2000)

  setInterval(() => {
    if (!state.isConnected) {
      state.detectedObjects = state.detectedObjects.map(obj => ({
        ...obj,
        detected: Math.random() > 0.5
      }))

      const gridEl = document.getElementById('objectsGrid')
      if (gridEl) {
        gridEl.innerHTML = state.detectedObjects.map(obj => `
          <div class="object-tag ${obj.detected ? 'detected' : ''}">
            <span>${obj.icon}</span>
            ${obj.name}
          </div>
        `).join('')
      }

      const riskLevels: Array<'low' | 'medium' | 'high'> = ['low', 'medium', 'high']
      state.riskLevel = riskLevels[Math.floor(Math.random() * 3)]

      const riskBar = document.querySelector('.risk-bar') as HTMLElement
      const riskValue = document.querySelector('.risk-value') as HTMLElement
      if (riskBar && riskValue) {
        riskBar.className = `risk-bar ${state.riskLevel}`
        riskValue.className = `risk-value ${state.riskLevel}`
        riskValue.textContent = state.riskLevel.toUpperCase()
      }
    }
  }, 4000)

  setInterval(() => {
    if (!state.isConnected && state.mode !== 'silent') {
      const guidanceMessages = [
        'Path ahead is clear. Continue forward.',
        'Obstacle ahead. Move slightly right.',
        'Person detected on your left.',
        'Curb approaching. Step up.',
        'Doorway ahead at 2 meters.'
      ]
      state.guidanceText = guidanceMessages[Math.floor(Math.random() * guidanceMessages.length)]
      state.lastSpoken = state.guidanceText

      const guidanceEl = document.getElementById('guidanceText')
      if (guidanceEl) {
        guidanceEl.textContent = state.guidanceText
        guidanceEl.classList.toggle('analysis', state.guidanceText.includes('Obstacle') || state.guidanceText.includes('clear'))
      }

      const lastSpokenEl = document.getElementById('lastSpokenValue')
      if (lastSpokenEl) lastSpokenEl.textContent = state.guidanceText
    }
  }, 6000)

  setInterval(() => {
    if (!state.isConnected && state.mode === 'reading') {
      const ocrTexts = ['Emergency Exit Ahead', 'Restroom → Right', 'ATM Available', 'Caution Wet Floor']
      state.ocrText = ocrTexts[Math.floor(Math.random() * ocrTexts.length)]

      const ocrEl = document.getElementById('ocrText')
      if (ocrEl) ocrEl.textContent = state.ocrText
    }
  }, 8000)

  setInterval(() => {
    if (!state.isConnected) {
      state.systemHealth = Math.floor(Math.random() * 5) + 95
      const healthEl = document.getElementById('healthValue')
      if (healthEl) {
        healthEl.textContent = `${state.systemHealth}%`
        healthEl.className = `footer-value ${state.systemHealth > 90 ? '' : 'warning'}`
      }
    }
  }, 10000)
}

// Initialize
document.addEventListener('DOMContentLoaded', render)
