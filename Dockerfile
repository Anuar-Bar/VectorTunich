FROM python:3.14-slim-trixie
RUN apt-get update && apt-get install -y --no-install-recommends libexpat1 libgl1 libglib2.0-0t64 libice6 libsm6 libx11-6 libxcb1 libxext6 && rm -rf /var/lib/apt/lists/*
ARG TORCH_INDEX=https://download.pytorch.org/whl/cu130
RUN pip install --no-cache-dir torch==2.14.1 torchvision==0.29.1 --index-url ${TORCH_INDEX}
COPY requirements.txt /
RUN pip install --no-cache-dir -r /requirements.txt
RUN python -c "import hashlib, os, urllib.request as u; os.mkdir('/modelos'); f = '/modelos/sam2.1_b.pt'; u.urlretrieve('https://github.com/ultralytics/assets/releases/download/v8.4.0/sam2.1_b.pt', f); assert hashlib.sha256(open(f, 'rb').read()).hexdigest() == 'f1a9cf2dd69d84bb463b5ad98246d03e2d47a130a9295db0ec967e6cd95e2e47', 'modelo alterado o incompleto'"
COPY app /app
ENV PYTHONUNBUFFERED=1 DATOS=/datos ENTRADA=/entrada MODELO_SAM=/modelos/sam2.1_b.pt YOLO_CONFIG_DIR=/tmp YOLO_AUTOINSTALL=false MPLCONFIGDIR=/tmp XDG_CACHE_HOME=/tmp
WORKDIR /app
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD python -c "import urllib.request as u; u.urlopen('http://127.0.0.1:8000/api/estado', timeout=4)"
CMD ["uvicorn", "servidor:app", "--host", "0.0.0.0", "--port", "8000"]
