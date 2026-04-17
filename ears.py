import sys
import os
import queue
import sounddevice as sd
import vosk
import json
import numpy as np

# ⚡ FORCE UNBUFFERED OUTPUT
sys.stdout.reconfigure(encoding='utf-8')

model_path = "model"
vosk.SetLogLevel(-1)
q = queue.Queue()

def callback(indata, frames, time, status):
    q.put(bytes(indata))

try:
    model = vosk.Model(model_path)
    device_info = sd.query_devices(kind='input')
    samplerate = int(device_info['default_samplerate'])
    
    print(f"VOICE:SYSTEM_READY", flush=True)

    with sd.RawInputStream(samplerate=samplerate, blocksize=4000, device=None, 
                            dtype='int16', channels=1, callback=callback):
        
        rec = vosk.KaldiRecognizer(model, samplerate)

        while True:
            data = q.get()
            if rec.AcceptWaveform(data):
                result = json.loads(rec.Result())
                text = result.get("text", "").strip()
                
                # ⚡ REFINED FILTER: Only block the most common typing noise
                ignored = ["huh", "uh", "um"]
                if text and text not in ignored:
                    # ⚡ CLEAN PRINT: This is what Electron looks for
                    sys.stdout.write(f"VOICE:{text}\n")
                    sys.stdout.flush()

except Exception as e:
    print(f"ERROR: {e}", flush=True)