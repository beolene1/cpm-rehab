# cpm-dashboard

CPM 재활기구 웹 대시보드입니다. ESP32(실기기) 또는 `signal_generator`(시뮬레이터)에서 50Hz 센서 패킷을 받아, 실시간 각도와 자세 경고, 운동 기록을 보여줍니다.

## 실행

```bash
npm install
npm run dev                      # http://localhost:5173
npm run build && npm run preview # 발표용 (외부 CDN·웹폰트 없이 전부 번들)
```

- **실기기**: Chrome/Edge에서 Connect를 누르고 ESP32 포트를 고릅니다 (Web Serial). Safari는 지원하지 않습니다.
- **시뮬레이터**: 설정에서 소스를 시뮬레이터로 바꾸면 `ws://127.0.0.1:8765`에 연결합니다. 먼저 `../signal_generator`를 실행하세요.
- `?page=dashboard|history|calibration|settings`로 특정 페이지를 바로 열 수 있습니다 (스크린샷, 발표 리허설용).

## 구조

```
src/
  types.ts            패킷, 화면 값, 세션 기록 타입
  config.ts           기본 설정과 판정 기준값
  lib/
    source.ts           데이터 소스: SerialSource(실기기) / WebSocketSource(시뮬레이터)
    angles.ts           패킷 → 각도. 기준 자세 대비 중력 방향 변화로 계산, 영점 저장
    judge.ts            자세 판정 (sensor_fault > upper_arm > mismatch > compensation > normal)
    repCounter.ts       반복 횟수
    recorder.ts         세트·반복·경고·원본 기록 생성 (React와 무관한 순수 클래스)
    sessionStore.ts     세션 저장 (IndexedDB)
    csv.ts              반복·경고·원본 CSV 내보내기
    chartBuffer.ts, sessionStats.ts, alerts.ts, format.ts
  hooks/
    useLiveData.ts      패킷 → 화면 값(LiveView) 변환. 화면과 데이터의 유일한 연결점
    useSettings.ts      설정 (localStorage에 저장)
    useSessionHistory.ts
  components/         Sidebar, Header, 각도·상태 카드, StatusBanner, ProgressRing, LineChart(uPlot)
  pages/              Dashboard, History, Calibration(영점), Settings
tools/                ESP32 원시값 녹화 펌웨어 + 녹화기 (tools/README.md)
```

**규칙: 컴포넌트는 패킷 형식을 모릅니다.** 화면은 `LiveView`만 받고, 패킷을 화면 값으로 바꾸는 일은 `useLiveData` 안에서만 합니다. 그래서 데이터 소스를 바꿔도 화면 코드는 건드리지 않습니다.

## 판정 기준 (`config.ts`)

| 항목 | 값 | 비고 |
|---|---|---|
| 하완–판 차이 | 10°, 1초 | 2026-10-01 실기기 테스트 후 15°/1.5초에서 조정 |
| 상완 움직임 | 15°, 1초 | 실기기 연동 때 추가 |
| 몸통 기울기 | 8°, 0.8초 | 2026-10-01 실기기 테스트 후 조정 |
| 반복 인정 최소 범위 | 10° | 이보다 작은 움직임은 반복으로 세지 않음 |

모두 임시값이라 실측으로 계속 조정합니다. 근거는 `lib/judge.ts` 주석에 있습니다.
