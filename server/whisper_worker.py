import os, sys, json, time, subprocess, re, logging
import numpy as np
from faster_whisper import WhisperModel

# stdout yalnızca JSON mesajları için; loglar stderr'e
try:
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stdin.reconfigure(encoding='utf-8')
except Exception:
    pass
logging.basicConfig(stream=sys.stderr, level=logging.WARNING)

MODEL_NAME = os.environ.get('WHISPER_MODEL', 'medium')
DEVICE = os.environ.get('WHISPER_DEVICE', 'cpu')
COMPUTE = os.environ.get('WHISPER_COMPUTE', 'int8')
THREADS = int(os.environ.get('WHISPER_THREADS', '8') or '8')

PROMPT = (
    'KlinikRehber. Hasta anamnezi: ateş, öksürük, balgam, nefes darlığı, göğüs ağrısı, '
    'baş ağrısı, karın ağrısı, bulantı, kusma, ishal, kabızlık, halsizlik, bayılma, '
    'hipertansiyon, diyabet, KOAH, astım, kalp yetmezliği, alerji, penisilin alerjisi. '
    'Vital bulgular: tansiyon, nabız, solunum sayısı, oksijen satürasyonu SpO2. '
    'Laboratuvar: CRP, lökosit, hemoglobin, hematokrit, trombosit, kreatinin, üre, sodyum, potasyum, '
    'laktat, troponin, D-dimer, HbA1c, sedimantasyon. İlaçlar: parasetamol, ibuprofen, amoksisilin, '
    'klavulanik asit, seftriakson, azitromisin, metronidazol, ondansetron, Gargarex.'
)

def send(obj):
    print(json.dumps(obj, ensure_ascii=False), flush=True)

try:
    t0 = time.time()
    model = WhisperModel(MODEL_NAME, device=DEVICE, compute_type=COMPUTE, cpu_threads=THREADS)
    send({'ready': True, 'model': MODEL_NAME, 'loadMs': round((time.time() - t0) * 1000)})
except Exception as e:
    send({'ready': False, 'error': str(e)[:400]})
    sys.exit(1)

for raw_line in sys.stdin:
    line = raw_line.strip()
    if not line:
        continue
    job_id = None
    try:
        job = json.loads(line)
        job_id = job.get('id')
        path = job.get('path')
        lang = (job.get('language') or os.environ.get('WHISPER_LANGUAGE', 'tr') or 'tr').strip()[:8]
        if not path or not os.path.isfile(path):
            raise RuntimeError('Ses dosyası bulunamadı.')
        t0 = time.time()
        proc = subprocess.run(
            ['ffmpeg', '-v', 'error', '-i', path, '-vn', '-ar', '16000', '-ac', '1', '-f', 'f32le', '-'],
            capture_output=True, timeout=50
        )
        if proc.returncode != 0 or len(proc.stdout) < 640:
            raise RuntimeError('Ses dönüştürülemedi veya kayıt çok kısa.')
        audio = np.frombuffer(proc.stdout, dtype=np.float32).copy()
        # Aşırı uzun kayıtları 60 sn ile sınırla (istemci zaten sınırlıyor)
        if len(audio) > 60 * 16000:
            audio = audio[:60 * 16000]
        segments, info = model.transcribe(
            audio,
            language=lang,
            beam_size=1,
            vad_filter=False,
            condition_on_previous_text=False,
            initial_prompt=PROMPT if lang == 'tr' else None,
        )
        text = ' '.join((s.text or '').strip() for s in segments)
        text = re.sub(r'\s+', ' ', text).strip()
        send({
            'id': job_id, 'ok': True, 'text': text,
            'language': getattr(info, 'language', lang) or lang,
            'duration': round(len(audio) / 16000, 2),
            'ms': round((time.time() - t0) * 1000)
        })
    except Exception as e:
        send({'id': job_id, 'ok': False, 'error': str(e)[:320]})
