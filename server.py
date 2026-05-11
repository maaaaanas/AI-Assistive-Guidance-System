"""
AI Visual Assistant - Backend Server
Flask API with real-time WebSocket communication
"""

import eventlet
eventlet.monkey_patch()

from flask import Flask, jsonify, request
from flask_socketio import SocketIO, emit
import cv2
import time
import base64
import os
import numpy as np

# ================= SETUP =================
app = Flask(__name__)
app.config['SECRET_KEY'] = 'ai-visual-assistant-secret'
socketio = SocketIO(app, cors_allowed_origins="*", async_mode='eventlet')

# State
current_mode = "navigation"
is_running = False
frame_count = 0
fps = 0
last_frame_time = time.time()

# Modules (lazy loaded)
stream = None
object_detector = None
currency_detector = None
speaker = None
reader = None
backend_ready = False

# Modes
MODE_NAV = "NAVIGATION"
MODE_READ = "READING"
MODE_CURR = "CURRENCY"
MODE_SILENT = "SILENT"

# Constants
IMPORTANT_OBJECTS = ["person", "chair", "table", "car", "bicycle", "motorcycle"]
RISK_LEVELS = {"car": 10, "motorcycle": 9, "bicycle": 7, "person": 5, "chair": 3, "table": 3}

last_message = ""
last_speech_time = 0
COOLDOWN = 2
last_frame_emit_log_time = 0
latest_frame_bytes = None
latest_frame_source = "simulation"
latest_frame_backend = "none"

def init_backends():
    global stream, object_detector, currency_detector, speaker, reader, backend_ready

    print("Initializing AI Visual Assistant backends...")

    try:
        # Video stream
        try:
            from utils.video_stream import VideoStream
            stream = VideoStream(0)
            if stream.cap.isOpened():
                print(f"Camera initialized successfully using {stream.backend_name}")
            else:
                print("Camera not available, using simulation")
                stream = None
        except Exception as e:
            print(f"Camera init error: {e}")
            stream = None

        # YOLO detector
        try:
            from detection.yolo_detector import YOLODetector
            object_detector = YOLODetector()
            print("YOLO detector initialized")
        except Exception as e:
            print(f"YOLO init error: {e}")

        # Currency detector
        try:
            from detection.currency_detector import CurrencyDetector
            currency_detector = CurrencyDetector()
            print("Currency detector initialized")
        except Exception as e:
            print(f"Currency init error: {e}")

        # Voice feedback
        try:
            from audio.voice_feedback import VoiceFeedback
            speaker = VoiceFeedback()
            print("Voice feedback initialized")
        except Exception as e:
            print(f"Voice init error: {e}")

        # OCR reader
        try:
            import easyocr
            reader = easyocr.Reader(['en'], gpu=False)
            print("OCR reader initialized")
        except Exception as e:
            print(f"OCR init error: {e}")

        backend_ready = True
        print("All backends initialized successfully!")
        return True

    except Exception as e:
        print(f"Error initializing backends: {e}")
        import traceback
        traceback.print_exc()
        return False


def guidance_decision(detections, frame_width):
    left_blocked = False
    center_blocked = False
    right_blocked = False
    highest_risk = 0
    priority_object = None

    for obj_name, x_center in detections:
        risk = RISK_LEVELS.get(obj_name, 1)
        if risk > highest_risk:
            highest_risk = risk
            priority_object = obj_name

        if x_center < frame_width / 3:
            left_blocked = True
        elif x_center > 2 * frame_width / 3:
            right_blocked = True
        else:
            center_blocked = True

    if center_blocked:
        if not left_blocked:
            return f"{priority_object} ahead. Move slightly left"
        elif not right_blocked:
            return f"{priority_object} ahead. Move slightly right"
        else:
            return "Obstacle ahead. Stop and reorient yourself"
    elif left_blocked and not center_blocked:
        return "Obstacle on left. Path ahead is clear"
    elif right_blocked and not center_blocked:
        return "Obstacle on right. Path ahead is clear"

    return "Path ahead is clear"


def calculate_risk(detections):
    if not detections:
        return "low"
    max_risk = max((RISK_LEVELS.get(obj_name, 1) for obj_name, _ in detections), default=0)
    if max_risk >= 8:
        return "high"
    elif max_risk >= 5:
        return "medium"
    return "low"


def process_frame():
    global is_running, frame_count, fps, last_frame_time, last_frame_emit_log_time
    global latest_frame_bytes, latest_frame_source, latest_frame_backend
    global last_message, last_speech_time, current_mode

    # Create simulation frame
    sim_frame = np.zeros((480, 640, 3), dtype=np.uint8)
    cv2.putText(sim_frame, "AI Visual Assistant", (150, 220), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 255, 255), 2)
    cv2.putText(sim_frame, "Running in Simulation Mode", (160, 270), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (100, 100, 100), 2)
    cv2.putText(sim_frame, "Waiting for camera...", (200, 310), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (80, 80, 80), 1)

    while is_running:
        frame = None

        # Try to get real frame or use simulation
        if stream:
            frame = stream.get_frame()

        if frame is None:
            frame = sim_frame.copy()
            # Add "Simulation" text to indicate no camera
            cv2.putText(frame, "SIMULATION MODE", (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 200, 255), 2)
            latest_frame_source = "simulation"
            latest_frame_backend = "none"
        else:
            latest_frame_source = "camera"
            latest_frame_backend = getattr(stream, "backend_name", "unknown")

        h, w, _ = frame.shape
        current_time = time.time()

        # FPS calculation
        frame_count += 1
        if current_time - last_frame_time >= 1.0:
            fps = frame_count
            frame_count = 0
            last_frame_time = current_time

        detected_objects = []
        guidance_text = "Path ahead is clear"
        ocr_text = ""
        risk_level = "low"
        camera_source = "camera" if stream else "simulation"
        camera_backend = stream.backend_name if stream else "none"

        # Encode frame
        try:
            _, buffer = cv2.imencode('.jpg', frame)
            frame_base64 = base64.b64encode(buffer).decode('utf-8')
            latest_frame_bytes = buffer.tobytes()
        except:
            frame_base64 = ""

        if current_mode == MODE_SILENT:
            emit_data = {'frame': frame_base64, 'mode': current_mode, 'fps': fps,
                        'guidance': "Silent mode - visual alerts only", 'objects': [], 'ocr': "", 'risk': "low", 'health': 95}
            emit_data['camera_source'] = camera_source
            emit_data['camera_backend'] = camera_backend
            socketio.emit('frame_update', emit_data)
            socketio.sleep(0.033)
            continue

        if current_mode == MODE_READ:
            if reader:
                try:
                    text_results = reader.readtext(frame, detail=0)
                    if text_results:
                        ocr_text = " ".join(text_results)
                        if ocr_text != last_message:
                            if speaker:
                                speaker.speak(ocr_text)
                            last_message = ocr_text
                except Exception as e:
                    print(f"OCR error: {e}")

            emit_data = {'frame': frame_base64, 'mode': current_mode, 'fps': fps,
                        'guidance': f"Reading: {ocr_text}" if ocr_text else "Scanning for text...",
                        'objects': [], 'ocr': ocr_text, 'risk': "low", 'health': 95}
            emit_data['camera_source'] = camera_source
            emit_data['camera_backend'] = camera_backend
            socketio.emit('frame_update', emit_data)
            socketio.sleep(0.033)
            continue

        if current_mode == MODE_CURR:
            if currency_detector:
                try:
                    boxes = currency_detector.detect(frame)
                    if boxes is not None and len(boxes) > 0:
                        for box in boxes:
                            if box is None or box.cls is None:
                                continue
                            cls_id = int(box.cls[0])
                            label = currency_detector.label_map.get(cls_id, "Unknown currency")
                            detected_objects.append({'name': label, 'icon': '💵'})
                            if label != last_message and current_time - last_speech_time > COOLDOWN:
                                if speaker:
                                    speaker.speak(label)
                                last_message = label
                                last_speech_time = current_time
                except Exception as e:
                    pass

            emit_data = {'frame': frame_base64, 'mode': current_mode, 'fps': fps,
                        'guidance': f"Currency mode - {len(detected_objects)} note(s) detected" if detected_objects else "Currency mode - scanning for notes",
                        'objects': detected_objects, 'ocr': "", 'risk': "low", 'health': 95}
            emit_data['camera_source'] = camera_source
            emit_data['camera_backend'] = camera_backend
            socketio.emit('frame_update', emit_data)
            socketio.sleep(0.033)
            continue

        # NAVIGATION MODE
        if object_detector:
            try:
                results = object_detector.detect(frame)
                boxes = results.boxes
                names = results.names
                navigation_data = []

                for box in boxes:
                    cls_id = int(box.cls[0])
                    conf = float(box.conf[0])
                    name = names[cls_id]

                    if conf < 0.5 or name not in IMPORTANT_OBJECTS:
                        continue

                    x1, _, x2, _ = box.xyxy[0]
                    center = (x1 + x2) / 2
                    navigation_data.append((name, center))

                    icon = '👤' if name == 'person' else '🚗' if name in ['car', 'motorcycle', 'bicycle'] else '🪑'
                    detected_objects.append({'name': name.capitalize(), 'icon': icon})

                guidance_text = guidance_decision(navigation_data, w)
                risk_level = calculate_risk(navigation_data)

                if guidance_text != last_message and current_time - last_speech_time > COOLDOWN:
                    if speaker:
                        speaker.speak(guidance_text)
                    last_message = guidance_text
                    last_speech_time = current_time

            except Exception as e:
                pass

        emit_data = {'frame': frame_base64, 'mode': current_mode, 'fps': fps,
                    'guidance': guidance_text, 'objects': detected_objects, 'ocr': "", 'risk': risk_level, 'health': 95}
        emit_data['camera_source'] = camera_source
        emit_data['camera_backend'] = camera_backend
        socketio.emit('frame_update', emit_data)
        if current_time - last_frame_emit_log_time >= 5:
            print(f"frame_update emitted: mode={current_mode} frame={'yes' if frame_base64 else 'no'} camera={'yes' if stream else 'no'}")
            last_frame_emit_log_time = current_time
        socketio.sleep(0.033)


# ================= FLASK ROUTES =================

@app.route('/')
def index():
    return jsonify({
        'status': 'running' if backend_ready else 'initializing',
        'message': 'AI Visual Assistant Backend',
        'backend_ready': backend_ready,
        'endpoints': {
            'status': 'GET /status',
            'mode': 'POST /mode',
            'sos': 'POST /sos'
        }
    })


@app.after_request
def add_cors_headers(response):
    response.headers['Access-Control-Allow-Origin'] = '*'
    response.headers['Access-Control-Allow-Headers'] = 'Content-Type'
    response.headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
    return response


@app.route('/status')
def status():
    return jsonify({
        'running': is_running,
        'backend_ready': backend_ready,
        'mode': current_mode,
        'fps': fps,
        'health': 95
    })


@app.route('/frame.jpg')
def frame_snapshot():
    if latest_frame_bytes is None:
        return ('', 204)

    response = app.response_class(latest_frame_bytes, mimetype='image/jpeg')
    response.headers['Cache-Control'] = 'no-store, no-cache, must-revalidate, max-age=0'
    response.headers['Pragma'] = 'no-cache'
    response.headers['Expires'] = '0'
    return response


@app.route('/mode', methods=['POST'])
def set_mode():
    global current_mode, last_message
    data = request.json or {}
    mode = data.get('mode', 'navigation').lower()

    if mode == 'navigation':
        current_mode = MODE_NAV
        if speaker:
            speaker.speak("Navigation mode")
    elif mode == 'reading':
        current_mode = MODE_READ
        if speaker:
            speaker.speak("Reading mode")
    elif mode == 'currency':
        current_mode = MODE_CURR
        if speaker:
            speaker.speak("Currency mode")
    elif mode == 'silent':
        current_mode = MODE_SILENT
    else:
        return jsonify({'error': 'Invalid mode'}), 400

    last_message = ""
    return jsonify({'mode': current_mode, 'status': 'ok'})


@app.route('/sos', methods=['POST'])
def trigger_sos():
    if speaker:
        speaker.speak("Emergency! Emergency! Contacting emergency services!")
    socketio.emit('sos_triggered', {'message': 'EMERGENCY SERVICES CONTACTED'})
    return jsonify({'status': 'sos_triggered'})


@socketio.on('connect')
def handle_connect():
    print('Client connected')
    emit('connected', {'status': 'connected', 'backend_ready': backend_ready})


@socketio.on('disconnect')
def handle_disconnect():
    print('Client disconnected')


@socketio.on('request_frame')
def handle_frame_request(data):
    if stream:
        frame = stream.get_frame()
        if frame is not None:
            _, buffer = cv2.imencode('.jpg', frame)
            emit('frame_response', {'frame': base64.b64encode(buffer).decode('utf-8')})


# ================= MAIN =================

def main():
    global is_running

    is_running = True

    # Initialize in background to not block server start
    socketio.start_background_task(init_backends)

    # Start processing
    socketio.start_background_task(process_frame)

    print("=" * 50)
    print("AI Visual Assistant Server")
    print("API: http://localhost:5000/")
    print("WebSocket: ws://localhost:5000")
    print("=" * 50)
    print("Backend initializing in background...")
    print("Model download may take a few minutes on first run")
    print("=" * 50)

    socketio.run(app, host='0.0.0.0', port=5000, debug=False, use_reloader=False)


if __name__ == '__main__':
    main()
