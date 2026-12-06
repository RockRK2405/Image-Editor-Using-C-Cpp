import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

interface Props {
  image: ImageData | null;
  className?: string;
  style?: React.CSSProperties;
}

/** A <canvas> that always shows the given ImageData at its native resolution. */
export const ImageDataCanvas = forwardRef<HTMLCanvasElement | null, Props>(function ImageDataCanvas(
  { image, className, style },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useImperativeHandle(ref, () => canvasRef.current as HTMLCanvasElement);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return;
    if (canvas.width !== image.width) canvas.width = image.width;
    if (canvas.height !== image.height) canvas.height = image.height;
    canvas.getContext('2d')?.putImageData(image, 0, 0);
  }, [image]);

  return <canvas ref={canvasRef} className={className} style={style} />;
});
