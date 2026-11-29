# Skjold Bilder ML – CPU (standard)
#
#   docker build -t skjold-bilder-ml bilder/ml
#   docker run -p 3003:3003 -v bilder-ml-cache:/cache skjold-bilder-ml
#
# OpenVINO (Intel CPU/iGPU, ikke testet):
#   docker build --build-arg ORT_PAKKE=onnxruntime-openvino==1.24.1 -t skjold-bilder-ml:openvino bilder/ml
#   og kjør med ML_DEVICE=openvino (og --device /dev/dri for iGPU)
# CUDA: se Dockerfile.cuda.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    MODEL_CACHE=/cache \
    ML_DEVICE=cpu

WORKDIR /app

ARG ORT_PAKKE=""
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
    && if [ -n "$ORT_PAKKE" ]; then pip uninstall -y onnxruntime && pip install --no-cache-dir "$ORT_PAKKE"; fi

COPY skjold_ml ./skjold_ml

# Modellene lastes ned hit første gang. Bruk et volum så de blir liggende.
VOLUME /cache
EXPOSE 3003

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:3003/health', timeout=4).status == 200 else 1)"

# Én arbeider: modellene skal bare ligge én gang i minnet.
CMD ["uvicorn", "skjold_ml.main:app", "--host", "0.0.0.0", "--port", "3003", "--workers", "1"]
