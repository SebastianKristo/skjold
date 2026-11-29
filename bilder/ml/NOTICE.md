# Opphav og lisenser – bilder/ml

## Kode

All Python-koden i `bilder/ml` er skrevet for Skjold Bilder. **Ingen kode er kopiert fra Immich** eller andre
prosjekter. Derfor står det ingen «Basert på Immich»-merknad øverst i filene. Hvis kode fra Immich blir tatt inn
senere, skal filen ha denne merknaden øverst, og filen skal føres opp her:

    # Basert på Immich (AGPL-3.0), github.com/immich-app/immich, <fil>@<commit>

Disse delene er laget etter offentlig beskrevne metoder, ikke etter kode:

- Ansiktsjusteringen bruker likhetstransformen til Umeyama (1991). Punktene i ArcFace-malen (112x112) er de
  publiserte referansepunktene fra ArcFace/InsightFace.
- Dekodingen av SCRFD og YOLOX følger hvordan utdataene er beskrevet i artiklene og modellkortene.

Lisensen for `bilder/` står i `bilder/LICENSE` (AGPL-3.0), som serverdelen legger inn.

## Modeller (lastes ned ved kjøring, ligger ikke i git)

| Modell | Kilde | Lisens |
|---|---|---|
| InsightFace `buffalo_l` (SCRFD-10GF + ArcFace R50 WebFace600K) | ONNX-filer fra Immich på Hugging Face, `immich-app/buffalo_l`. De er de samme filene som i InsightFace-pakken. | **Bare ikke-kommersiell bruk.** Koden til InsightFace er MIT. |
| YOLOX-S (Megvii) | GitHub-utgivelsen `Megvii-BaseDetection/YOLOX` 0.1.1rc0 | Apache-2.0 |
| OpenCLIP `xlm-roberta-base-ViT-B-32` (laion5b_s13b_b90k) | ONNX-eksport fra Immich på Hugging Face, `immich-app/XLM-Roberta-Base-ViT-B-32__laion5b_s13b_b90k` | MIT (OpenCLIP og LAION-vektene), XLM-RoBERTa er MIT |

Immich-eksportene på Hugging Face er brukt som nedlastingskilde for modellfilene. Vi bruker ingen Immich-kode.

## Python-pakker

FastAPI og Starlette (MIT), Uvicorn (BSD-3), python-multipart (Apache-2.0), NumPy (BSD-3), Pillow (MIT-CMU),
pillow-heif (BSD-3, bruker libheif LGPL-3.0), tokenizers (Apache-2.0), onnxruntime (MIT), pytest (MIT), httpx (BSD-3).
