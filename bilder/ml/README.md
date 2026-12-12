# Skjold Bilder ML

Maskinlæringstjenesten til Skjold Bilder. Den finner ansikter, ting og stikkord i bilder, og lager innebygginger
for smart søk. Tjenesten er intern: bare `bilder/server` snakker med den. I Docker-imaget `skjold/bilder` kjører den i
samme container som serveren, på `http://127.0.0.1:3003` (se `bilder/Dockerfile`). `Dockerfile` og `Dockerfile.cuda`
her bygger den som egen container, slik det gamle oppsettet var.

Python 3.12, FastAPI og onnxruntime. Kjører på CPU som standard. CUDA og OpenVINO kan velges.

## Kom i gang

```bash
cd bilder/ml
pip install -r requirements.txt
pytest                                  # rask, uten nedlasting
MODEL_CACHE=./cache uvicorn skjold_ml.main:app --port 3003
```

Med Docker:

```bash
docker build -t skjold-bilder-ml bilder/ml
docker run -p 3003:3003 -v bilder-ml-cache:/cache skjold-bilder-ml
```

Modellene lastes ned første gang de trengs. Vil du hente dem på forhånd, for eksempel før maskinen skal stå uten nett:

```bash
MODEL_CACHE=./cache python -m skjold_ml.hent            # alle tre
MODEL_CACHE=./cache python -m skjold_ml.hent faces clip # bare noen
```

## Endepunkter

Bildene sendes som multipart, i feltet `image`. Feltet `file` godtas også. Formatene som støttes er JPEG, PNG, WebP,
HEIC/HEIF og AVIF. EXIF-orienteringen brukes, så bildet står riktig vei før analysen. Alle bokser er
`[x1, y1, x2, y2]`, normalisert til 0–1 i forhold til det oppreiste bildet.

| Endepunkt | Svar |
|---|---|
| `POST /faces` | `{faces:[{box, score, landmarks, embedding}], width, height}` |
| `POST /objects` | `{objects:[{label_en, label, score, box}], width, height}` |
| `POST /clip/image` | `{embedding, dim}` |
| `POST /clip/text` med JSON `{text}` | `{embedding, dim}` |
| `POST /clip/labels` | `{embedding, dim, labels:[{label, score, similarity}]}` |
| `GET /health` | `{ok, version, device, models:{faces, objects, clip}, loaded:{…}, status:{…}, clip_dim}` |

Detaljer:

- **`/faces`**: `embedding` har 512 tall og er L2-normalisert, så cosinuslikhet er det samme som prikkproduktet.
  `landmarks` er de fem punktene (venstre øye, høyre øye, nese, venstre og høyre munnvik), normalisert til 0–1.
  Ansiktet justeres etter disse punktene før innebyggingen, slik ArcFace krever. Spørreparameter: `min_score`
  (standard `FACE_MIN_SCORE`).
- **`/objects`**: Gjelder de 80 COCO-klassene. `label` er det norske navnet (se `skjold_ml/coco.py`), og `label_en`
  er det engelske. Overlappende bokser av samme klasse slås sammen med NMS. Spørreparametere: `min_score` og `iou`.
- **`/clip/*`**: Bilde- og tekstinnebyggingene ligger i samme rom, har **512 dimensjoner** og er L2-normalisert.
  Tekstmodellen er flerspråklig, så «hund på stranden» virker. Merk at likheten mellom bilde og tekst er lav i
  absolutt verdi, typisk 0,15–0,30 for et godt treff. Sorter derfor etter likhet, og ikke bruk en fast terskel.
- **`/clip/labels`**: Gir forslag til stikkord. Bildet sammenlignes zero-shot med en norsk liste over scener og ting
  (`skjold_ml/stikkord.py`): strand, fjell, snø, solnedgang, hund, katt, mat, bursdag, kontor, båt og mange flere.
  `score` er en softmax over hele listen (0–1, summerer til 1), og `similarity` er cosinuslikheten. Spørreparametere:
  `top_k` (standard 5) og `min_score` (standard 0,05).
- **Feil**:
  - `400`: bildet mangler eller er ugyldig, eller teksten er tom.
  - `413`: bildet er for stort.
  - `422`: JSON-en har feil form.
  - `503`: modellen kunne ikke lastes ned eller åpnes. Feilen står i `detail`.

## Modeller

| Del | Standardmodell | Lisens | Dimensjon | Nedlasting | Kilde |
|---|---|---|---|---|---|
| Ansikter | InsightFace **buffalo_l**: SCRFD-10GF (deteksjon og fem punkter) og ArcFace ResNet50, trent på WebFace600K | **Bare ikke-kommersiell bruk** | 512 | 191 MB (17 + 174) | `huggingface.co/immich-app/buffalo_l` |
| Objekter | **YOLOX-S** (Megvii), COCO, 640×640 | Apache-2.0 | – | 36 MB | GitHub-utgivelsen `Megvii-BaseDetection/YOLOX` 0.1.1rc0 |
| CLIP | OpenCLIP **xlm-roberta-base-ViT-B-32** (laion5b_s13b_b90k): bildedelen er ViT-B/32 og tekstdelen XLM-RoBERTa base, flerspråklig | MIT | 512 | 1,48 GB (352 MB bilde, 1,11 GB tekst) | `huggingface.co/immich-app/XLM-Roberta-Base-ViT-B-32__laion5b_s13b_b90k` |

Alle filene er låst til en bestemt versjon: Hugging Face-commit eller GitHub-utgivelse. De sjekkes mot SHA-256 før
de tas i bruk. Se `skjold_ml/modeller.py`. En fil som er halvt nedlastet eller ødelagt, lastes ned på nytt.

Andre modeller som kan velges med miljøvariabler:

- `FACE_MODEL=buffalo_s`: mindre og raskere, men dårligere. 16 MB. Samme lisens som buffalo_l.
- `OBJECT_MODEL=yolox_tiny` (20 MB, 416×416) eller `yolox_m` (101 MB). Begge er Apache-2.0.
- `CLIP_MODEL=ViT-B-32__openai`: OpenAI CLIP, MIT, 512-d. **Bare engelsk.** Denne er ikke testet med de ekte
  modellfilene.

Bytter du CLIP-modell, må alle bildeinnebyggingene lages på nytt, fordi de ulike modellene ikke deler rom.

### Om lisensene

- **buffalo_l** fra InsightFace kan bare brukes ikke-kommersielt: til forskning og privat bruk. Det passer for et
  privat bildebibliotek hjemme, og det er det samme Immich bruker. Skal Skjold Bilder selges eller brukes
  kommersielt, trengs en lisens fra InsightFace, eller en annen ansiktsmodell.
- **YOLOX** ble valgt i stedet for Ultralytics YOLOv8/11, fordi de er AGPL-3.0. Koden forstår også utdata i YOLOv5- og
  YOLOv8-format (`skjold_ml/objekter.py`), hvis en annen modell med passende lisens skal brukes.
- **CLIP**: Vektene fra OpenCLIP og LAION er MIT. Treningsdataene, LAION-5B, er hentet fra nettet.

Se også `NOTICE.md`.

## Miljøvariabler

| Variabel | Standard | Hva |
|---|---|---|
| `MODEL_CACHE` | `/cache` | Hvor modellene lagres. Monter et volum her. |
| `ML_DEVICE` | `cpu` | `cpu`, `cuda` eller `openvino`. Mangler det som er valgt, brukes CPU. `/health` viser hva som faktisk brukes. |
| `FACE_MODEL` | `buffalo_l` | `buffalo_l` eller `buffalo_s` |
| `OBJECT_MODEL` | `yolox_s` | `yolox_s`, `yolox_tiny` eller `yolox_m` |
| `CLIP_MODEL` | `XLM-Roberta-Base-ViT-B-32__laion5b_s13b_b90k` | eller `ViT-B-32__openai` |
| `FACE_MIN_SCORE` | `0.7` | Laveste score for et ansikt |
| `FACE_NMS_IOU` | `0.4` | NMS-terskel for ansikter |
| `OBJECT_MIN_SCORE` | `0.35` | Laveste score for et objekt |
| `OBJECT_NMS_IOU` | `0.45` | NMS-terskel for objekter. Lavere verdi slår sammen flere bokser. |
| `LABEL_TOP_K` | `5` | Antall stikkord fra `/clip/labels` |
| `LABEL_MIN_SCORE` | `0.05` | Laveste score for et stikkord |
| `ML_THREADS` | `0` | Tråder per modell i onnxruntime. 0 betyr at onnxruntime velger selv. |
| `ML_PRELOAD` | `false` | Last alle modellene ved oppstart i stedet for ved første forespørsel |
| `ML_MAX_UPLOAD_MB` | `100` | Største bildefil |
| `HF_ENDPOINT` | `https://huggingface.co` | Adresse til Hugging Face, eller et speil |

Nedlastingen respekterer `HTTPS_PROXY` og `SSL_CERT_FILE`.

## Minne og ytelse

- Modellene **lastes lat**: hver modell lastes første gang den trengs, og blir så liggende i minnet.
- Det kjører **én forespørsel om gangen per modell**. De andre venter i kø (en lås per modell). Ansikter, objekter og
  CLIP kan likevel kjøre samtidig. Kjør med **én** Uvicorn-arbeider, som Dockerfile gjør, så modellene bare ligger
  én gang i minnet.
- Første kall til `/clip/labels` regner ut tekstinnebyggingene for alle stikkordene. Det tar 2–3 sekunder. Etterpå
  ligger de i minnet.

Dette ble målt på CPU, med 4 kjerner og onnxruntime 1.32:

| | Tid per bilde | Minne (RSS, samlet) |
|---|---|---|
| Tomt (ingen modeller lastet) | – | ~95 MB |
| `/faces` (buffalo_l, bilde på 2687×3356, ett ansikt) | ~320 ms | ~490 MB |
| `/objects` (YOLOX-S) | ~180 ms | ~490 MB |
| `/clip/image` | ~160 ms | – |
| `/clip/text` | ~85 ms | – |
| Alle tre modellene lastet | – | **~2,2 GB** |

Tidene gjelder hele kallet, også dekoding av JPEG. Det meste av minnet går til CLIP-tekstmodellen (1,1 GB). Har
maskinen lite minne, gir `CLIP_MODEL=ViT-B-32__openai` mindre minnebruk, men bare engelsk søk.

### GPU

- **CUDA:** bruk `Dockerfile.cuda`. Den har onnxruntime-gpu med CUDA 13 og cuDNN 9 fra PyPI. Verten trenger en
  NVIDIA-driver r580 eller nyere og NVIDIA Container Toolkit. Start med `--gpus all`.
- **OpenVINO:** bygg med `--build-arg ORT_PAKKE=onnxruntime-openvino==1.24.1` og sett `ML_DEVICE=openvino`.

Ingen av GPU-variantene er testet ennå.

## Tester

```bash
pytest                                   # API-formen med falske modeller, justering, NMS, normalisering,
                                         # SCRFD-/YOLOX-dekoding, bildeformater, nedlasting med SHA-256
ML_EKTE_TESTER=1 MODEL_CACHE=./cache pytest -m ekte   # røyktester med ekte modeller og bilder
```

Røyktestene laster ned modellene (ca. 1,7 GB) og fire bilder fra Wikimedia Commons:

- To offisielle portretter fra Det hvite hus, som er i offentlig eie.
- Et bilde av en hund og et av en katt, begge CC BY-SA 3.0.

Røyktestene sjekker at:

- samme person, speilvendt og skalert, gir cosinus over 0,7, og en annen person under 0,4;
- hunden og katten blir funnet med riktig norsk navn;
- norsk tekst treffer riktig bilde;
- stikkordet «hund» eller «katt» kommer øverst.

## Filer

```
skjold_ml/main.py        HTTP-endepunktene
skjold_ml/ansikter.py    SCRFD-dekoding, justering (Umeyama), ArcFace
skjold_ml/objekter.py    YOLOX/YOLOv5/YOLOv8-dekoding, letterbox
skjold_ml/clip.py        CLIP-forbehandling, tokenisering, stikkord
skjold_ml/coco.py        COCO-klassene på norsk
skjold_ml/stikkord.py    Norske stikkord for zero-shot
skjold_ml/modeller.py    Modellregisteret (kilde, versjon, SHA-256, lisens)
skjold_ml/nedlasting.py  Nedlasting til MODEL_CACHE med SHA-256-sjekk
skjold_ml/kjoring.py     onnxruntime-økter, ML_DEVICE, lat lasting og lås
skjold_ml/bilde.py       Bildelesing (HEIC via pillow-heif), EXIF-orientering
```
