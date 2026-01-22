import pyttsx3
import threading

class VoiceFeedback:
    def __init__(self):
        self.engine = pyttsx3.init()
        self.engine.setProperty('rate', 160)
        self.lock = threading.Lock()

    def _speak_async(self, text):
        with self.lock:
            self.engine.say(text)
            self.engine.runAndWait()

    def speak(self, text):
        t = threading.Thread(target=self._speak_async, args=(text,))
        t.daemon = True
        t.start()

