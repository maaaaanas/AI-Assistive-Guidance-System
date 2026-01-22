import numpy as np

class LightEnhancer:
    def __init__(self):
        print("Low-light enhancer initialized")

    def enhance(self, frame):
        img = frame.astype(np.float32) / 255.0

        # Curve-based enhancement (Zero-DCE inspired)
        enhanced = img + 0.6 * (img - np.power(img, 2))

        enhanced = np.clip(enhanced, 0, 1)
        enhanced = (enhanced * 255).astype(np.uint8)

        return enhanced
