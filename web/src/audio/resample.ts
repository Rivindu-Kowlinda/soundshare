// Keep the fractional sample position between blocks. The audible carrier band
// is well inside the passband at ordinary desktop capture rates (44.1/48 kHz).
export class PcmResampler {
  private next = 0
  private previous = 0
  private readonly step: number
  constructor(inputRate: number, outputRate: number) {
    this.step = inputRate / outputRate
  }
  convert(input: Float32Array) {
    if (!input.length || this.step === 1) return input
    const output = new Float32Array(Math.ceil((input.length + 1) / this.step))
    let count = 0
    while (this.next < input.length - 1) {
      const i = Math.floor(this.next)
      const a = i < 0 ? this.previous : input[i]
      output[count++] = a + (input[i + 1] - a) * (this.next - i)
      this.next += this.step
    }
    this.next -= input.length
    this.previous = input[input.length - 1]
    return output.subarray(0, count)
  }
}
