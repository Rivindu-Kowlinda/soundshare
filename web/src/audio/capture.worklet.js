// Send contiguous Float32 blocks directly from the audio thread to the decoder worker.
class SoundShareInput extends AudioWorkletProcessor {
  constructor() {
    super()
    this.block = new Float32Array(1024)
    this.position = 0
    this.port.onmessage = (event) => {
      this.decoder = event.data
    }
  }
  process(inputs) {
    const input = inputs[0]?.[0]
    if (!input || !this.decoder) return true
    let offset = 0
    while (offset < input.length) {
      const n = Math.min(input.length - offset, this.block.length - this.position)
      this.block.set(input.subarray(offset, offset + n), this.position)
      offset += n
      this.position += n
      if (this.position === this.block.length) {
        this.decoder.postMessage(this.block, [this.block.buffer])
        this.block = new Float32Array(1024)
        this.position = 0
      }
    }
    return true
  }
}
registerProcessor('soundshare-input', SoundShareInput)
