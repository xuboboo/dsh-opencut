// Declarative AIGC backend contracts. No model is bundled and nothing runs here
// unless the operator supplies a backend and (for GPU backends) a GPU host.
export const BACKENDS = {
  'cpu-animatediff': {
    label: 'AnimateDiff-Lightning 4-step + SD 1.5 (CPU)',
    codeLicense: 'Apache-2.0 (motion module) / OpenRAIL-M (SD checkpoints)',
    minVramGb: 0, cpu: true, practical: 'low-res short loops only',
    command: 'python', args: ['aigc/worker.py', '--json'],
  },
  'gpu-cogvideox': {
    label: 'CogVideoX-2B (diffusers)',
    codeLicense: 'Apache-2.0',
    minVramGb: 4, cpu: false, practical: 'about 90s/6s clip on A100',
    command: 'python', args: ['aigc/worker.py', '--json'],
  },
  'gpu-wan': {
    label: 'Wan2.1 T2V 1.3B',
    codeLicense: 'Apache-2.0',
    minVramGb: 8, cpu: false, practical: 'about 4min/5s 480p on RTX 4090',
    command: 'python', args: ['aigc/worker.py', '--json'],
  },
  'gpu-ltx': {
    label: 'LTX-Video 2B distilled',
    codeLicense: 'custom Open Weights License',
    minVramGb: 8, cpu: false, practical: 'fast on H100-class GPU',
    command: 'python', args: ['aigc/worker.py', '--json'],
  },
  'gpu-svd': {
    label: 'Stable Video Diffusion img2vid',
    codeLicense: 'Stability AI Community License (non-commercial limits)',
    minVramGb: 8, cpu: false, practical: 'image-to-video only',
    command: 'python', args: ['aigc/worker.py', '--json'],
  },
};

export function planGeneration(input = {}) {
  const id = String(input.backend || 'cpu-animatediff');
  const backend = BACKENDS[id];
  if (!backend) throw new Error('unknown backend: ' + id);
  const prompt = String(input.prompt || '').trim();
  if (!prompt) throw new Error('prompt is required');
  const seconds = Number(input.seconds || 5);
  const fps = Number(input.fps || 8);
  if (!(seconds >= 1 && seconds <= 30)) throw new Error('seconds must be 1..30');
  if (!(fps >= 4 && fps <= 30)) throw new Error('fps must be 4..30');
  const width = Number(input.width || 576), height = Number(input.height || 320);
  if (!(width > 0 && height > 0)) throw new Error('width/height must be positive');
  const frames = Math.round(seconds * fps);
  if (frames > 240) throw new Error('frames exceed 240; shorten seconds or fps');
  if (input.image && id !== 'gpu-svd' && id !== 'cpu-animatediff') {
    throw new Error('image conditioning is not supported by this backend');
  }
  return {
    ok: true, backend: id, label: backend.label, license: backend.codeLicense,
    min_vram_gb: backend.minVramGb, cpu: backend.cpu, frames, fps, width, height,
    command: backend.command, args: [...backend.args],
    warnings: backend.cpu
      ? ['CPU path produces low-resolution short loops; not a substitute for cinematic generation.']
      : ['GPU backend: will fail clearly if no CUDA device is available; no silent fallback.'],
  };
}
