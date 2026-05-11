from pathlib import Path

from ultralytics import YOLO


PROJECT_ROOT = Path(__file__).resolve().parents[1]

class CurrencyDetector:

    def __init__(self):

        model_path = PROJECT_ROOT / "currency_model.pt"

        print("Loading currency model from:", model_path)

        if not model_path.exists():
            raise FileNotFoundError(f"Model not found: {model_path}")

        self.model = YOLO(str(model_path))

        print("Currency model loaded successfully!")

        # LABELS
        self.label_map = {
            0: "Ten rupees",
            1: "One hundred rupees",
            2: "Twenty rupees",
            3: "Two hundred rupees",
            4: "Two thousand rupees",
            5: "Fifty rupees",
            6: "Five hundred rupees"
        }

    def detect(self, frame):

        results = self.model.predict(
            source=frame,
            conf=0.25,
            verbose=False
        )

        return results[0].boxes
