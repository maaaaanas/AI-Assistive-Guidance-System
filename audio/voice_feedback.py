import shutil
import subprocess

class VoiceFeedback:
    def __init__(self):
        self.last_text = ""

    def speak(self, text):
        # Avoid repeating exact same message instantly
        if text == self.last_text:
            return
        self.last_text = text

        # Escape characters for a PowerShell single-quoted string.
        safe_text = text.replace("'", "''")

        powershell = shutil.which("powershell") or shutil.which("pwsh")
        if powershell:
            command = (
                'Add-Type -AssemblyName System.Speech; '
                '$speak = New-Object System.Speech.Synthesis.SpeechSynthesizer; '
                f"$speak.Speak('{safe_text}');"
            )

            subprocess.Popen(
                [powershell, "-NoProfile", "-NonInteractive", "-Command", command],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL
            )
            return

        if shutil.which("say"):
            subprocess.Popen(
                ["say", text],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL
            )
            return

        print(text)
