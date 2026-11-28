#!/usr/bin/env python3
"""AIGC worker. Code-level integration only; models are not bundled.

Input: --json '{"backend":"...","prompt":"...","seconds":5,"fps":8,...}'
Output: one JSON line {"ok":true,"mp4":"...","backend":"...","frames":N}
Failures are returned as JSON with ok=false and never fabricate a clip.
"""
import argparse, json, os, subprocess, sys, tempfile

def fail(msg):
    print(json.dumps({'ok': False, 'error': msg}, ensure_ascii=False))
    return 1

def export_mp4(frames, out, fps):
    try:
        import imageio_ffmpeg
        from diffusers.utils import export_to_video
    except Exception as exc:
        raise RuntimeError('imageio-ffmpeg/diffusers unavailable: ' + str(exc))
    export_to_video(frames, out, fps=fps, ffmpeg_path=imageio_ffmpeg.get_ffmpeg_exe())
    return out

def run_diffusers_pipe(job, pipe_name, kwargs):
    try:
        import torch  # noqa: F401
    except Exception:
        pass
    try:
        module = __import__('diffusers', fromlist=[pipe_name])
        cls = getattr(module, pipe_name)
    except Exception as exc:
        raise RuntimeError('diffusers pipeline unavailable: ' + str(exc))
    dtype = torch.float32 if job.get('backend') == 'cpu-animatediff' else torch.float16
    pipe = cls.from_pretrained(job['model'], torch_dtype=dtype)
    if job.get('backend') == 'cpu-animatediff':
        pipe.to('cpu')
    else:
        if not torch.cuda.is_available():
            raise RuntimeError('CUDA device required for ' + job['backend'])
        pipe.enable_model_cpu_offload()
    result = pipe(prompt=job['prompt'], negative_prompt=job.get('negative_prompt', 'blurry, jittery'),
                  num_inference_steps=int(job.get('steps', 4)), guidance_scale=float(job.get('guidance', 1.0)),
                  num_frames=int(job['frames']), height=int(job['height']), width=int(job['width']), **kwargs)
    return result.frames[0]

def run_cpu_animatediff(job, out):
    import torch
    from diffusers import AnimateDiffPipeline, EulerDiscreteScheduler, MotionAdapter
    adapter = MotionAdapter.from_pretrained('ByteDance/AnimateDiff-Lightning', torch_dtype=torch.float32)
    pipe = AnimateDiffPipeline.from_pretrained(job.get('model', 'emilianJR/epiCRealism'),
                                               motion_adapter=adapter, torch_dtype=torch.float32)
    pipe.scheduler = EulerDiscreteScheduler.from_config(pipe.scheduler.config,
                                                        timestep_spacing='trailing', beta_schedule='linear')
    pipe.to('cpu')
    frames = pipe(prompt=job['prompt'], negative_prompt='blurry, jittery, distorted',
                  num_inference_steps=4, guidance_scale=1.0, num_frames=int(job['frames']),
                  height=int(job['height']), width=int(job['width'])).frames[0]
    return export_mp4(frames, out, int(job['fps']))

def run_cli(job, out):
    backend = job['backend']
    if backend == 'gpu-wan':
        script = os.environ.get('OPENCUT_WAN_DIR', '')
        cmd = [sys.executable, os.path.join(script, 'generate.py'), '--task', 't2v-1.3B',
               '--size', '%d*%d' % (job['width'], job['height']),
               '--ckpt_dir', job.get('model', ''), '--prompt', job['prompt']]
    elif backend == 'gpu-ltx':
        script = os.environ.get('OPENCUT_LTX_DIR', '')
        cmd = [sys.executable, os.path.join(script, 'inference.py'), '--prompt', job['prompt'],
               '--height', str(job['height']), '--width', str(job['width']),
               '--num_frames', str(job['frames']), '--pipeline_config', job.get('config', 'configs/ltxv-2b-0.9.8-distilled.yaml')]
    else:
        raise RuntimeError('no CLI runner for ' + backend)
    if not script or not os.path.isdir(script):
        raise RuntimeError('backend directory not configured for ' + backend)
    env = dict(os.environ)
    proc = subprocess.run(cmd, cwd=script, env=env, capture_output=True, text=True, timeout=7200)
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr[-2000:] or ('exit ' + str(proc.returncode)))
    raw = os.path.join(script, 'output.mp4')
    if not os.path.exists(raw):
        raise RuntimeError('backend did not produce output.mp4')
    os.replace(raw, out)
    return out

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--json', required=True)
    args = ap.parse_args()
    job = json.loads(args.json)
    out = job.get('output') or os.path.join(tempfile.gettempdir(), 'opencut-aigc.mp4')
    backend = job.get('backend')
    try:
        if backend == 'cpu-animatediff':
            result = run_cpu_animatediff(job, out)
        elif backend == 'gpu-cogvideox':
            frames = run_diffusers_pipe(job, 'CogVideoXPipeline', {})
            result = export_mp4(frames, out, int(job['fps']))
        elif backend == 'gpu-svd':
            if not job.get('image'):
                raise RuntimeError('gpu-svd requires --image')
            from diffusers import StableVideoDiffusionPipeline
            import torch
            pipe = StableVideoDiffusionPipeline.from_pretrained(job.get('model', 'stabilityai/stable-video-diffusion-img2vid'),
                                                                torch_dtype=torch.float16)
            if not torch.cuda.is_available():
                raise RuntimeError('CUDA device required for gpu-svd')
            pipe.to('cuda')
            from PIL import Image
            image = Image.open(job['image']).convert('RGB')
            frames = pipe(image, num_frames=int(job['frames']), decode_chunk_size=8).frames[0]
            result = export_mp4(frames, out, int(job['fps']))
        else:
            result = run_cli(job, out)
    except Exception as exc:
        return fail(str(exc)[:2000])
    print(json.dumps({'ok': True, 'mp4': result, 'backend': backend, 'frames': int(job['frames'])}, ensure_ascii=False))
    return 0

if __name__ == '__main__':
    sys.exit(main())
