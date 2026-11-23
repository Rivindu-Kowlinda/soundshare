declare module 'ggwave' {
  interface EnumValue {
    readonly value: number
  }
  interface Parameters {
    payloadLength: number
    sampleRateInp: number
    sampleRateOut: number
    sampleRate: number
    samplesPerFrame: number
    soundMarkerThreshold: number
    sampleFormatInp: EnumValue
    sampleFormatOut: EnumValue
    operatingMode: number
  }
  export interface Ggwave {
    ProtocolId: Record<string, EnumValue>
    SampleFormat: Record<string, EnumValue>
    GGWAVE_OPERATING_MODE_RX: number
    GGWAVE_OPERATING_MODE_TX: number
    getDefaultParameters(): Parameters
    init(params: Parameters): number
    free(handle: number): void
    disableLog(): void
    rxToggleProtocol(id: EnumValue, enabled: number): void
    encode(handle: number, data: Uint8Array, protocol: EnumValue, volume: number): Int8Array
    decode(handle: number, pcm: Uint8Array): Int8Array
  }
  export default function factory(options?: { print?: (message: string) => void }): Promise<Ggwave>
}
