"""Les inntil 30 sekunder PCM fra standard inn, uten lydfiler på disk."""
import json
import sys

def setninger(ordliste):
    resultat = []
    for ordet in ordliste:
        start = ordet["timestamp"][0]
        if start is None:
            continue
        if not resultat or resultat[-1]["text"].rstrip().endswith((".", "!", "?")):
            resultat.append({"start": start, "text": ""})
        resultat[-1]["text"] += ordet["text"]
    return resultat


if __name__ == "__main__":
    import numpy as np
    import torch
    from transformers import pipeline

    torch.set_num_threads(1)
    asr = pipeline("automatic-speech-recognition", model=sys.argv[1], device=-1)
    samples = np.frombuffer(sys.stdin.buffer.read(960000), dtype="<i2").astype(np.float32) / 32768
    result = asr(samples, return_timestamps="word", generate_kwargs={"language": "no", "task": "transcribe"})
    print(json.dumps({"segments": setninger(result["chunks"]), "text": result["text"]}))
