import subprocess

class VoiceFeedback:
    def __init__(self):
        self.last_text = ""

    def speak(self, text):
        # Avoid repeating exact same message instantly
        if text == self.last_text:
            return
        self.last_text = text

        # Escape quotes for PowerShell
        safe_text = text.replace('"', '')

        command = (
            'Add-Type -AssemblyName System.Speech; '
            '$speak = New-Object System.Speech.Synthesis.SpeechSynthesizer; '
            f'$speak.Speak("{safe_text}");'
        )

        subprocess.Popen(
            ["powershell", "-Command", command],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL
        )
