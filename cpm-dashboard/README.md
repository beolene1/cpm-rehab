# CPM 재활기구 웹 대시보드 (UI 껍데기 단계)

## 실행
```bash
npm install
npm run dev        # http://localhost:5173 — 오른쪽 아래 "Mock state" 패널로 상태 전환
npm run build && npm run preview   # 발표용 (외부 CDN·웹폰트 없음, 전부 번들)
```
URL로 바로 열기: `?page=dashboard|history|calibration|settings&scenario=normal|mismatch|compensation|sensor_fault|disconnected`

## 구조
```
src/
  types.ts              Packet(원본 패킷) + LiveView(화면용 값) 타입
  config.ts             기본 설정값(목표 횟수, 경고 임계값, 팔 축)
  hooks/
    useLiveData.ts      ★ 실시간 데이터. 지금은 가짜 값 → 나중에 패킷 변환으로 교체
    useSessionHistory.ts  세션 기록. 나중에 IndexedDB로 교체
    useSettings.ts
  lib/                  포맷, 경고 색/문구, 세션 요약, CSV (실데이터에서도 그대로 사용)
  mock/                 가짜 데이터 (실데이터 연결 후 삭제)
  components/           Sidebar, Header(연결 배지), AngleCard, StatCard, StatusBanner, ProgressRing, LineChart(uPlot)
  pages/                Dashboard, History, Calibration, Settings
```

**규칙: 컴포넌트는 패킷을 모른다.** 화면은 `LiveView`만 받고, "패킷 → LiveView" 변환은 `useLiveData` 안에서만 한다.
실데이터로 바꿀 때 `useLiveData`의 반환값 모양만 유지하면 화면 코드는 건드리지 않아도 된다.

## 실데이터로 바꾸는 순서 (추천)
1. `plate.deg`, `arm.deg`, `torso.deg` 세 숫자 (시뮬레이터 WebSocket 연결)
2. `connection` 상태
3. `chart` (최근 30초 버퍼)
4. `alert` / `armAlert` / `torsoAlert`
5. `set` (반복 횟수, 시간, 최대/최소)
6. 영점, 세션 저장(IndexedDB), SerialSource

## 교체할 임시 요소
- `components/Icons.tsx`: 피그마 아이콘 SVG export 후 교체
- `pages/CalibrationPage.tsx`: 몸 그림 PNG export 후 교체
- `config.ts`의 `torsoWarnDeg: 8`: 팀 기준값 확정 후 교체
