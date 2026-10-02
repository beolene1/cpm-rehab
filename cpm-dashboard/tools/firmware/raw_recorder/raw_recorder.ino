/*
 * raw_recorder.ino — 녹화용 원시값 송출 펌웨어 (ESP32 WROOM, Arduino core 2.x/3.x)
 *
 * 목적: 하드웨어를 넘기기 전에 자세별 원시값을 녹화하기 위한 펌웨어.
 *       필터·영점·각도 변환은 하지 않는다. 그건 녹화 후 PC에서 한다.
 *       (GY-521 상보 필터 계수 등을 하드웨어 없이 나중에 조정할 수 있게)
 *
 * 센서
 *   하완 fa  BNO085  UART-RVC  RX=GPIO16
 *   상완 ua  BNO085  UART-RVC  RX=GPIO17
 *   몸통 to  GY-521  I2C 0x68 (AD0=GND)
 *   판   pl  PLATE_SENSOR 설정에 따라 AS5600(0x36) / GY-521(0x69, AD0=VCC) / 없음
 *   I2C: SDA=GPIO21, SCL=GPIO22, 100kHz
 *
 * 자동 복구: BNO085 값이 1.5초 넘게 끊기면 UART를 다시 열고, RST 핀이 연결돼 있으면
 *   센서도 재부팅한다 (FA_RST=GPIO18, UA_RST=GPIO19, 선택 사항). 횟수는 "fix":[하완,상완].
 *
 * 출력: USB 시리얼 460800 baud, 20ms(50Hz)마다 JSON 한 줄. 부팅 시 '#'로 시작하는 안내 줄.
 *   {"v":"raw1","seq":12,"t_ms":240,
 *    "fa":{"ypr":[yaw,pitch,roll],"acc":[x,y,z],"age":8,"n":2},     // 없으면 null
 *    "ua":{...같은 모양...},
 *    "to":{"acc":[x,y,z],"gyr":[x,y,z]},                            // 없으면 null
 *    "pl":{"kind":"as5600","raw":1234,"deg":108.46,"st":"OK"}        // 또는
 *         {"kind":"gy521","acc":[..],"gyr":[..]}  또는 null
 *   }
 *   단위: ypr °, acc m/s²(중력 포함), gyr °/s, age = 마지막 BNO 프레임 이후 ms,
 *         n = 지난 출력 이후 받은 BNO 프레임 수(정상 약 2 = 100Hz/50Hz)
 */
#include <Arduino.h>
#include <string.h>
#include <Wire.h>

// ================= 설정 =================
#define PLATE_NONE   0
#define PLATE_AS5600 1
#define PLATE_GY521  2
#define PLATE_SENSOR PLATE_AS5600 // 판 = AS5600 (없음: PLATE_NONE, GY-521: PLATE_GY521)

#define USB_BAUD      460800
#define OUT_PERIOD_MS 20          // 50Hz

// BNO085 RVC는 RX만 쓴다. TX는 연결하지 않는 빈 핀으로 지정.
// (주의: UART2의 기본 TX가 GPIO17이라 지정하지 않으면 상완 RX와 충돌)
#define FA_RX 16
#define FA_TX 25
#define UA_RX 17
#define UA_TX 26

#define I2C_SDA 21
#define I2C_SCL 22
#define I2C_HZ  100000

#define TORSO_ADDR     0x68
#define PLATE_MPU_ADDR 0x69
#define AS5600_ADDR    0x36

// 선택: BNO085의 RST 핀을 ESP32에 연결하면, 끊겼을 때 센서 자체를 재부팅한다 (-1 = 연결 안 함)
#define FA_RST 18
#define UA_RST 19

#define BNO_STALE_MS   200        // 이 시간 동안 프레임이 없으면 null
#define BNO_FIX_MS     1500       // 이 시간 넘게 끊기면 자동 복구 시도 (UART 재시작 + RST)
#define I2C_RETRY_MS   1000       // 끊긴 I2C 센서 재초기화 간격
// ========================================

static const float G = 9.80665f;

// ---------- BNO085 UART-RVC ----------
// 프레임 19바이트: AA AA idx yawL yawH pitL pitH rolL rolH axL axH ayL ayH azL azH MI MR rsv csum
// 각도 0.01°, 가속도 mg, csum = byte[2..17] 합의 하위 8비트
struct Rvc {
  HardwareSerial *port;
  int rx, tx, rst;
  uint32_t lastFix = 0;
  uint32_t fixes = 0;           // 자동 복구 횟수 (출력 "fix")
  uint8_t buf[19];
  uint8_t pos = 0;
  float ypr[3] = {0, 0, 0};
  float acc[3] = {0, 0, 0};
  uint32_t lastMs = 0;
  uint32_t nSinceOut = 0;
  bool have = false;
};

Rvc fa, ua;

// 구조체는 모두 첫 함수보다 위에 둔다 (Arduino IDE가 함수 원형을 첫 함수 앞에 자동 삽입하기 때문)
struct Mpu {
  uint8_t addr;
  bool ok = false;
  uint32_t lastTry = 0;
  float acc[3] = {0, 0, 0};
  float gyr[3] = {0, 0, 0};
  explicit Mpu(uint8_t a) : addr(a) {}
};

Mpu torso(TORSO_ADDR);
Mpu plateMpu(PLATE_MPU_ADDR);

struct As5600 {
  bool ok = false;
  uint16_t raw = 0;
  const char *st = "NA";
};
As5600 as;

void rvcPoll(Rvc &r) {
  while (r.port->available()) {
    uint8_t b = (uint8_t)r.port->read();
    if (r.pos < 2) {
      if (b == 0xAA) r.buf[r.pos++] = b;
      else r.pos = 0;
      continue;
    }
    r.buf[r.pos++] = b;
    if (r.pos < 19) continue;
    r.pos = 0;
    uint8_t sum = 0;
    for (int i = 2; i < 18; i++) sum += r.buf[i];
    if (sum != r.buf[18]) {
      // 헤더를 잘못 잡은 경우: 버퍼 안의 다음 AA AA부터 다시 맞춘다
      for (int k = 1; k < 19; k++) {
        if (r.buf[k] == 0xAA && (k == 18 || r.buf[k + 1] == 0xAA)) {
          memmove(r.buf, r.buf + k, 19 - k);
          r.pos = 19 - k;
          break;
        }
      }
      continue;
    }
    int16_t v[6];
    for (int i = 0; i < 6; i++) v[i] = (int16_t)(r.buf[3 + 2 * i] | (r.buf[4 + 2 * i] << 8));
    for (int i = 0; i < 3; i++) r.ypr[i] = v[i] * 0.01f;
    for (int i = 0; i < 3; i++) r.acc[i] = v[3 + i] * 0.001f * G;
    r.lastMs = millis();
    r.nSinceOut++;
    r.have = true;
  }
}

// ---------- I2C 공통 ----------
bool i2cWrite8(uint8_t addr, uint8_t reg, uint8_t val) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  Wire.write(val);
  return Wire.endTransmission() == 0;
}

bool i2cRead(uint8_t addr, uint8_t reg, uint8_t *out, uint8_t len) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(addr, len) != len) return false;
  for (uint8_t i = 0; i < len; i++) out[i] = Wire.read();
  return true;
}

// ---------- GY-521 (MPU6050) ----------

bool mpuInit(Mpu &m) {
  m.lastTry = millis();
  m.ok = i2cWrite8(m.addr, 0x6B, 0x01)      // 깨우기, 클럭 = 자이로 X PLL
      && i2cWrite8(m.addr, 0x1A, 0x03)      // DLPF 약 44Hz
      && i2cWrite8(m.addr, 0x19, 0x04)      // 샘플레이트 200Hz
      && i2cWrite8(m.addr, 0x1B, 0x08)      // 자이로 ±500°/s
      && i2cWrite8(m.addr, 0x1C, 0x08);     // 가속도 ±4g
  return m.ok;
}

bool mpuRead(Mpu &m) {
  if (!m.ok) {
    if (millis() - m.lastTry < I2C_RETRY_MS) return false;
    if (!mpuInit(m)) return false;
  }
  uint8_t b[14];
  if (!i2cRead(m.addr, 0x3B, b, 14)) { m.ok = false; return false; }
  int16_t v[7];
  for (int i = 0; i < 7; i++) v[i] = (int16_t)((b[2 * i] << 8) | b[2 * i + 1]);
  for (int i = 0; i < 3; i++) m.acc[i] = v[i] / 8192.0f * G;    // ±4g → 8192 LSB/g
  for (int i = 0; i < 3; i++) m.gyr[i] = v[4 + i] / 65.5f;      // ±500 → 65.5 LSB/(°/s)
  return true;
}

// ---------- AS5600 ----------

bool asRead(As5600 &a) {
  uint8_t s, r[2];
  if (!i2cRead(AS5600_ADDR, 0x0B, &s, 1) || !i2cRead(AS5600_ADDR, 0x0C, r, 2)) {
    a.ok = false;
    return false;
  }
  a.raw = ((r[0] & 0x0F) << 8) | r[1];
  if (!(s & 0x20)) a.st = "NA";            // MD: 자석 없음
  else if (s & 0x08) a.st = "STRONG";      // MH
  else if (s & 0x10) a.st = "WEAK";        // ML
  else a.st = "OK";
  a.ok = true;
  return true;
}

// ---------- 출력 ----------
char line[640];
uint32_t seq = 0;

int putBno(char *p, size_t n, const char *key, Rvc &r, uint32_t now) {
  uint32_t age = now - r.lastMs;
  int w;
  if (!r.have || age > BNO_STALE_MS) {
    w = snprintf(p, n, "\"%s\":null", key);
  } else {
    w = snprintf(p, n,
                 "\"%s\":{\"ypr\":[%.2f,%.2f,%.2f],\"acc\":[%.3f,%.3f,%.3f],\"age\":%lu,\"n\":%lu}",
                 key, r.ypr[0], r.ypr[1], r.ypr[2], r.acc[0], r.acc[1], r.acc[2],
                 (unsigned long)age, (unsigned long)r.nSinceOut);
  }
  r.nSinceOut = 0;
  return w;
}

int putMpu(char *p, size_t n, const char *key, Mpu &m, bool got, const char *kind) {
  if (!got) return snprintf(p, n, "\"%s\":null", key);
  return snprintf(p, n,
                  "\"%s\":{%s\"acc\":[%.3f,%.3f,%.3f],\"gyr\":[%.2f,%.2f,%.2f]}",
                  key, kind, m.acc[0], m.acc[1], m.acc[2], m.gyr[0], m.gyr[1], m.gyr[2]);
}

void emit() {
  uint32_t now = millis();
  bool toGot = mpuRead(torso);

  size_t n = sizeof(line);
  int w = snprintf(line, n, "{\"v\":\"raw1\",\"seq\":%lu,\"t_ms\":%lu,\"fix\":[%lu,%lu],",
                   (unsigned long)seq++, (unsigned long)now, (unsigned long)fa.fixes, (unsigned long)ua.fixes);
  w += putBno(line + w, n - w, "fa", fa, now);
  line[w++] = ',';
  w += putBno(line + w, n - w, "ua", ua, now);
  line[w++] = ',';
  w += putMpu(line + w, n - w, "to", torso, toGot, "");
  line[w++] = ',';

#if PLATE_SENSOR == PLATE_AS5600
  if (asRead(as)) {
    w += snprintf(line + w, n - w, "\"pl\":{\"kind\":\"as5600\",\"raw\":%u,\"deg\":%.2f,\"st\":\"%s\"}",
                  as.raw, as.raw * 360.0f / 4096.0f, as.st);
  } else {
    w += snprintf(line + w, n - w, "\"pl\":null");
  }
#elif PLATE_SENSOR == PLATE_GY521
  bool plGot = mpuRead(plateMpu);
  w += putMpu(line + w, n - w, "pl", plateMpu, plGot, "\"kind\":\"gy521\",");
#else
  w += snprintf(line + w, n - w, "\"pl\":null");
#endif

  w += snprintf(line + w, n - w, "}\n");
  Serial.write((const uint8_t *)line, w);
}

void rvcBegin(Rvc &r) {
  r.port->setRxBufferSize(1024);
  r.port->begin(115200, SERIAL_8N1, r.rx, r.tx);
  r.pos = 0;
}

// 끊긴 BNO085 자동 복구: 선이 흔들려 UART가 꼬였으면 UART 재시작으로,
// 센서가 멈췄으면 RST 핀(연결돼 있을 때)으로 센서를 재부팅한다.
void rvcRecover(Rvc &r, uint32_t now) {
  if (now - r.lastMs < BNO_FIX_MS || now - r.lastFix < BNO_FIX_MS) return;
  r.lastFix = now;
  r.fixes++;
  if (r.rst >= 0) {
    digitalWrite(r.rst, LOW);
    delay(10);
    digitalWrite(r.rst, HIGH);  // 센서는 약 0.5~1초 뒤부터 다시 보냄
  }
  r.port->end();
  rvcBegin(r);
}

void setup() {
  Serial.setTxBufferSize(2048);
  Serial.begin(USB_BAUD);

  fa.port = &Serial1; fa.rx = FA_RX; fa.tx = FA_TX; fa.rst = FA_RST;
  ua.port = &Serial2; ua.rx = UA_RX; ua.tx = UA_TX; ua.rst = UA_RST;
  Rvc *rs[] = {&fa, &ua};
  for (Rvc *r : rs) {
    if (r->rst >= 0) { pinMode(r->rst, OUTPUT); digitalWrite(r->rst, HIGH); }
    rvcBegin(*r);
  }

  Wire.begin(I2C_SDA, I2C_SCL, I2C_HZ);
  Wire.setTimeOut(20);  // 선이 빠져도 오래 멈추지 않게

  mpuInit(torso);
#if PLATE_SENSOR == PLATE_GY521
  mpuInit(plateMpu);
#endif

  delay(50);
  Serial.printf("# raw_recorder v1 plate=%d torso_mpu=%s\n", PLATE_SENSOR, torso.ok ? "ok" : "missing");
}

uint32_t nextOut = 0;

void loop() {
  rvcPoll(fa);
  rvcPoll(ua);

  uint32_t now = millis();
  rvcRecover(fa, now);
  rvcRecover(ua, now);
  if ((int32_t)(now - nextOut) >= 0) {
    nextOut += OUT_PERIOD_MS;
    if ((int32_t)(now - nextOut) > OUT_PERIOD_MS) nextOut = now + OUT_PERIOD_MS;  // 밀렸으면 몰아서 보내지 않음
    emit();
  }
}
