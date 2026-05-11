import cv2
import sys

class VideoStream:

    def __init__(self, src=0):
        self.cap = None
        self.backend_name = "unknown"

        candidate_backends = []
        if sys.platform.startswith("win"):
            candidate_backends = [("CAP_DSHOW", cv2.CAP_DSHOW), ("CAP_MSMF", getattr(cv2, "CAP_MSMF", cv2.CAP_ANY)), ("CAP_ANY", cv2.CAP_ANY)]
        elif sys.platform == "darwin":
            candidate_backends = [("CAP_AVFOUNDATION", getattr(cv2, "CAP_AVFOUNDATION", cv2.CAP_ANY)), ("CAP_ANY", cv2.CAP_ANY)]
        else:
            candidate_backends = [("CAP_V4L2", getattr(cv2, "CAP_V4L2", cv2.CAP_ANY)), ("CAP_ANY", cv2.CAP_ANY)]

        for backend_name, backend in candidate_backends:
            cap = cv2.VideoCapture(src, backend)
            if cap.isOpened():
                self.cap = cap
                self.backend_name = backend_name
                break
            cap.release()

        if self.cap is None:
            self.cap = cv2.VideoCapture(src, cv2.CAP_ANY)
            if self.cap.isOpened():
                self.backend_name = "CAP_ANY"

        # Optional resolution
        self.cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
        self.cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)

        # Check camera
        if not self.cap.isOpened():
            print("ERROR: Camera could not open")
        else:
            print(f"Camera opened with backend: {self.backend_name}")

    def get_frame(self):

        ret, frame = self.cap.read()

        if not ret:
            return None

        return frame

    def release(self):

        self.cap.release()
