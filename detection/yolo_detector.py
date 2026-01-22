from ultralytics import YOLO

class YOLODetector:
    def __init__(self):
        print("Loading YOLOv5 model...")
        self.model = YOLO("yolov5n.pt")   # Auto-downloads first time
        print("YOLO model loaded")

    def detect(self, frame):
        results = self.model(frame, verbose=False)
        return results[0]
