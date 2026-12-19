type Bytes = Uint8Array<ArrayBuffer>

export function toBase64(bytes: Bytes): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

/** Throws if the text is not base64. */
export const fromBase64 = (data: string): Bytes => Uint8Array.from(atob(data), (c) => c.charCodeAt(0))

export type Encoding = 'deflate' | 'raw'

/** Compressed if the browser can do it and if it helps. */
export async function pack(bytes: Bytes): Promise<{ encoding: Encoding; data: string }> {
  if (typeof CompressionStream !== 'undefined') {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))
    const small = new Uint8Array(await new Response(stream).arrayBuffer())
    if (small.length < bytes.length) return { encoding: 'deflate', data: toBase64(small) }
  }
  return { encoding: 'raw', data: toBase64(bytes) }
}

/** Throws unless the result has exactly `length` bytes. Stops early, so a small file cannot fill the memory. */
export async function unpack(data: string, encoding: Encoding, length: number): Promise<Bytes> {
  const bytes = fromBase64(data)
  if (encoding === 'raw') {
    if (bytes.length !== length) throw new Error('Wrong length')
    return bytes
  }
  const out = new Uint8Array(length)
  let at = 0
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (at + value.length > length) {
      await reader.cancel().catch(() => {})
      throw new Error('Too long')
    }
    out.set(value, at)
    at += value.length
  }
  if (at !== length) throw new Error('Too short')
  return out
}
