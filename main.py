import cv2
import time
import easyocr

from utils.video_stream import VideoStream
from detection.yolo_detector import YOLODetector
from detection.currency_detector import CurrencyDetector
from audio.voice_feedback import VoiceFeedback

# ================= SETUP =================

stream = VideoStream(0)
object_detector = YOLODetector()
currency_detector = CurrencyDetector()   # loads models/currency_moddel.pt
speaker = VoiceFeedback()
reader = easyocr.Reader(['en'], gpu=False)

print("Controls:")
print("N = Navigation Mode")
print("R = Reading Mode")
print("C = Currency Mode")
print("S = Silent Mode")
print("Q = Quit")

# modes
MODE_NAV = "NAVIGATION"
MODE_READ = "READING"
MODE_CURR = "CURRENCY"
MODE_SILENT = "SILENT"

mode = MODE_NAV

last_message = ""
last_speech_time = 0
COOLDOWN = 2

IMPORTANT_OBJECTS = [
    "person",
    "chair",
    "table",
    "car",
    "bicycle",
    "motorcycle"
]
RISK_LEVELS = {
    "car": 10,
    "motorcycle": 9,
    "bicycle": 7,
    "person": 5,
    "chair": 3,
    "table": 3
}
def guidance_decision(detections, frame_width):

    left_blocked = False
    center_blocked = False
    right_blocked = False

    highest_risk = 0
    priority_object = None

    # Analyze every detected object
    for obj_name, x_center in detections:

        risk = RISK_LEVELS.get(obj_name, 1)

        # Find highest-risk object
        if risk > highest_risk:
            highest_risk = risk
            priority_object = obj_name

        # Divide camera into 3 walking zones
        if x_center < frame_width / 3:
            left_blocked = True

        elif x_center > 2 * frame_width / 3:
            right_blocked = True

        else:
            center_blocked = True

    # ================= DECISION ENGINE =================

    # If center path blocked
    if center_blocked:

        # Left side free
        if not left_blocked:
            return f"{priority_object} ahead. Move slightly left"

        # Right side free
        elif not right_blocked:
            return f"{priority_object} ahead. Move slightly right"

        # All blocked
        else:
            return "Obstacle ahead. Stop and reorient yourself"

    # Only left blocked
    elif left_blocked and not center_blocked:
        return "Obstacle on left. Path ahead is clear"

    # Only right blocked
    elif right_blocked and not center_blocked:
        return "Obstacle on right. Path ahead is clear"

    # Nothing detected
    return "Path ahead is clear"

# ================= MAIN LOOP =================

while True:

    frame = stream.get_frame()
    if frame is None:
        continue

    h, w, _ = frame.shape
    display = frame.copy()
    current_time = time.time()

    key = cv2.waitKey(1) & 0xFF

    # ---------- MODE SWITCH ----------
    if key == ord('n'):
        mode = MODE_NAV
        speaker.speak("Navigation mode")

    elif key == ord('r'):
        mode = MODE_READ
        speaker.speak("Reading mode")

    elif key == ord('c'):
        mode = MODE_CURR
        speaker.speak("Currency mode")

    elif key == ord('s'):
        mode = MODE_SILENT

    elif key == ord('q'):
        break

    # ================= SILENT MODE =================
    if mode == MODE_SILENT:

        cv2.putText(display, "MODE: SILENT", (20, 40),
                    cv2.FONT_HERSHEY_SIMPLEX, 1, (0,0,255), 2)

        cv2.imshow("AI Visual Assistant", display)
        continue


    # ================= READING MODE =================
    if mode == MODE_READ:

        cv2.putText(display, "MODE: READING", (20, 40),
                    cv2.FONT_HERSHEY_SIMPLEX, 1, (255,0,0), 2)

        text = reader.readtext(frame, detail=0)

        if text:
            sentence = " ".join(text)

            if sentence != last_message:
                speaker.speak(sentence)
                last_message = sentence

        cv2.imshow("AI Visual Assistant", display)
        continue


    # ================= CURRENCY MODE =================
       # ================= CURRENCY MODE =================
    if mode == MODE_CURR:

        cv2.putText(display, "MODE: CURRENCY", (20, 40),
                    cv2.FONT_HERSHEY_SIMPLEX, 1, (0,255,255), 2)

        try:

            boxes = currency_detector.detect(frame)

            # Only continue if detections exist
            if boxes is not None and len(boxes) > 0:

                for box in boxes:

                    # Skip invalid detections
                    if box is None:
                        continue

                    if box.cls is None:
                        continue

                    cls_id = int(box.cls[0])

                    spoken = currency_detector.label_map.get(cls_id)

                    if spoken and spoken != last_message and current_time - last_speech_time > COOLDOWN:

                        speaker.speak(spoken)

                        last_message = spoken
                        last_speech_time = current_time

        except Exception as e:
            print("Currency Mode Error:", e)

        cv2.imshow("AI Visual Assistant", display)
        continue
      # ================= NAVIGATION MODE =================
    if mode == MODE_NAV:

        cv2.putText(display, "MODE: NAVIGATION", (20, 40),
                    cv2.FONT_HERSHEY_SIMPLEX, 1, (0,255,0), 2)

        results = object_detector.detect(frame)

        boxes = results.boxes
        names = results.names

        navigation_data = []

        for box in boxes:

            cls_id = int(box.cls[0])
            conf = float(box.conf[0])
            name = names[cls_id]

            # Ignore weak detections
            if conf < 0.5:
                continue

            # Ignore unwanted objects
            if name not in IMPORTANT_OBJECTS:
                continue

            # Object position
            x1, _, x2, _ = box.xyxy[0]
            center = (x1 + x2) / 2

            # Save object info
            navigation_data.append((name, center))

        # ================= GUIDANCE ENGINE =================

        guidance_message = guidance_decision(navigation_data, w)

        # Speak only when changed
        if guidance_message != last_message and current_time - last_speech_time > COOLDOWN:

            speaker.speak(guidance_message)

            last_message = guidance_message
            last_speech_time = current_time

        # Draw detections
        annotated = results.plot()

        cv2.imshow("AI Visual Assistant", annotated)
# ================= CLEANUP =================

stream.release()
cv2.destroyAllWindows()  
