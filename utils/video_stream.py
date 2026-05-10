import cv2

class VideoStream:

    def __init__(self, src=0):

        # Force Windows DirectShow backend
        self.cap = cv2.VideoCapture(src, cv2.CAP_DSHOW)

        # Optional resolution
        self.cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
        self.cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)

        # Check camera
        if not self.cap.isOpened():
            print("ERROR: Camera could not open")

    def get_frame(self):

        ret, frame = self.cap.read()

        if not ret:
            return None

        return frame

    def release(self):

        self.cap.release()
