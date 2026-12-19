import type { Size, View } from '../domain/grid/mapping'

/** Something that can be zoomed and panned, and that draws itself. Its size is in its own pixels. */
export interface Picture extends Size {
  /** `size` is the visible area, and `ratio` the number of device pixels per screen pixel. */
  draw(ctx: CanvasRenderingContext2D, view: View, size: Size, ratio: number): void
}

export function imagePicture(bitmap: ImageBitmap): Picture {
  return {
    // Read every time: the size of a bitmap becomes 0 when it is closed.
    get width() {
      return bitmap.width
    },
    get height() {
      return bitmap.height
    },
    draw(ctx, view, _size, ratio) {
      // Sharp cells when zoomed in, smooth when zoomed out.
      ctx.imageSmoothingEnabled = view.scale * ratio < 2
      if (bitmap.width > 0) ctx.drawImage(bitmap, view.x, view.y, bitmap.width * view.scale, bitmap.height * view.scale)
    },
  }
}
