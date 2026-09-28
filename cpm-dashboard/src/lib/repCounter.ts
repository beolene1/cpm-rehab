/**
 * 반복 횟수 카운트 (판 각도, 히스테리시스).
 *
 *   bottom ──(바닥 + minRange 이상 올라감)──▶ up ──(이번 왕복 범위의 하위 20%까지 복귀)──▶ bottom, 1회
 *
 * 상한·하한을 고정 각도로 두지 않고 "바닥 대비 얼마나 올라갔나"로 봄
 * → 판 최대각이 45°든 90°든, 가동 범위를 수동으로 바꿔도 그대로 동작.
 * minRange보다 작은 흔들림(WEAK 노이즈 등)은 무시.
 */
const RETURN_RATIO = 0.2

export class RepCounter {
  private rising = false // false = 바닥 근처에서 올라가기를 기다리는 중
  private trough = Infinity
  private peak = -Infinity
  private minRange: number

  constructor(minRange: number) {
    this.minRange = minRange
  }

  reset() {
    this.rising = false
    this.trough = Infinity
    this.peak = -Infinity
  }

  /** 반복 1회가 끝나면 그 회의 최고 각도를, 아니면 null */
  push(deg: number): number | null {
    if (!this.rising) {
      this.trough = Math.min(this.trough, deg)
      if (deg >= this.trough + this.minRange) {
        this.rising = true
        this.peak = deg
      }
      return null
    }
    this.peak = Math.max(this.peak, deg)
    if (deg <= this.trough + (this.peak - this.trough) * RETURN_RATIO) {
      const peak = this.peak
      this.rising = false
      this.trough = deg
      this.peak = -Infinity
      return peak
    }
    return null
  }
}
