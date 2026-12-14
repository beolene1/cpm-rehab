<p align="center">
  <img src="docs/assets/banner.png" alt="운동 범위 조절형 팔 재활 운동기구 · Team 회복각" width="100%">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/ESP32-FF0095?style=flat-square&logo=espressif&logoColor=white" alt="ESP32">
  <img src="https://img.shields.io/badge/AS5600-FF0095?style=flat-square" alt="AS5600">
  <img src="https://img.shields.io/badge/BNO085_IMU-FF0095?style=flat-square" alt="BNO085 IMU">
  <img src="https://img.shields.io/badge/React-111111?style=flat-square&logo=react&logoColor=FF0095" alt="React">
  <img src="https://img.shields.io/badge/TypeScript-111111?style=flat-square&logo=typescript&logoColor=FF0095" alt="TypeScript">
  <img src="https://img.shields.io/badge/Vite-111111?style=flat-square&logo=vite&logoColor=FF0095" alt="Vite">
  <img src="https://img.shields.io/badge/Python-111111?style=flat-square&logo=python&logoColor=FF0095" alt="Python">
</p>

어깨 수술 후 팔걸이 고정 기간에, 환자가 **힘을 쓰지 않고도 처방된 각도 안에서 팔을 자동으로 반복 운동**할 수 있게 하는 재활 기구입니다.
기구에 센서와 ESP32를 붙여 **잘못된 보상 동작을 실시간으로 감지**하고, 운동 기록을 웹 대시보드로 보여줍니다.

이 저장소에는 기구의 **소프트웨어**가 들어 있습니다: 웹 대시보드, 하드웨어 없이 개발하기 위한 신호 생성기, 실측 데이터 녹화 도구.

<p align="center">
  <img src="docs/assets/demo.gif" alt="대시보드 시연: 캘리브레이션, 정상 운동, 센서 오류와 보상 동작 경고, 세션 결과" width="100%">
  <br><sub>캘리브레이션 → 정상 운동 → 센서 오류 · 보상 동작 경고 → 세션 결과 (3배속) · <a href="docs/demo.mp4">전체 시연 영상 (3분)</a></sub>
</p>

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/assets/device.jpg" alt="재활 운동기구 시제품" width="100%"></td>
    <td width="50%" align="center"><img src="docs/assets/sensors.jpg" alt="상완·하완에 IMU 센서를 착용한 모습" width="100%"></td>
  </tr>
  <tr>
    <td align="center"><sub>시제품. 받침판이 그리는 호가 곧 환자의 관절 가동 범위(ROM)</sub></td>
    <td align="center"><sub>팔에 IMU를 착용해 판과 팔의 움직임을 함께 측정</sub></td>
  </tr>
</table>

<br>

<img src="docs/assets/h-background.svg" alt="Background" width="100%">

- 수술 후 관절이 굳지 않으려면 **회복 단계별 처방 각도**에 맞춘 반복 운동이 필요합니다. 그런데 환자가 스스로 팔을 들기는 어렵습니다.
- 기존 기구는 **사용자별 가동 범위(ROM)를 세밀하게 조절**하기 어렵습니다.
- 통증이나 근력 부족 때문에 **몸통을 기울이거나 어깨를 쓰는 보상 동작**이 생겨도, 실시간으로 알아차리기 어렵습니다. 이런 동작은 재부상 위험으로 이어집니다.

> **왜 각도를 옮길 수 있어야 하는가?**
>
> 수술 후 재활은 정해진 각도까지만 움직이도록 처방됩니다. 허용 범위는 환자마다 다르고, 회복이 진행되면서 주 단위로 넓어집니다.
> 기구가 한 가지 범위로만 움직이면 회복 단계를 따라갈 수 없습니다.

<br>

<img src="docs/assets/h-hardware.svg" alt="Key Technology" width="100%">

| | 구성 | 내용 |
|:-:|---|---|
| **1** | **센서 기반 왕복 구동** | 상단 **Hall 센서 + 자석**, 하단 **리밋 스위치**의 도달 신호로 UP ↔ DOWN 상태를 전환해 반복 왕복 운동 |
| **2** | **H-Bridge 양방향 구동** | **TA8050P** 모터 드라이버로 DC 모터 전압 극성을 바꿔 재활판 상승·하강 |
| **3** | **연속 ROM 조절** | Hall 센서 패널을 호를 따라 옮기면 상한 각도가 그대로 바뀜 (현재 설계 **0~45°**). 기계식 리밋 스위치와 달리 재고정이 필요 없고 접점이 마모되지 않음 |
| **4** | **다중 센서 계측** | 재활판 **AS5600** 자기식 각도 센서, 하완·상완·몸통 **IMU** |
| **5** | **ESP32 실시간 처리** | 50Hz로 수집해 JSON 패킷으로 전송 (USB 시리얼 / Wi-Fi) |

전원을 완전히 끊는 독립 on/off 스위치와, 구동을 즉시 멈추는 리셋 스위치를 따로 두었습니다.

<p align="center"><img src="docs/assets/block-diagram.jpg" alt="시스템 제어 구조 블록도" width="100%"></p>

```mermaid
flowchart LR
  PL[재활판] -- AS5600 --> ESP((ESP32))
  FA[하완 IMU] --> ESP
  UA[상완 IMU] --> ESP
  TO[몸통 IMU] --> ESP
  ESP -- "JSON 50Hz<br/>USB 시리얼 / WebSocket" --> WEB[cpm-dashboard]
  SG[signal_generator<br/>가짜 ESP32] -. 개발용 .-> WEB

  classDef pink fill:#FF0095,stroke:#FF0095,color:#ffffff,font-weight:bold
  classDef sensor fill:#ffffff,stroke:#FF0095,stroke-width:2px,color:#111111
  classDef app fill:#111111,stroke:#111111,color:#ffffff
  classDef dev fill:#ffffff,stroke:#9a9a9a,stroke-dasharray:4 4,color:#6b6b6b
  class ESP pink
  class PL,FA,UA,TO sensor
  class WEB app
  class SG dev
```

<br>

<img src="docs/assets/h-detection.svg" alt="Posture Detection" width="100%">

IMU 각도는 오일러각이 아니라 **기준 자세 때의 중력 방향과 지금 중력 방향 사이의 각도**로 계산합니다 ([`angles.ts`](cpm-dashboard/src/lib/angles.ts)).

- 센서를 어느 방향으로 붙여도(뒤집거나 돌려도) 같은 값이 나와서, 축 선택이나 부호 설정이 필요 없습니다.
- BNO085 오일러 pitch가 ±90° 근처에서 흔들리는 문제를 피합니다.
- 가속도를 약 0.1초 지수평활해서 중력 방향을 구합니다. CPM은 천천히 움직여서 운동 가속도가 작습니다.

경고 우선순위는 위에서부터입니다 ([`judge.ts`](cpm-dashboard/src/lib/judge.ts)).

| 판정 | 의미 | 기준 |
|---|---|---|
| `sensor_fault` | 센서 값 없음 | 판·하완·상완·몸통 중 하나라도 `NA` |
| `upper_arm` | 상완이 움직임 = **어깨를 씀**. 이 환자군에서 가장 중요한 안전 경고 | 상완 움직임 **≥ 15°**, 1초 이상 |
| `mismatch` | 하완이 판을 안 따라감 (통증으로 버팀 / 스스로 듦 / 팔이 뜸) | \|판 − 하완\| **≥ 10°**, 1초 이상 |
| `compensation` | 몸통 보상 동작 (젖힘·기울임·숙임) | 몸통 기울기 **≥ 8°**, 0.8초 이상 |
| `normal` | 정상 | – |

> **기준값은 실기기 테스트로 조정했습니다.**
>
> 처음에는 문헌값을 근거로 잡았습니다 (팔 IMU 오차 약 9~17°, 정상인도 과제 중 몸통이 약 6°±3° 흔들림).
> 실물에 붙여 보니 너무 둔해서 하완 15°/1.5초는 **10°/1초**로, 몸통 10°/1초는 **8°/0.8초**로 낮췄고, **상완 움직임 판정**을 새로 추가했습니다.
> 변경 내역은 커밋 기록에 그대로 남아 있습니다.

<br>

<img src="docs/assets/h-repo.svg" alt="Repository" width="100%">

```
cpm-dashboard/          React + TypeScript + Vite 웹 대시보드
├─ src/lib/judge.ts       자세 판정기
├─ src/lib/source.ts      데이터 소스: USB 시리얼(실기기) / WebSocket(시뮬레이터)
├─ src/hooks/             실시간 데이터 → 화면 값 변환, 설정, 세션 기록
├─ src/pages/             대시보드 · 기록 · 캘리브레이션(영점) · 설정
└─ tools/                 ESP32 원시값 녹화 펌웨어 + 녹화기
signal_generator/       ESP32를 대신하는 가짜 센서 서버 + 시나리오 메이커
docs/                   경진대회 포스터, 회로 제작 가이드
```

| 모듈 | 하는 일 |
|---|---|
| **cpm-dashboard** | 실시간 각도 카드, 최근 30초 그래프, 반복 횟수·운동 시간·최대/최소 각도, 경고 배너, 세션 기록과 CSV 내보내기. 화면은 패킷 형식을 모르고 화면용 값만 받아서, 데이터 소스가 시뮬레이터에서 실기기로 바뀌어도 화면 코드는 그대로입니다. |
| **signal_generator** | 하드웨어가 완성되기 전에 웹을 개발하려고 만든 **가짜 ESP32**. 실기기와 같은 패킷을 보내고, 브라우저의 Scenario Maker에서 `normal` · `arm_detach` · `torso_comp` · `sensor_fault` 상황을 재생해 경고 로직을 검증합니다. |
| **tools** | 판정 기준을 실측으로 맞추려고 만든 녹화 도구. ESP32가 원시값을 50Hz로 보내면, 녹화기가 **음성 안내에 맞춰 정상/보상 동작을 녹화하고 자동으로 라벨을 붙여** JSONL·CSV로 저장합니다. |

<br>

<img src="docs/assets/h-quickstart.svg" alt="How to Run" width="100%">

```bash
# 1. 가짜 ESP32 실행 (Python 3.8+, 설치할 것 없음)
cd signal_generator && python signal_generator.py

# 2. 대시보드 실행
cd cpm-dashboard && npm install && npm run dev   # http://localhost:5173
```

실기기는 Chrome/Edge의 Web Serial로 연결합니다. 시뮬레이터를 쓰려면 대시보드 설정에서 소스를 바꾸면 `ws://127.0.0.1:8765`로 연결됩니다.
자세한 내용은 [`signal_generator/README.md`](signal_generator/README.md), [`cpm-dashboard/README.md`](cpm-dashboard/README.md), [`cpm-dashboard/tools/README.md`](cpm-dashboard/tools/README.md)에 있습니다.

<br>

<img src="docs/assets/h-packet.svg" alt="Packet Format" width="100%">

```json
{
  "v": 1, "seq": 149, "t_ms": 2980, "ts": 1790230748005,
  "plate": { "status": "OK", "deg": 44.57, "raw_deg": 167.97, "rate": 23.62 },
  "arm":   { "status": "OK", "abs": {"yaw": 37.3, "pitch": 45.0, "roll": 0.6}, "rel": {}, "ang_vel": {}, "accel": {} },
  "torso": { "status": "OK", "abs": {}, "rel": {}, "ang_vel": {}, "accel": {} }
}
```

`status`가 `NA`이면 값은 `null`이지만 키는 그대로 있습니다. 실기기 펌웨어도 같은 형식을 보내므로, 시뮬레이터에서 실기기로 바꿀 때는 연결 주소만 바뀝니다.

<br>

<p align="center"><sub>홍익대학교 창의적 종합설계 경진대회 · 전자전기 · 팀 <b>회복각</b></sub></p>
