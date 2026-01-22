import cv2
from utils.video_stream import VideoStream
from enhancement.light_enhancer import LightEnhancer
from detection.yolo_detector import YOLODetector
from audio.voice_feedback import VoiceFeedback

# Initialize modules
stream = VideoStream(0)
enhancer = LightEnhancer()
detector = YOLODetector()
speaker = VoiceFeedback()

print("Press Q to quit")

# Store last detected objects
last_spoken = []

while True:
    frame = stream.get_frame()
    if frame is None:
        break

    # Step 1: Enhance low-light frame
    enhanced = enhancer.enhance(frame)

    # Step 2: Object detection
    results = detector.detect(enhanced)

    # Step 3: Extract detected object names
    boxes = results.boxes
    names = results.names

    detected_objects = []
    for box in boxes:
        cls_id = int(box.cls[0])
        detected_objects.append(names[cls_id])

    # Remove duplicate object names
    detected_objects = list(set(detected_objects))

    # Step 4: Build speech sentence
    if detected_objects:
        description = "I see " + ", ".join(detected_objects)
    else:
        description = "I see nothing"

    # Step 5: Speak ONLY if detected objects changed
    if set(detected_objects) != set(last_spoken):
        speaker.speak(description)
        last_spoken = detected_objects.copy()

    # Step 6: Show annotated frame (demo window)
    annotated = results.plot()
    cv2.imshow("AI Visual Assistant", annotated)

    # Quit on Q key
    if cv2.waitKey(1) & 0xFF == ord('q'):
        break

stream.release()
cv2.destroyAllWindows()
