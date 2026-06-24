// Generate extension icons as PNG data URLs using canvas
export function generateIcon(size: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Background circle with gradient
  const gradient = ctx.createLinearGradient(0, 0, size, size);
  gradient.addColorStop(0, '#4f46e5');
  gradient.addColorStop(1, '#7c3aed');

  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.fillStyle = gradient;
  ctx.fill();

  // Draw reload arrow
  ctx.strokeStyle = 'white';
  ctx.lineWidth = size * 0.08;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.28;

  // Draw circular arc (270 degrees)
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI * 0.5, Math.PI * 1.2);
  ctx.stroke();

  // Arrow head
  const arrowAngle = Math.PI * 1.2;
  const ax = cx + r * Math.cos(arrowAngle);
  const ay = cy + r * Math.sin(arrowAngle);
  const arrowSize = size * 0.12;

  ctx.beginPath();
  ctx.moveTo(ax - arrowSize, ay - arrowSize * 0.3);
  ctx.lineTo(ax, ay);
  ctx.lineTo(ax + arrowSize * 0.3, ay - arrowSize);
  ctx.stroke();

  // Second arc (opposite side)
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI * 0.5, -Math.PI * 0.2, true);
  ctx.stroke();

  // Second arrow head
  const arrowAngle2 = -Math.PI * 0.2;
  const ax2 = cx + r * Math.cos(arrowAngle2);
  const ay2 = cy + r * Math.sin(arrowAngle2);

  ctx.beginPath();
  ctx.moveTo(ax2 + arrowSize, ay2 + arrowSize * 0.3);
  ctx.lineTo(ax2, ay2);
  ctx.lineTo(ax2 - arrowSize * 0.3, ay2 + arrowSize);
  ctx.stroke();

  return canvas.toDataURL('image/png');
}

export function dataURLtoBlob(dataURL: string): Blob {
  const arr = dataURL.split(',');
  const mime = arr[0].match(/:(.*?);/)![1];
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n);
  }
  return new Blob([u8arr], { type: mime });
}
