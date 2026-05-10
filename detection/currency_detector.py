from ultralytics import YOLO
import os

class CurrencyDetector:

    def __init__(self):

        model_path = "models/currency_moddel.pt"

        print("Loading currency model from:", model_path)

        if not os.path.exists(model_path):
            raise FileNotFoundError(f"Model not found: {model_path}")

        self.model = YOLO(model_path)

        print("Currency model loaded successfully!")

        # LABELS
        self.label_map = {
            0: "Ten rupees",
            1: "Twenty rupees",
            2: "Fifty rupees",
            3: "One hundred rupees",
            4: "Two hundred rupees",
            5: "Five hundred rupees"
        }

    def detect(self, frame):

        results = self.model.predict(
            source=frame,
            conf=0.25,
            verbose=False
        )

        return results[0].boxes