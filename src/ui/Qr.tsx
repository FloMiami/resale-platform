// QR show and scan, entirely on the device (spec AC-11). No network, no innerHTML.
import { useEffect, useRef, useState } from 'preact/hooks';
import qrcode from 'qrcode-generator';
import jsQR from 'jsqr';

export function drawQr(canvas: HTMLCanvasElement, text: string) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const scale = 8, quiet = 4;
  const size = (n + quiet * 2) * scale;
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, size, size);
  g.fillStyle = '#000000';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
}

export function QrCanvas(p: { text: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (ref.current) drawQr(ref.current, p.text); }, [p.text]);
  return <canvas ref={ref} class="qr" data-testid="qr-canvas" aria-label="QR code of your link" />;
}

export function decodeImageData(img: ImageData): string | null {
  const r = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
  return r ? r.data : null;
}

async function decodeFile(f: File): Promise<string | null> {
  const bmp = await createImageBitmap(f);
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0);
  return decodeImageData(g.getImageData(0, 0, c.width, c.height));
}

/** Camera scan with a photo fallback. Calls onText once with whatever the code contains. */
export function Scanner(p: { onText: (t: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let stream: MediaStream | null = null;
    let stop = false;
    const c = document.createElement('canvas');
    const g = c.getContext('2d', { willReadFrequently: true })!;
    const loop = () => {
      if (stop) return;
      const v = video.current;
      if (v && v.readyState >= 2 && v.videoWidth) {
        c.width = v.videoWidth;
        c.height = v.videoHeight;
        g.drawImage(v, 0, 0);
        const t = decodeImageData(g.getImageData(0, 0, c.width, c.height));
        if (t) { stop = true; p.onText(t); return; }
      }
      requestAnimationFrame(loop);
    };
    if (navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then((s) => {
        stream = s;
        if (video.current) { video.current.srcObject = s; void video.current.play(); }
        requestAnimationFrame(loop);
      }).catch(() => setErr('Camera not available. Choose a photo of the QR code instead.'));
    } else setErr('Camera not available. Choose a photo of the QR code instead.');
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return (
    <div class="card stack" data-testid="scanner">
      <video ref={video} class="scan" playsInline muted />
      {err && <p class="muted">{err}</p>}
      <label class="btn">
        Choose a photo
        <input type="file" accept="image/*" class="hidden" data-testid="qr-file" onChange={async (e) => {
          const f = (e.target as HTMLInputElement).files?.[0];
          if (!f) return;
          const t = await decodeFile(f).catch(() => null);
          if (t) p.onText(t); else setErr('No QR code found in that photo.');
        }} />
      </label>
      <button onClick={p.onClose}>Cancel</button>
    </div>
  );
}
