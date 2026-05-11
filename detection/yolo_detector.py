from pathlib import Path

from ultralytics import YOLO


PROJECT_ROOT = Path(__file__).resolve().parents[1]

class YOLODetector:
    def __init__(self):
        print("Loading YOLOv5 model...")
        model_path = PROJECT_ROOT / "yolov5nu.pt"
        self.model = YOLO(str(model_path))
        print("YOLO model loaded")

    def detect(self, frame):
        results = self.model(frame, verbose=False)
        return results[0]
